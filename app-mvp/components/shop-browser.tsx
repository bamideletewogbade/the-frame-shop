'use client';

import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, MessageCircle, Search, SlidersHorizontal, X } from '@/lib/icons';
import { InstagramCatalogue } from '@/components/instagram-catalogue';
import { ProductCard } from '@/components/product-card';
import { AISLES, categories, type Aisle, type Product } from '@/data/catalogue';
import {
  FINISHES, PRICE_BANDS, SIZE_BANDS, SORTS, activeCount, applyFilters, filtersToQuery,
  type Filters, type PriceBand, type SizeBand, type Sort,
} from '@/data/shop-filters';

const WHATSAPP = '2348168572880';

type ListKey = 'cats' | 'price' | 'size' | 'finish';

/**
 * The shop: filters on the left (a sheet from the bottom on a phone), results
 * on the right. Everything runs in the browser against the catalogue the page
 * already has, so a tap changes the results at once, and the address bar is
 * kept in step so a filtered page can be shared or refreshed.
 *
 * Every option shows how many pieces it would leave, given the other filters,
 * and options that would leave none are greyed rather than hidden, so the
 * panel does not jump about as it is used.
 */
export function ShopBrowser({ products, initial }: { products: Product[]; initial: Filters }) {
  const [filters, setFilters] = useState<Filters>(initial);
  const [sheet, setSheet] = useState(false);

  // Keep the address bar in step, without a navigation.
  useEffect(() => {
    window.history.replaceState(null, '', `/shop${filtersToQuery(filters)}`);
  }, [filters]);

  useEffect(() => {
    if (!sheet) return;
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') setSheet(false); };
    document.addEventListener('keydown', close);
    return () => { document.body.style.overflow = before; document.removeEventListener('keydown', close); };
  }, [sheet]);

  const results = useMemo(() => applyFilters(products, filters), [products, filters]);
  const count = activeCount(filters);
  // An aisle with nothing listed yet (decor, until Ope adds pieces) shows only
  // the message: a column of filters that all read 0 is noise.
  const bare = useMemo(
    () => applyFilters(products, { ...filters, q: '', cats: [], price: [], size: [], finish: [], ready: false, sale: false }).length === 0,
    [products, filters],
  );

  const set = (patch: Partial<Filters>) => setFilters((current) => ({ ...current, ...patch }));
  function toggle(key: ListKey, value: string) {
    setFilters((current) => {
      const now = current[key] as string[];
      return { ...current, [key]: now.includes(value) ? now.filter((entry) => entry !== value) : [...now, value] };
    });
  }
  // Categories belong to an aisle; switching aisle drops the ones that do not fit.
  const aisleHref = (aisle: Aisle | '') => `/shop${filtersToQuery({
    ...filters, aisle, cats: filters.cats.filter((id) => !aisle || categories.find((c) => c.id === id)?.aisle === aisle),
  })}`;
  const onSale = products.filter((product) => Boolean(product.wasMinor)).length;
  const clearAll =() => setFilters((current) => ({ ...current, cats: [], price: [], size: [], finish: [], ready: false, sale: false }));

  /** How many pieces this option would show, with everything else as it is. */
  const would = (key: ListKey, value: string) => {
    const now = filters[key] as string[];
    if (now.includes(value)) return applyFilters(products, filters).length;
    return applyFilters(products, { ...filters, [key]: [...now, value] }).length;
  };

  const visibleCats = categories.filter((category) => !filters.aisle || category.aisle === filters.aisle);

  const chips = [
    ...filters.cats.map((id) => ({ key: `c-${id}`, label: categories.find((c) => c.id === id)?.name ?? id, off: () => toggle('cats', id) })),
    ...filters.price.map((id) => ({ key: `p-${id}`, label: PRICE_BANDS.find((b) => b.id === id)?.label ?? id, off: () => toggle('price', id) })),
    ...filters.size.map((id) => ({ key: `s-${id}`, label: `${SIZE_BANDS.find((b) => b.id === id)?.label} size`, off: () => toggle('size', id) })),
    ...filters.finish.map((id) => ({ key: `f-${id}`, label: FINISHES.find((f) => f.id === id)?.label ?? id, off: () => toggle('finish', id) })),
    ...(filters.ready ? [{ key: 'ready', label: 'Ready to ship', off: () => set({ ready: false }) }] : []),
    ...(filters.sale ? [{ key: 'sale', label: 'On sale', off: () => set({ sale: false }) }] : []),
  ];

  const panel = (
    <div className="sb-groups">
      <fieldset className="sb-group">
        <legend>Category</legend>
        {visibleCats.map((category) => {
          const n = would('cats', category.id);
          return (
            <label key={category.id} className={n === 0 && !filters.cats.includes(category.id) ? 'sb-opt is-none' : 'sb-opt'}>
              <input type="checkbox" checked={filters.cats.includes(category.id)} onChange={() => toggle('cats', category.id)} />
              <span>{category.name}</span><small>{n}</small>
            </label>
          );
        })}
      </fieldset>

      <fieldset className="sb-group">
        <legend>Price</legend>
        {PRICE_BANDS.map((band) => {
          const n = would('price', band.id);
          return (
            <label key={band.id} className={n === 0 && !filters.price.includes(band.id) ? 'sb-opt is-none' : 'sb-opt'}>
              <input type="checkbox" checked={filters.price.includes(band.id)} onChange={() => toggle('price', band.id as PriceBand)} />
              <span>{band.label}</span><small>{n}</small>
            </label>
          );
        })}
      </fieldset>

      <fieldset className="sb-group">
        <legend>Size</legend>
        <div className="sb-pills">
          {SIZE_BANDS.map((band) => (
            <button type="button" key={band.id} aria-pressed={filters.size.includes(band.id)} disabled={would('size', band.id) === 0 && !filters.size.includes(band.id)}
              onClick={() => toggle('size', band.id as SizeBand)}>
              <b>{band.label}</b><small>{band.hint}</small>
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="sb-group">
        <legend>Frame colour</legend>
        <div className="sb-swatches">
          {FINISHES.map((finish) => (
            <button type="button" key={finish.id} aria-pressed={filters.finish.includes(finish.id)} disabled={would('finish', finish.id) === 0 && !filters.finish.includes(finish.id)}
              onClick={() => toggle('finish', finish.id)}>
              <i style={{ background: finish.swatch }} />{finish.label}
            </button>
          ))}
        </div>
      </fieldset>

      <label className="sb-switch">
        <input type="checkbox" checked={filters.ready} onChange={(event) => set({ ready: event.target.checked })} />
        <span><b>Ready to ship</b><small>In stock now, not made to order</small></span>
      </label>

      {/* Offered only while something is actually on sale. */}
      {onSale ? (
        <label className="sb-switch is-sale">
          <input type="checkbox" checked={filters.sale} onChange={(event) => set({ sale: event.target.checked })} />
          <span><b>On sale</b><small>{onSale} piece{onSale === 1 ? '' : 's'} at a lower price now</small></span>
        </label>
      ) : null}
    </div>
  );

  return (
    <div className="sb">
      {/* Links, not buttons: the aisle changes the page's title and wording,
          and the other filters travel with it. */}
      <nav className="aisle-tabs" aria-label="Aisles">
        <a href={aisleHref('')} aria-current={!filters.aisle ? 'page' : undefined}>All</a>
        {AISLES.map((aisle) => (
          <a key={aisle.id} href={aisleHref(aisle.id)} aria-current={filters.aisle === aisle.id ? 'page' : undefined}>{aisle.name}</a>
        ))}
        <a href="/custom">Custom framing</a>
      </nav>

      <div className={bare ? 'sb-layout is-bare' : 'sb-layout'}>
        {bare ? null : (
          <aside className="sb-side" aria-label="Filters">
            <div className="sb-side-head">
              <h2>Filters</h2>
              {count ? <button type="button" className="sb-link" onClick={clearAll}>Clear all</button> : null}
            </div>
            {panel}
          </aside>
        )}

        <div className="sb-main">
          <div className="sb-bar" hidden={bare}>
            <label className="sb-search">
              <Search size={16} aria-hidden="true" />
              <input type="search" value={filters.q} placeholder="Search in the shop" aria-label="Search in the shop"
                onChange={(event) => set({ q: event.target.value.slice(0, 60) })} enterKeyHint="search" />
              {filters.q ? <button type="button" onClick={() => set({ q: '' })} aria-label="Clear search"><X size={14} /></button> : null}
            </label>
            <button type="button" className="sb-open" onClick={() => setSheet(true)} aria-haspopup="dialog">
              <SlidersHorizontal size={16} /> Filters{count ? <b>{count}</b> : null}
            </button>
            <label className="sb-sort">
              <span>Sort</span>
              <select value={filters.sort} onChange={(event) => set({ sort: event.target.value as Sort })}>
                {SORTS.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
              </select>
            </label>
          </div>

          <div className="sb-status" hidden={bare}>
            <p aria-live="polite">{results.length} piece{results.length === 1 ? '' : 's'}{filters.q ? ` for “${filters.q}”` : ''}</p>
            {chips.length ? (
              <div className="sb-chips">
                {chips.map((chip) => (
                  <button type="button" key={chip.key} onClick={chip.off} aria-label={`Remove ${chip.label}`}>{chip.label} <X size={12} /></button>
                ))}
                <button type="button" className="sb-link" onClick={clearAll}>Clear all</button>
              </div>
            ) : null}
          </div>

          {results.length ? (
            <div className="grid sb-grid">
              {results.map((product) => <ProductCard key={product.id} product={product} />)}
            </div>
          ) : bare && !count && !filters.q ? null : (
            <div className="shop-empty">
              <p>
                <b>{products.length && (count || filters.q) ? 'Nothing matches all of that.' : 'New pieces are on their way.'}</b>{' '}
                {count || filters.q ? 'Try removing a filter, or ask us: the shop has more in store than online.' : 'Nothing is listed here yet, but the shop has more in store than online.'}
              </p>
              {count || filters.q ? <button type="button" className="btn btn-solid" onClick={() => setFilters((current) => ({ ...current, q: '', cats: [], price: [], size: [], finish: [], ready: false, sale: false }))}>Clear filters</button> : null}
              <a className="btn btn-line" href={`https://wa.me/${WHATSAPP}?text=${encodeURIComponent(`Hello! Do you have ${filters.q || 'anything new'} at the moment?`)}`} target="_blank" rel="noreferrer">
                <MessageCircle size={16} /> Ask on WhatsApp
              </a>
            </div>
          )}

          {!count ? <InstagramCatalogue aisle={filters.aisle} query={filters.q} /> : null}

          {filters.aisle !== 'decor' ? (
            <a className="custom-band" href="/custom">
              <span><b>Have your own photo or artwork?</b> Choose the size and finish, see the price straight away.</span>
              <em>Custom framing <ArrowRight size={16} /></em>
            </a>
          ) : null}
        </div>
      </div>

      {sheet ? (
        <div className="sb-sheet" role="dialog" aria-modal="true" aria-label="Filters">
          <div className="sb-sheet-veil" onClick={() => setSheet(false)} />
          <div className="sb-sheet-panel">
            <div className="sb-sheet-head">
              <h2>Filters</h2>
              <button type="button" className="sh-icon" onClick={() => setSheet(false)} aria-label="Close filters"><X size={20} /></button>
            </div>
            <div className="sb-sheet-body">{panel}</div>
            <div className="sb-sheet-foot">
              <button type="button" className="btn btn-line" onClick={clearAll} disabled={!count}>Clear</button>
              <button type="button" className="btn btn-solid" onClick={() => setSheet(false)}>
                Show {results.length} piece{results.length === 1 ? '' : 's'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
