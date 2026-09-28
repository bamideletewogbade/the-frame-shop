import { compositePiece, compositeAvailable } from '@/lib/composite';
import { guard, tooMany } from '@/lib/guard';

/**
 * A piece drawn onto a room, as a PNG.
 *
 *   /api/preview?room=living-room&piece=tree-of-life-landscape
 *
 * The picture the WhatsApp agent sends. Public, because it is also a perfectly
 * good thing for the website to link to and there is nothing private in it: the
 * room photographs and the catalogue are both already public.
 *
 * NO MODEL IS INVOLVED. This is arithmetic and a rasteriser, so it is free and
 * fast, unlike /api/render which asks a model to add lighting and costs about
 * two hundred times a chat reply. Worth keeping that separation clear: this one
 * can be called freely, that one cannot.
 */
export async function GET(request: Request) {
  // Rasterising is real CPU, unlike serving a file, so it is worth a limit even
  // though it spends no money.
  const verdict = guard(request, { bucket: 'preview', limit: 30, windowMs: 60_000, spends: false });
  if (!verdict.ok) return tooMany(verdict);

  const url = new URL(request.url);
  const room = url.searchParams.get('room') ?? 'living-room';
  const piece = url.searchParams.get('piece') ?? '';

  if (!await compositeAvailable(room, piece)) {
    return Response.json({ error: 'Unknown room or piece.' }, { status: 400 });
  }

  const widthParam = Number(url.searchParams.get('width'));
  const widthInches = Number.isFinite(widthParam) && widthParam > 4 && widthParam < 400
    ? widthParam : undefined;

  try {
    return await compositePiece({ origin: url.origin, roomId: room, slug: piece, widthInches });
  } catch (error) {
    console.error('[preview]', error instanceof Error ? error.message : error);
    return Response.json({ error: 'That preview could not be drawn.' }, { status: 500 });
  }
}
