import { ShopBrowser } from '@/components/shop-browser';
import { AISLES, categoryById } from '@/data/catalogue';
import { filtersFromParams } from '@/data/shop-filters';
import { liveProducts } from '@/lib/products';
import { pageMeta } from '@/lib/seo';

export const dynamic = 'force-dynamic';

// Filtered views (?aisle=, ?cats=) all point Google at the one shop page.
export const metadata = pageMeta({
  title: 'Shop frames and decor | The Frame Shop',
  description: 'Wall frames and home decor, ready to hang and delivered nationwide from Lagos. Filter by price, size and frame colour, or design your own custom frame.',
  path: '/shop',
});

/**
 * The shop. The server reads the catalogue and the address bar once; the
 * filtering itself runs in the browser (components/shop-browser.tsx) so every
 * tap answers instantly. Old links (/shop?aisle=decor, /shop?c=panels,
 * /shop?q=gold) keep working: they are read into the same filters.
 */
export default async function ShopPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const query = await searchParams;
  const params = new URLSearchParams(Object.entries(query).filter((entry): entry is [string, string] => typeof entry[1] === 'string'));
  const initial = filtersFromParams(params);
  const products = await liveProducts();

  const aisle = AISLES.find((entry) => entry.id === initial.aisle);
  const single = initial.cats.length === 1 ? categoryById(initial.cats[0]) : undefined;
  const title = single?.name ?? aisle?.name ?? 'Shop';

  return (
    <main className="shop-page">
      <header className="shop-band">
        <div className="shell">
          <p className="shop-crumbs"><a href="/">Home</a> › {aisle && single ? <><a href={`/shop?aisle=${aisle.id}`}>{aisle.name}</a> › </> : null}{title}</p>
          <h1>{title}</h1>
          <p className="shop-band-lede">{single?.blurb ?? aisle?.blurb ?? 'Frames and decor, ready to hang and delivered nationwide.'}</p>
        </div>
      </header>
      <div className="shell shop-body">
        <ShopBrowser products={products} initial={initial} />
      </div>
    </main>
  );
}
