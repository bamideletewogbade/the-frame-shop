import { guard, recordSpend, tooMany } from '@/lib/guard';
import { logCall } from '@/lib/ai-log';

/**
 * Turns the flat mockup into something that looks photographed.
 *
 * THE CONSTRAINT THAT MAKES THIS SAFE: the image arriving here already has the
 * frame in the right place at the right size, drawn by the compositor from the
 * catalogue's real measurements. This route does not ask the model where to put
 * anything or how big to make it. It asks only for light and shadow.
 *
 * That matters because of what happens without the constraint. Asked to place
 * and size the frame itself, the same class of model produced a completely
 * convincing photograph in which the frame was 21% too small and the wrong
 * shape. Convincing and wrong is the worst outcome when the customer is
 * choosing between a 24 inch piece and a 36 inch one.
 *
 * So the measurement is settled before the model is called, and the model is
 * left with the one job it is genuinely better at than any code here: making
 * the light agree.
 *
 * WHY IT EXISTS AT ALL, given the mockup is already accurate: because the
 * website is not the only channel. On WhatsApp and Instagram there is no canvas
 * to drag, and a flat image is the entire interface. This is the thing the
 * agent will send back there.
 */

const MAX_IMAGE_BYTES = 6 * 1024 * 1024;

/**
 * Image generation is roughly 200 times the cost of a chat reply, so it gets
 * its own ceiling rather than sharing the general one. Without a separate
 * budget, a busy afternoon of people playing with this would swallow the whole
 * day's allowance and take the customer agent down with it.
 */
function renderBudgetMicros() {
  const configured = Number(process.env.AI_RENDER_BUDGET_USD);
  const usd = Number.isFinite(configured) && configured > 0 ? configured : 1;
  return Math.round(usd * 1_000_000);
}

let renderDay = '';
let renderMicros = 0;

const today = () => new Date().toISOString().slice(0, 10);

function spentOnRenders() {
  return renderDay === today() ? renderMicros : 0;
}

function chargeRender(micros: number) {
  if (renderDay !== today()) { renderDay = today(); renderMicros = 0; }
  renderMicros += micros;
  // Also counted against the overall ceiling, so one number still describes
  // everything the shop spent today.
  recordSpend(micros);
}

const MODEL = 'google/gemini-3.1-flash-image';

const PROMPT = `This is a mockup. A framed artwork has been pasted flat onto a photograph of a room.

Your only job is to make it look photographed rather than pasted.

DO:
- Add a realistic soft shadow underneath and to one side, matching the direction of the light already in the room.
- Match the frame's brightness and colour temperature to the room's lighting.
- Soften the frame's cut out edges so it sits on the wall.
- Add a faint reflection or sheen on the glass if the room's light would produce one.

DO NOT, under any circumstances:
- Move the frame, even slightly.
- Change the frame's size, width, height or proportions.
- Change what is inside the frame.
- Change the frame's colour or material.
- Add any other frame, picture, mirror or object to the room.
- Change the furniture, walls, floor, windows, doors or anything else in the photograph.

The position and size are already correct and were calculated, not guessed. Preserve them exactly.`;

export async function POST(request: Request) {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) return Response.json({ error: 'Not switched on in this preview.' }, { status: 503 });

  // Tighter than any other route. This is a deliberate button, not something
  // that fires as the customer drags.
  const verdict = guard(request, { bucket: 'render', limit: 3, windowMs: 5 * 60_000 });
  if (!verdict.ok) return tooMany(verdict);

  if (spentOnRenders() >= renderBudgetMicros()) {
    return Response.json(
      { error: 'The photographic preview has reached its limit for today. The measured preview above is still exact.' },
      { status: 503 },
    );
  }

  let body: unknown;
  try { body = await request.json(); } catch { return Response.json({ error: 'Send the mockup.' }, { status: 400 }); }

  const raw = (body as Record<string, unknown>)?.image;
  const match = typeof raw === 'string'
    ? /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/i.exec(raw.trim()) : null;
  if (!match) return Response.json({ error: 'Send a JPEG, PNG or WebP mockup.' }, { status: 400 });
  if (Math.floor(match[2].length * 3 / 4) > MAX_IMAGE_BYTES) {
    return Response.json({ error: 'That image is too large.' }, { status: 400 });
  }

  // Logged here rather than by lib/openrouter.ts, because this is the one call
  // that does not go through it (see the note on `models` below).
  const started = Date.now();
  let micros = 0;
  let served = MODEL;
  try {
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      signal: AbortSignal.timeout(60_000),
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': process.env.OPENROUTER_SITE_URL || 'https://theframeshop.com.ng',
        'X-Title': process.env.OPENROUTER_SITE_NAME || 'The Frame Shop',
      },
      body: JSON.stringify({
        model: MODEL,
        // No `models` chain here on purpose. The fallbacks in the text chain
        // either do not return images or reframe and crop the photograph, which
        // would silently undo the measurement this whole feature rests on.
        modalities: ['image', 'text'],
        messages: [{
          role: 'user',
          content: [
            { type: 'text', text: PROMPT },
            { type: 'image_url', image_url: { url: `data:${match[1].toLowerCase()};base64,${match[2]}` } },
          ],
        }],
      }),
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new Error(`OpenRouter ${response.status}: ${detail.slice(0, 200)}`);
    }

    const data = await response.json() as {
      choices?: Array<{ message?: { images?: Array<{ image_url?: { url?: string } }> } }>;
      usage?: { cost?: number };
      model?: string;
    };

    micros = typeof data.usage?.cost === 'number' ? Math.round(data.usage.cost * 1_000_000) : 0;
    served = data.model || MODEL;
    if (micros) chargeRender(micros);

    const url = data.choices?.[0]?.message?.images?.[0]?.image_url?.url;
    if (!url) throw new Error('no image returned');

    await logCall({ feature: 'render', model: served, ok: true, costMicros: micros, latencyMs: Date.now() - started });
    return Response.json({ image: url, model: served, costMicros: micros });
  } catch (error) {
    console.error('[render]', error instanceof Error ? error.message : error);
    await logCall({
      feature: 'render', model: served, ok: false, costMicros: micros, latencyMs: Date.now() - started,
      error: error instanceof Error ? error.message : String(error),
    });
    return Response.json(
      { error: 'The photographic preview did not come back. The measured preview above is still exact.' },
      { status: 502 },
    );
  }
}
