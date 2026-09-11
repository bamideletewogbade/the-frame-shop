import { complete, configured, parseJson } from '@/lib/openrouter';
import { guard, tooMany } from '@/lib/guard';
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

  try {
    const result = await complete({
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
5. "light": one of left, right, front, above. Which side the main light comes from.
6. "wallTone": the wall's average colour as a hex string like "#e8e2d6".
7. "uncertain": true when there is no object in the photograph whose real size you actually know. Guessing is worse than saying so, because the customer buys against this number.

RULES
- Never invent a reference object that is not visible in the photograph.
- If the wall is mostly obscured, return the largest clear area you can find and set uncertain true.
- No em dashes.

Reply with json only, no prose around it. Return json in exactly this shape:
{"wall":[{"x":number,"y":number},{"x":number,"y":number},{"x":number,"y":number},{"x":number,"y":number}],"reference":string,"referenceInches":number,"referenceWidth":number,"floorY":number,"light":"left"|"right"|"front"|"above","wallTone":string,"uncertain":boolean,"note":string}`,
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

    const placement: Placement = {
      wall,
      widthPerInch,
      reference: typeof parsed.reference === 'string' ? parsed.reference.trim().slice(0, 60) : '',
      floorY: clamp01(parsed.floorY, 0.92),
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
