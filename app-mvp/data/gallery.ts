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

/**
 * Ten stand-in pictures, so the picker can be tried before the shop uploads
 * its own in Admin, Image collection. They are shown ONLY while the real
 * collection is empty; the first published upload replaces them all.
 *
 * The files are small web images from public/artwork. The pixel sizes here are
 * pretend print-quality sizes in the same shape, so most sizes can be ordered;
 * two are kept smaller on purpose to show the "too big for this picture" rule.
 */
export const SAMPLE_GALLERY: Array<GalleryImage & { src: string }> = [
  { id: 'sample-lion', title: 'Lion', category: 'Animals', widthPx: 4140, heightPx: 7200, src: '/artwork/art-lion.jpg' },
  { id: 'sample-blue-horse', title: 'Blue Horse', category: 'Animals', widthPx: 5400, heightPx: 7200, src: '/artwork/ig-blue-horse.jpg' },
  { id: 'sample-horse-cape', title: 'Horse and Cape', category: 'Animals', widthPx: 5400, heightPx: 7200, src: '/artwork/ig-horse-cape.jpg' },
  { id: 'sample-queen-gold', title: 'Queen in Gold', category: 'Portraits', widthPx: 3456, heightPx: 7200, src: '/artwork/art-queen-gold.jpg' },
  { id: 'sample-braided-portrait', title: 'Braided Portrait', category: 'Portraits', widthPx: 5400, heightPx: 7200, src: '/artwork/ig-braided-portrait.jpg' },
  { id: 'sample-mother-child', title: 'Mother and Child', category: 'Portraits', widthPx: 5400, heightPx: 7200, src: '/artwork/ig-mother-child.jpg' },
  { id: 'sample-tree-gold', title: 'Golden Tree', category: 'Nature', widthPx: 7200, heightPx: 5112, src: '/artwork/art-tree-gold.jpg' },
  { id: 'sample-coastal-view', title: 'Coastal View', category: 'Nature', widthPx: 5400, heightPx: 7200, src: '/artwork/ig-coastal-view.jpg' },
  { id: 'sample-yellow-blossom', title: 'Yellow Blossom', category: 'Nature', widthPx: 2700, heightPx: 3600, src: '/artwork/ig-yellow-blossom.jpg' },
  { id: 'sample-balanced-stones', title: 'Balanced Stones', category: 'Nature', widthPx: 2700, heightPx: 3600, src: '/artwork/ig-balanced-stones.jpg' },
];

export const sampleImage = (id: string) => SAMPLE_GALLERY.find((image) => image.id === id);

/** The web copy: a sample's file, or the copy served from the database (a fresh id per upload, so it caches for good). */
export const galleryPreviewUrl = (id: string) => sampleImage(id)?.src ?? `/api/gallery/${id}/image`;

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
