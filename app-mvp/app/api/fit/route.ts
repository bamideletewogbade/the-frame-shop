import { configured } from '@/lib/openrouter';
import { guard, tooMany } from '@/lib/guard';
import { fitPhotograph, readDataUrl } from '@/lib/fit';

/**
 * "What size fits this wall."
 *
 * The admin's own Assistant page calls this the question she answers most
 * often, and it is the one question that is genuinely hard to answer in text:
 * the customer does not know their wall in inches, they know it looks empty.
 * A photograph carries the answer, so this takes the photograph.
 *
 * THE THINKING NOW LIVES IN lib/fit.ts, because the WhatsApp agent asks the
 * same question and there must not be two versions of it. This route is the
 * browser's door to it: rate limit, validate, call, return.
 */

export async function POST(request: Request) {
  if (!configured()) {
    return Response.json({ error: 'The assistant is not switched on in this preview.' }, { status: 503 });
  }

  // Images cost more than text and upload slower, so this is tighter than the
  // chat limit. Nobody photographs twelve walls a minute.
  const verdict = guard(request, { bucket: 'fit', limit: 6, windowMs: 60_000 });
  if (!verdict.ok) return tooMany(verdict);

  let body: unknown;
  try { body = await request.json(); } catch { return Response.json({ error: 'Send a photograph.' }, { status: 400 }); }
  const input = (body ?? {}) as Record<string, unknown>;

  const image = readDataUrl(input.image);
  if (!image) {
    return Response.json({ error: 'Send a JPEG, PNG or WebP photograph under 4MB.' }, { status: 400 });
  }

  const note = typeof input.note === 'string' ? input.note.trim().slice(0, 300) : '';

  try {
    return Response.json(await fitPhotograph(image, note));
  } catch (error) {
    console.error('[fit]', error instanceof Error ? error.message : error);
    return Response.json(
      { error: 'I could not read that photograph. Try a wider shot with a door or a sofa in it.' },
      { status: 502 },
    );
  }
}
