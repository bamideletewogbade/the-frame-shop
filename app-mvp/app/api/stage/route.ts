import { complete, configured, parseJson } from '@/lib/openrouter';
import { guard, tooMany } from '@/lib/guard';
import { eyeLevelY } from '@/lib/stage';
import type { Placement, Point } from '@/lib/stage';

/**
 * Measures a customer's room so the compositor can hang a real frame in it.
 *
 * It returns numbers, never pixels. See lib/stage.ts for why that separation is
 * the whole design and not a detail.
 *
 * Runs on the same cheap text chain as everything else, about a tenth of a
 * penny, because reading a photograph is a vision job and not a drawing job.
 * The expensive image models are only worth their money when something has to
 * be drawn, which here it does not.
 */

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const ALLOWED = ['image/jpeg', 'image/png', 'image/webp'];

function readDataUrl(value: unknown) {
  if (typeof value !== 'string') return null;
  const match = /^data:([a-z]+\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/i.exec(value.trim());
  if (!match) return null;
  const [, mime, payload] = match;
  if (!ALLOWED.includes(mime.toLowerCase())) return null;
  if (Math.floor(payload.length * 3 / 4) > MAX_IMAGE_BYTES) return null;
  return `data:${mime.toLowerCase()};base64,${payload}`;
}

const clamp01 = (value: unknown, fallback: number) => {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(1, Math.max(0, number)) : fallback;
};

function readPoint(value: unknown, fallback: Point): Point {
  const raw = value as Record<string, unknown> | undefined;
  return { x: clamp01(raw?.x, fallback.x), y: clamp01(raw?.y, fallback.y) };
}

export async function POST(request: Request) {
  if (!configured()) {
    return Response.json({ error: 'The assistant is not switched on in this preview.' }, { status: 503 });
  }

  const verdict = guard(request, { bucket: 'stage', limit: 8, windowMs: 60_000 });
  if (!verdict.ok) return tooMany(verdict);

  let body: unknown;
  try { body = await request.json(); } catch { return Response.json({ error: 'Send a photograph.' }, { status: 400 }); }

  const image = readDataUrl((body as Record<string, unknown>)?.image);
  if (!image) return Response.json({ error: 'Send a JPEG, PNG or WebP photograph under 4MB.' }, { status: 400 });

  /**
   * The photograph's height over its width, sent by the browser that shrank it.
   *
   * Needed because the model answers in image fractions, x of the width and y
   * of the height, while a Placement is entirely in image widths so that it
   * survives being resized. Converting between the two needs the shape of the
   * picture, and nothing on this side can decode a JPEG to find it out.
   *
   * Falls back to 16:9, which is what a phone held sideways gives.
   */
  const sent = Number((body as Record<string, unknown>)?.aspect);
  const aspect = Number.isFinite(sent) && sent > 0.2 && sent < 4 ? sent : 0.5625;

  try {
    const result = await complete({
      feature: 'stage',
      // Measuring a room is the most reasoning-heavy prompt in the app, and the
      // primary model overruns the 256 token reasoning cap here: observed
      // between 516 and 951 tokens on the same image. At 800 the answer
      // sometimes came back empty, intermittently, which is the worst kind of
      // bug to meet in front of a client. 1600 clears the worst case seen.
      maxTokens: 1600,
      json: true,
      timeoutMs: 45_000,
      messages: [
        {
          role: 'system',
          content: `You measure a room from a photograph so a frame can be hung in it to scale. You do not draw anything. You return coordinates.

COORDINATES
All coordinates are fractions of the image: x from 0 at the left edge to 1 at the right edge, y from 0 at the top edge to 1 at the bottom edge.

WHAT TO FIND
1. "wall": the largest usable area of BARE wall, as four points clockwise from the top left. Exclude windows, doors, furniture, televisions, and anything already hanging. This is where a frame could go.
2. "reference": name the object you judged real world size from, and "referenceInches" its real width in inches. Use: a three seat sofa 84, a two seat sofa 58, a double bed 60, a king bed 76, a standard interior door 32, a light switch plate 3, a standard wall socket 3, a dining chair back 18, a bedside table 20, a desk 48.
3. "referenceWidth": how wide that same object appears in the photograph, as a fraction of the image width.
4. "floorY": where the floor meets the wall, as a fraction of image height. If the floor is not visible, estimate from the furniture and say so in the note.
5. "hangCentre": where the middle of a single framed piece should sit in this room. Not the middle of the bare wall: a piece hangs over the furniture below it, centred on the sofa, the headboard, the console table, and that is usually not the middle of the wall. Height: about 58 inches from the floor, or high enough to leave 8 to 10 inches of clear wall above the back of a sofa or a headboard, whichever is lower.
6. "light": one of left, right, front, above. Which side the main light comes from.
7. "tilt": how far that wall is turned away from the camera, in degrees from -75 to 75. 0 means you are looking straight at it and its corners form a rectangle in the photograph. Negative means its LEFT edge is further from the camera, positive means its RIGHT edge is. Judge it from lines you know are horizontal in the room, the skirting board, the top of a door frame, the join with the ceiling: if they run flat across the photograph the wall is square on and the answer is 0, and the more steeply they slope the more it is turned. A wall down the side of a corridor is often 50 or more. Most walls photographed head on are under 10.
8. "wallTone": the wall's average colour as a hex string like "#e8e2d6".
9. "uncertain": true when there is no object in the photograph whose real size you actually know. Guessing is worse than saying so, because the customer buys against this number.

RULES
- Never invent a reference object that is not visible in the photograph.
- If the wall is mostly obscured, return the largest clear area you can find and set uncertain true.
- No em dashes.

Reply with json only, no prose around it. Return json in exactly this shape:
{"wall":[{"x":number,"y":number},{"x":number,"y":number},{"x":number,"y":number},{"x":number,"y":number}],"reference":string,"referenceInches":number,"referenceWidth":number,"floorY":number,"hangCentre":{"x":number,"y":number},"tilt":number,"light":"left"|"right"|"front"|"above","wallTone":string,"uncertain":boolean,"note":string}`,
        },
        {
          role: 'user',
          content: [
            { type: 'text', text: 'Measure this room.' },
            { type: 'image_url', image_url: { url: image } },
          ],
        },
      ],
    });

    const parsed = parseJson<Record<string, unknown>>(result.content);

    // The model reports the reference twice over, as a real size and as an
    // apparent size. The scale is derived from the ratio here rather than asked
    // for directly, because a model asked for "pixels per inch" returns a
    // plausible number with nothing behind it, while these two it can actually
    // see.
    const referenceInches = Number(parsed.referenceInches);
    const referenceWidth = Number(parsed.referenceWidth);

    const usable = Number.isFinite(referenceInches) && referenceInches > 4
      && Number.isFinite(referenceWidth) && referenceWidth > 0.02;

    // Falls back to a middling room rather than failing: roughly a 140 inch
    // wall across the frame. Marked uncertain so the interface says so.
    const widthPerInch = usable ? referenceWidth / referenceInches : 1 / 140;

    const wallRaw = Array.isArray(parsed.wall) ? parsed.wall : [];
    const wall: [Point, Point, Point, Point] = [
      readPoint(wallRaw[0], { x: 0.1, y: 0.1 }),
      readPoint(wallRaw[1], { x: 0.9, y: 0.1 }),
      readPoint(wallRaw[2], { x: 0.9, y: 0.6 }),
      readPoint(wallRaw[3], { x: 0.1, y: 0.6 }),
    ];

    const light = ['left', 'right', 'front', 'above'].includes(String(parsed.light))
      ? parsed.light as Placement['light'] : 'front';

    const wallTone = /^#[0-9a-f]{6}$/i.test(String(parsed.wallTone)) ? String(parsed.wallTone) : '#e8e2d6';

    const floorY = clamp01(parsed.floorY, 0.92);

    /**
     * The hang point, converted into image widths and sanity checked.
     *
     * A model that has just been told not to use the middle of the wall will
     * still sometimes hand back the middle of the wall, or a point on the
     * floor, so this is checked rather than trusted. The fallback is the old
     * behaviour: centred on the wall, 58 inches up from the floor.
     *
     * `y` leaves here as a fraction of the image WIDTH, like everything else in
     * a Placement. It arrived as a fraction of the HEIGHT. Mixing the two is
     * the bug that hangs pieces at sofa level on a landscape photograph, and it
     * is quiet, because the result still looks like a position somebody chose.
     */
    const wallCentreX = (wall[0].x + wall[1].x) / 2;
    const eye = eyeLevelY({ floorY, widthPerInch }, aspect);
    const fallback = { x: wallCentreX, y: Math.max(0.06, eye) };

    const asked = parsed.hangCentre as Record<string, unknown> | undefined;
    const askedX = Number(asked?.x);
    const askedY = Number(asked?.y);
    const sane = Number.isFinite(askedX) && askedX > 0.05 && askedX < 0.95
      && Number.isFinite(askedY) && askedY > 0.02 && askedY < floorY;

    const hang = sane ? { x: askedX, y: askedY * aspect } : fallback;

    /**
     * How far the wall is turned, clamped hard and rounded to whole degrees.
     *
     * CLAMPED BECAUSE THE COST IS ASYMMETRIC. The scale is divided by the
     * cosine of this, so an answer of 85 when the truth is 10 multiplies every
     * piece by eleven. A wall genuinely seen at more than 75 degrees is a
     * sliver no one would hang anything on, so refusing to believe the extremes
     * loses nothing real and rules out the disaster.
     *
     * Note that `widthPerInch` above is measured off the photograph and is
     * therefore already squashed by the turn, while a Placement wants the
     * unsquashed scale. Dividing here is what keeps a customer's own room
     * consistent with the five that were measured by hand.
     */
    const askedTilt = Number(parsed.tilt);
    const tilt = Number.isFinite(askedTilt) ? Math.round(Math.min(75, Math.max(-75, askedTilt))) : 0;
    const squash = Math.cos((tilt * Math.PI) / 180);

    const placement: Placement = {
      wall,
      widthPerInch: widthPerInch / squash,
      tilt,
      reference: typeof parsed.reference === 'string' ? parsed.reference.trim().slice(0, 60) : '',
      floorY,
      hang,
      light,
      wallTone,
      uncertain: parsed.uncertain === true || !usable,
      note: typeof parsed.note === 'string' ? parsed.note.replace(/[—–]/g, ', ').trim().slice(0, 200) : '',
    };

    return Response.json({ placement, model: result.model, costMicros: result.costMicros });
  } catch (error) {
    console.error('[stage]', error instanceof Error ? error.message : error);
    return Response.json(
      { error: 'I could not read that photograph. Try a wider shot showing the floor and a sofa, bed or door.' },
      { status: 502 },
    );
  }
}
