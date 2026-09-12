/**
 * Drawing a piece onto a room, on the server.
 *
 * WHY THIS HAD TO EXIST. The website composites in the browser, on a canvas, in
 * components/stage-view.tsx. WhatsApp has no browser and no canvas, so the
 * preview that makes this shop's whole argument could not be sent there. A flat
 * image is the entire interface on WhatsApp, and until now we had no way to
 * produce one.
 *
 * SAME MEASUREMENTS, DIFFERENT RENDERER. The geometry is not recomputed here.
 * `widthPerInch` comes from data/rooms.ts, measured once against a real object
 * in each photograph, and the footprint comes from `blockSize` in lib/stage.ts,
 * which is what the browser compositor uses. The picture WhatsApp receives is
 * the same size as the picture the website draws, because both are asking the
 * same functions.
 *
 * The renderer is `next/og`, which vinext ships: satori turns the layout into
 * SVG and resvg rasterises it, both as WebAssembly, both fine on Workers.
 */

import { ImageResponse } from 'next/og';
import { env } from 'cloudflare:workers';
import { products } from '@/data/catalogue';
import { rooms } from '@/data/rooms';
import { blockSize } from '@/lib/stage';

/**
 * Reads a static file as a data URL.
 *
 * THROUGH THE ASSETS BINDING, NOT OVER HTTP, and this is the whole reason the
 * production preview was a frame floating on a blank field while dev looked
 * perfect. A Worker cannot fetch its own origin: the request routes straight
 * back into the same Worker. Satori's image fetches returned nothing, silently,
 * and it rendered what it had, which was the frame and no photograph.
 *
 * `env.ASSETS.fetch` reads the file from the asset store without leaving the
 * isolate. The URL passed to it is a formality; only the path is used.
 */
async function assetDataUrl(path: string): Promise<string | null> {
  try {
    const binding = (env as { ASSETS?: { fetch: (request: Request) => Promise<Response> } }).ASSETS;
    if (!binding) return null;

    const response = await binding.fetch(new Request(`https://assets.local${path}`));
    if (!response.ok) return null;

    const bytes = new Uint8Array(await response.arrayBuffer());

    // Chunked: spreading a few hundred thousand bytes into fromCharCode
    // overflows the call stack.
    let binary = '';
    for (let index = 0; index < bytes.length; index += 8192) {
      binary += String.fromCharCode(...bytes.subarray(index, index + 8192));
    }

    const type = response.headers.get('content-type')?.split(';')[0] || 'image/jpeg';
    return `data:${type};base64,${btoa(binary)}`;
  } catch (error) {
    console.error('[composite asset]', path, error instanceof Error ? error.message : error);
    return null;
  }
}

/** Big enough to read on a phone, small enough to send quickly. */
const WIDTH = 1000;
const HEIGHT = 750;

export type CompositeRequest = {
  /** Absolute, because the renderer fetches the room photograph over HTTP. */
  origin: string;
  roomId: string;
  slug: string;
  /** Overrides the catalogue size, for a bespoke piece. Inches. */
  widthInches?: number;
};

export function compositeAvailable(roomId: string, slug: string) {
  return Boolean(rooms.find((room) => room.id === roomId) && products.find((p) => p.slug === slug));
}

export async function compositePiece(request: CompositeRequest): Promise<Response> {
  const room = rooms.find((candidate) => candidate.id === request.roomId);
  const product = products.find((candidate) => candidate.slug === request.slug);
  if (!room || !product) throw new Error('unknown room or piece');

  const block = blockSize(product.dims);
  if (!block) throw new Error('piece has no usable dimensions');

  // Scaled as a whole if a custom width was asked for, so the proportions of a
  // multi-panel set stay right rather than one frame stretching.
  const scale = request.widthInches ? request.widthInches / block.blockWidth : 1;
  const footprintInches = block.blockWidth * scale;
  const heightInches = block.blockHeight * scale;

  /**
   * FRACTIONS OF THE IMAGE WIDTH, both of them.
   *
   * `widthPerInch` is per image WIDTH, so a height in inches converts using the
   * same factor and is then divided by the aspect ratio to become a fraction of
   * the image HEIGHT. Getting this wrong is the bug that once hung pieces at
   * sofa level, and it is wrong in a way that looks plausible.
   */
  const widthFraction = footprintInches * room.placement.widthPerInch;
  const heightFraction = (heightInches * room.placement.widthPerInch) / (HEIGHT / WIDTH);

  const pixelWidth = Math.round(widthFraction * WIDTH);
  const pixelHeight = Math.round(heightFraction * HEIGHT);

  // Centred on the wall, hung at eye level rather than floating.
  const wallXs = room.placement.wall.map((point) => point.x);
  const centreX = (Math.min(...wallXs) + Math.max(...wallXs)) / 2;
  const left = Math.round(centreX * WIDTH - pixelWidth / 2);

  const eyeLevelFraction = room.placement.floorY - (58 * room.placement.widthPerInch) / (HEIGHT / WIDTH);
  const top = Math.round(Math.max(12, eyeLevelFraction * HEIGHT - pixelHeight / 2));

  // Read as bytes, in parallel, before anything is laid out. Satori is handed
  // data URLs and never makes a request of its own.
  const [roomImage, artwork] = await Promise.all([
    assetDataUrl(room.photo),
    product.image ? assetDataUrl(`/artwork/${product.image}`) : Promise.resolve(null),
  ]);

  // Without the room there is no preview worth sending, and a frame on a blank
  // field looks like a bug rather than a product.
  if (!roomImage) throw new Error(`room photograph unavailable: ${room.photo}`);

  return new ImageResponse(
    {
      type: 'div',
      props: {
        style: { display: 'flex', width: WIDTH, height: HEIGHT, position: 'relative' },
        children: [
          {
            type: 'img',
            props: { src: roomImage, width: WIDTH, height: HEIGHT, style: { objectFit: 'cover' } },
          },
          {
            type: 'div',
            props: {
              style: {
                display: 'flex',
                position: 'absolute',
                left, top, width: pixelWidth, height: pixelHeight,
                // The frame itself. A moulding and a mount, drawn rather than
                // photographed, so the proportions stay honest at any size.
                border: `${Math.max(3, Math.round(pixelWidth * 0.022))}px solid #1c1a17`,
                boxShadow: '0 18px 34px rgba(0,0,0,0.32)',
                backgroundColor: '#f6f3ec',
                padding: Math.max(2, Math.round(pixelWidth * 0.012)),
              },
              children: artwork
                ? { type: 'img', props: { src: artwork, width: '100%', height: '100%', style: { objectFit: 'cover' } } }
                : { type: 'div', props: { style: { display: 'flex', width: '100%', height: '100%', backgroundColor: '#e7e2d6' } } },
            },
          },
        ],
      },
    } as never,
    { width: WIDTH, height: HEIGHT },
  );
}
