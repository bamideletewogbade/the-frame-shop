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
import { artworkUrl } from '@/data/catalogue';
import { liveProducts, loadImage } from '@/lib/products';
import { rooms } from '@/data/rooms';
import { blockSize, foreshorten, vanishingPoint } from '@/lib/stage';

/**
 * Reads a static file as a data URL.
 *
 * THROUGH THE ASSETS BINDING WHERE THERE IS ONE, and that is the whole reason
 * the production preview was a frame floating on a blank field while dev looked
 * perfect. A deployed Worker cannot fetch its own origin: the request routes
 * straight back into the same Worker. Satori's image fetches returned nothing,
 * silently, and it rendered what it had, which was the frame and no photograph.
 *
 * `env.ASSETS.fetch` reads the file from the asset store without leaving the
 * isolate. The URL passed to it is a formality; only the path is used.
 *
 * AND OVER HTTP WHERE THERE IS NOT. The dev server has no asset store, so
 * binding-only meant every preview came back 500 with "room photograph
 * unavailable" on the machine where this is actually worked on. In dev the
 * origin is a separate process and fetching it is ordinary.
 */
async function assetDataUrl(path: string, origin: string): Promise<string | null> {
  try {
    const binding = (env as { ASSETS?: { fetch: (request: Request) => Promise<Response> } }).ASSETS;

    let response: Response | null = null;
    if (binding) {
      const served = await binding.fetch(new Request(`https://assets.local${path}`));
      if (served.ok) response = served;
      else console.warn('[composite asset] binding returned', served.status, 'for', path);
    }

    // The binding is present in dev and answers 404, because the asset store is
    // only populated by a build. Falling back on the status rather than on the
    // binding's absence is what makes this work in both places.
    if (!response) response = await fetch(`${origin}${path}`);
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

/**
 * THE OUTPUT MATCHES THE PHOTOGRAPHS' OWN SHAPE, and that is not cosmetic.
 *
 * This rendered 1000x750, a 4:3 box, from source photographs that are 1376x768,
 * which is 16:9. With `objectFit: cover` the sides were being cropped, so every
 * measured x coordinate in data/rooms.ts pointed at a slightly different part of
 * the picture than it did when it was measured. The piece drifted sideways and
 * the cause looked like a bad hang point rather than a crop.
 *
 * Rendering at the source aspect means a fraction of the image width is a
 * fraction of the image width, in both places, and the numbers mean what they
 * say. All five rooms are 1376x768.
 */
const WIDTH = 1000;
const SOURCE_ASPECT = 768 / 1376;
const HEIGHT = Math.round(WIDTH * SOURCE_ASPECT);

export type CompositeRequest = {
  /** Absolute, because the renderer fetches the room photograph over HTTP. */
  origin: string;
  roomId: string;
  slug: string;
  /** Overrides the catalogue size, for a bespoke piece. Inches. */
  widthInches?: number;
};

export async function compositeAvailable(roomId: string, slug: string) {
  return Boolean(rooms.find((room) => room.id === roomId) && (await liveProducts()).find((p) => p.slug === slug));
}

/**
 * A product picture as a data URL, from wherever it lives.
 *
 * Uploaded pictures are read straight from the database rather than fetched
 * from /api/images, for the same reason the room photographs go through the
 * assets binding: a deployed Worker fetching its own origin gets its own
 * request back, and the picture silently never arrives.
 */
async function productImageDataUrl(image: string, origin: string) {
  const uploaded = image.match(/^\/api\/images\/([a-z0-9-]+)$/);
  if (!uploaded) return assetDataUrl(artworkUrl(image), origin);
  const stored = await loadImage(uploaded[1]);
  if (!stored) return null;
  let binary = '';
  for (let index = 0; index < stored.bytes.length; index += 8192) {
    binary += String.fromCharCode(...stored.bytes.subarray(index, index + 8192));
  }
  return `data:${stored.mime};base64,${btoa(binary)}`;
}

export async function compositePiece(request: CompositeRequest): Promise<Response> {
  const room = rooms.find((candidate) => candidate.id === request.roomId);
  const product = (await liveProducts()).find((candidate) => candidate.slug === request.slug);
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
  /**
   * A turned wall squashes what hangs on it sideways and leaves heights alone,
   * which is why only the width is divided down here.
   */
  const squash = foreshorten(room.placement);
  const pixelWidth = Math.round(footprintInches * room.placement.widthPerInch * squash * WIDTH);
  const pixelHeight = Math.round(heightInches * room.placement.widthPerInch * WIDTH);

  /**
   * THE MEASURED HANG POINT, not the middle of the wall.
   *
   * Deriving the centre from the wall polygon put the bedroom piece beside the
   * bed rather than over it, because the bare wall and the furniture are not
   * centred on each other in any of these photographs. You hang over the sofa,
   * over the headboard, over the console. That is a thing to look at and write
   * down, which is what `placement.hang` is.
   *
   * Both values are fractions of the image WIDTH, `y` included, so multiplying
   * by WIDTH is correct for both and nothing changes if the output size does.
   */
  const left = Math.round(room.placement.hang.x * WIDTH - pixelWidth / 2);
  const top = Math.round(room.placement.hang.y * WIDTH - pixelHeight / 2);

  /**
   * PUTTING THE PIECE IN THE PLANE OF THE WALL, as far as this renderer can.
   *
   * On the hallway's wall every real line, the skirting, the top of the console
   * table, runs away toward a vanishing point, and a frame whose edges are
   * dead horizontal reads as a sticker laid on a photograph rather than an
   * object in the room. Sloping the top and bottom to aim at that same point
   * is most of what fixes it.
   *
   * WHAT IS MISSING, and it is worth being straight about. A real frame on a
   * turned wall is a trapezoid: its far side is genuinely shorter than its near
   * side. That takes a perspective transform, and satori has only the flat
   * kind, so this is a parallelogram. The browser does draw the trapezoid, in
   * components/stage-view.tsx, because CSS has real 3D. Both are the same size
   * in inches, which is the part a customer buys against; only the corners
   * differ, and only on the one wall in five that is turned at all.
   */
  const vanish = vanishingPoint(room.placement);
  const skewDegrees = vanish
    ? (Math.atan(
        (vanish.y * HEIGHT - (top + pixelHeight / 2)) / (vanish.x * WIDTH - (left + pixelWidth / 2)),
      ) * 180) / Math.PI
    : 0;

  // Read as bytes, in parallel, before anything is laid out. Satori is handed
  // data URLs and never makes a request of its own.
  const [roomImage, artwork] = await Promise.all([
    assetDataUrl(room.photo, request.origin),
    product.image ? productImageDataUrl(product.image, request.origin) : Promise.resolve(null),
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
                ...(skewDegrees ? { transform: `skewY(${skewDegrees.toFixed(2)}deg)` } : {}),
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
