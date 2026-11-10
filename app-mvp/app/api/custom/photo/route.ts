import { db } from '@/lib/db';
import { guard, tooMany } from '@/lib/guard';

/**
 * A customer's photo for a custom frame.
 *
 * Stored in the same PRIVATE table as wall photos: it is somebody's family
 * picture, so it is never served publicly. Only the back office can open it,
 * through /api/admin/wall-images, behind the passcode.
 *
 * The browser keeps small originals and prepares a bounded copy for larger
 * uploads. Staff must review the source before printing; pixel count alone
 * does not establish print quality.
 */

const MAX = 2 * 1024 * 1024;

export async function POST(request: Request) {
  const verdict = guard(request, { bucket: 'custom-photo', limit: 12, windowMs: 10 * 60_000, spends: false });
  if (!verdict.ok) return tooMany(verdict);

  if (Number(request.headers.get('content-length')) > MAX) return Response.json({ error: 'Use a photo under 2 MB.' }, { status: 413 });
  const reader = request.body?.getReader();
  if (!reader) return Response.json({ error: 'Choose a photo.' }, { status: 400 });
  const chunks: Uint8Array[] = []; let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX) { await reader.cancel(); return Response.json({ error: 'Use a photo under 2 MB.' }, { status: 413 }); }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  const jpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  const png = [137, 80, 78, 71, 13, 10, 26, 10].every((n, i) => bytes[i] === n);
  if (!jpeg && !png) return Response.json({ error: 'Choose a JPEG or PNG photo.' }, { status: 400 });

  try {
    const id = crypto.randomUUID();
    let binary = ''; for (const byte of bytes) binary += String.fromCharCode(byte);
    await db()`insert into wall_images (id, mime, bytes) values (${id}, ${jpeg ? 'image/jpeg' : 'image/png'}, decode(${btoa(binary)}, 'base64'))`;
    return Response.json({ id }, { status: 201, headers: { 'cache-control': 'no-store' } });
  } catch (error) {
    console.error('[custom/photo]', error instanceof Error ? error.message : error);
    return Response.json({ error: 'The photo did not upload. You can send it on WhatsApp instead.' }, { status: 500 });
  }
}
