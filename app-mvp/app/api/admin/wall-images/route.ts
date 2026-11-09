import { db } from '@/lib/db';
import { wallImage } from '@/lib/wall-design';

const MAX = 2 * 1024 * 1024;

export async function GET(request: Request) {
  return wallImage(new URL(request.url).searchParams.get('id') || '');
}

export async function POST(request: Request) {
  // Images are private assets, never catalogue images or public URLs.
  if (Number(request.headers.get('content-length')) > MAX) return Response.json({ error: 'Use an image under 2 MB.' }, { status: 413 });
  const reader = request.body?.getReader();
  if (!reader) return Response.json({ error: 'Choose an image.' }, { status: 400 });
  const chunks: Uint8Array[] = []; let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX) { await reader.cancel(); return Response.json({ error: 'Use an image under 2 MB.' }, { status: 413 }); }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  const jpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  const png = [137,80,78,71,13,10,26,10].every((n, i) => bytes[i] === n);
  if (!jpeg && !png) return Response.json({ error: 'Choose a JPEG or PNG image.' }, { status: 400 });
  const id = crypto.randomUUID();
  let binary = ''; for (const byte of bytes) binary += String.fromCharCode(byte);
  await db()`insert into wall_images (id, mime, bytes) values (${id}, ${jpeg ? 'image/jpeg' : 'image/png'}, decode(${btoa(binary)}, 'base64'))`;
  return Response.json({ id }, { status: 201, headers: { 'cache-control': 'no-store' } });
}
