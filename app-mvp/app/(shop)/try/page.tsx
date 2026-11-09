import { TryIt } from '@/components/try-it';
import { money } from '@/data/catalogue';
import { liveProducts } from '@/lib/products';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'See it on your wall | The Frame Shop',
  description: 'Put a piece on your own wall, to explore the arrangement before you buy it.',
};

/**
 * The size question, answered before the order rather than after it.
 *
 * Server component: the catalogue is read here and handed down as plain data,
 * so the client bundle never carries the shop.
 */
export default async function TryPage({ searchParams }: { searchParams: Promise<{ piece?: string; wall?: string }> }) {
  const { piece, wall } = await searchParams;

  /**
   * Only pieces whose image is the artwork itself.
   *
   * The preview hangs this image inside a frame on the customer's own wall, and
   * most of the catalogue photographs are the piece standing in the shop. Those
   * put a picture of a shop floor on somebody's living room wall, which looked
   * exactly as odd as it sounds. See `previewable` in data/catalogue.ts.
   */
  const pieces = (await liveProducts()).filter((product) => product.previewable && product.image).map((product) => ({
    slug: product.slug,
    name: product.name,
    sizeLabel: product.sizeLabel,
    dims: product.dims,
    finish: product.finish,
    image: product.image,
    price: money(product.priceMinor),
  }));

  return (
    <main className="shell try-page">
      <header className="try-head">
        <p className="eyebrow">Before you buy</p>
        <h1>See it on your wall</h1>
        <p>
          Pick a room or photograph your own. Explore pieces and arrangements in your space. Scale is estimated from the photo;
          confirm measurements with the shop before ordering a custom size.
        </p>
      </header>

      {pieces.length ? <TryIt pieces={pieces} initialSlug={piece} wallImageId={wall} /> : <p>No catalogue pieces have preview images yet. The shop can still prepare a mockup for your quote.</p>}
    </main>
  );
}
