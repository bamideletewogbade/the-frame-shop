import { body, caught, fail, json } from '@/lib/api';
import { saveImage } from '@/lib/products';

/**
 * A product photograph, uploaded from the back office.
 *
 *   POST { dataUrl, width, height }  ->  { id, url }
 *
 * The browser has already shrunk it (components/admin-product-editor.tsx draws
 * it onto a canvas at no more than 1600px and saves a JPEG), so what arrives is
 * a few hundred kilobytes. It is still checked here rather than trusted: the
 * declared type must be an image type, and the first bytes must actually be
 * that kind of image, so a renamed file of anything else is refused.
 */

const SIGNATURES: Record<string, (b: Uint8Array) => boolean> = {
  'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/png': (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  'image/webp': (b) => b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45,
};

export async function POST(request: Request) {
  const input = await body(request);
  const match = typeof input.dataUrl === 'string'
    ? /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(input.dataUrl)
    : null;
  if (!match) return fail('Send a JPEG, PNG or WebP picture.');

  const [, mime, payload] = match;
  if (payload.length > 2_100_000) return fail('That picture is too large. Try a smaller one.');

  const binary = atob(payload);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  if (!SIGNATURES[mime]?.(bytes)) return fail('That file is not the picture it says it is.');

  const dimension = (value: unknown) => {
    const n = Math.round(Number(value));
    return Number.isFinite(n) && n > 0 && n < 10_000 ? n : undefined;
  };

  try {
    return json(await saveImage(bytes, mime, dimension(input.width), dimension(input.height)), { status: 201 });
  } catch (error) {
    return caught('admin/products/image', error);
  }
}
