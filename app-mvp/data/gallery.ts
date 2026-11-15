/**
 * The image collection: pictures the shop sells as prints, framed or on canvas.
 *
 * Pure rules shared by the shop page, the admin page and the server. The
 * database and storage side is in lib/gallery.ts.
 */

/** What the shop page knows about a picture. The original never leaves the admin side. */
export type GalleryImage = {
  id: string;
  title: string;
  category: string;
  widthPx: number;
  heightPx: number;
};

/** What the admin page knows, on top. */
export type GalleryAdminImage = GalleryImage & {
  published: boolean;
  sort: number;
  originalBytes: number;
  createdAt: string;
};

/**
 * Pixels per inch for a sharp print. 150 is the usual line for wall prints
 * seen from a step or two away; a 5% allowance keeps a 3,580 pixel side from
 * missing a 24 inch print over a few pixels.
 */
export const PRINT_PPI = 150;
const ALLOWANCE = 0.95;

/** The web copy, served from the database. A fresh id per upload, so it can be cached for good. */
export const galleryPreviewUrl = (id: string) => `/api/gallery/${id}/image`;

/** True when the picture has enough pixels for a print this size, either way up. */
export function printsSharp(image: Pick<GalleryImage, 'widthPx' | 'heightPx'>, width: number, height: number) {
  const shortPx = Math.min(image.widthPx, image.heightPx);
  const longPx = Math.max(image.widthPx, image.heightPx);
  const need = PRINT_PPI * ALLOWANCE;
  return shortPx >= Math.min(width, height) * need && longPx >= Math.max(width, height) * need;
}

/** The biggest print this picture makes sharply, in whole inches, short side first. */
export function sharpLimit(image: Pick<GalleryImage, 'widthPx' | 'heightPx'>) {
  const need = PRINT_PPI * ALLOWANCE;
  return {
    width: Math.floor(Math.min(image.widthPx, image.heightPx) / need),
    height: Math.floor(Math.max(image.widthPx, image.heightPx) / need),
  };
}

/** Landscape pictures are offered landscape first, so the preview starts the right way up. */
export const isLandscape = (image: Pick<GalleryImage, 'widthPx' | 'heightPx'>) => image.widthPx > image.heightPx * 1.05;

/** Turns a file name into a starting title: "sunset_lekki-beach 02.jpg" becomes "Sunset Lekki Beach 02". */
export function titleFromFile(name: string) {
  const base = name.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  const titled = base.replace(/\b([a-z])/g, (letter) => letter.toUpperCase());
  return (titled || 'Untitled').slice(0, 80);
}

/** Blob hosts the server accepts as an original's address. Anything else is refused. */
export function isBlobUrl(url: string) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && /\.(private|public)\.blob\.vercel-storage\.com$/.test(parsed.hostname);
  } catch {
    return false;
  }
}
