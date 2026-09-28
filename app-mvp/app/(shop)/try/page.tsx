import { TryIt } from '@/components/try-it';
import { money } from '@/data/catalogue';
import { liveProducts } from '@/lib/products';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'See it on your wall | The Frame Shop',
  description: 'Put a piece on your own wall, at the size it really is, before you buy it.',
};

/**
 * The size question, answered before the order rather than after it.
 *
 * Server component: the catalogue is read here and handed down as plain data,
 * so the client bundle never carries the shop.
 */
export default async function TryPage({ searchParams }: { searchParams: Promise<{ piece?: string }> }) {
  const { piece } = await searchParams;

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
          Pick a room or photograph your own. The piece is drawn at the size it actually is, measured
          against something in the picture, so what you see is the size that arrives.
        </p>
      </header>

      <TryIt pieces={pieces} initialSlug={piece} />
    </main>
  );
}
