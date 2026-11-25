'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AdminShell } from '@/components/admin-shell';
import { Artwork } from '@/components/artwork';
import { ProductEditor } from '@/components/admin-product-editor';
import { Plus } from '@/lib/icons';
import { categories, money, percentOff, type Product, type ProductStatus } from '@/data/catalogue';
import { fetchStore, setStock as saveStock } from '@/lib/admin-client';

/**
 * Products & stock: the catalogue, managed by the shop.
 *
 * WHAT CHANGED. This screen used to list a catalogue that lived in code, with
 * a note saying "adding a piece, or changing a price, is something we do for
 * you". Every new frame waited on a developer and a deploy. The catalogue is in
 * the database now (lib/products.ts), so she adds, edits, publishes and takes
 * down pieces here, and the website follows within seconds.
 *
 * ONE LIST, NARROWED BY CHIPS, the same pattern as the overview's "Needs you".
 * Search matches the name, finish and size, because that is how she thinks of a
 * piece: "the gold lion one", not a code.
 */

type Facts = {
  soldBySlug: Record<string, number>;
  history: Record<string, Array<{ priceMinor: number; changedAt: string }>>;
  /** Cost to make, by product id. Admin only: see lib/products.ts productFacts. */
  costs: Record<string, number | null>;
};
type Filter = 'all' | ProductStatus | 'attention';

const STATUS_LABEL: Record<ProductStatus, string> = { live: 'On the website', draft: 'Being prepared', hidden: 'Taken down' };

export default function AdminProducts() {
  const [products, setProducts] = useState<Product[] | null>(null);
  const [facts, setFacts] = useState<Facts>({ soldBySlug: {}, history: {}, costs: {} });
  const [stock, setStockMap] = useState<Record<string, number>>({});
  const [failed, setFailed] = useState('');
  const [notice, setNotice] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Product | 'new' | null>(null);

  const load = useCallback(async () => {
    try {
      const [catalogue, store] = await Promise.all([
        fetch('/api/admin/products', { cache: 'no-store' }).then(async (response) => {
          const data = await response.json() as Facts & { products?: Product[]; error?: string };
          if (!response.ok) throw new Error(data.error || 'The products could not be loaded.');
          return data;
        }),
        fetchStore(),
      ]);
      setProducts(catalogue.products ?? []);
      setFacts({ soldBySlug: catalogue.soldBySlug ?? {}, history: catalogue.history ?? {}, costs: catalogue.costs ?? {} });
      setStockMap(store.store.stock);
      if (!store.ok) setFailed(store.error);
    } catch (reason) {
      setFailed(reason instanceof Error ? reason.message : 'The products could not be loaded.');
      setProducts((current) => current ?? []);
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('filter') === 'attention') setFilter('attention');
  }, []);

  /**
   * The number moves as she types and the save follows. No debounce: typing
   * "12" sends a 1 and then a 12, two cheap writes, and the last one sticks.
   */
  function setStock(slug: string, typed: string) {
    // Blank stops counting: the piece is then always available. A number counts
    // it, orders take from it, and at zero the website shows it as sold out.
    const qty = typed.trim() === '' ? null : Math.max(0, Math.round(Number(typed)) || 0);
    const before = slug in stock ? stock[slug] : null;
    setFailed('');
    setStockMap((current) => {
      const next = { ...current };
      if (qty === null) delete next[slug]; else next[slug] = qty;
      return next;
    });
    saveStock(slug, qty).catch((error: unknown) => {
      setStockMap((current) => {
        const next = { ...current };
        if (before === null) delete next[slug]; else next[slug] = before;
        return next;
      });
      setFailed(error instanceof Error ? error.message : 'That count did not save.');
    });
  }

  async function setStatus(product: Product, status: ProductStatus) {
    setFailed('');
    const previous = product.status;
    setProducts((current) => current?.map((item) => (item.id === product.id ? { ...item, status } : item)) ?? null);
    try {
      const response = await fetch('/api/admin/products', {
        method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: product.id, status }),
      });
      if (!response.ok) throw new Error(((await response.json().catch(() => ({}))) as { error?: string }).error || 'That did not save.');
      setNotice(status === 'live' ? `${product.name} is on the website.` : `${product.name} is off the website.`);
    } catch (reason) {
      setProducts((current) => current?.map((item) => (item.id === product.id ? { ...item, status: previous } : item)) ?? null);
      setFailed(reason instanceof Error ? reason.message : 'That did not save.');
    }
  }

  /**
   * Needs attention: live and out of stock, or live with no picture. Out of
   * stock means counted and zero; a piece never counted is not flagged, or her
   * first sign in would greet her with a screen of false alarms.
   */
  const needsAttention = useCallback((product: Product) =>
    product.status === 'live' && ((!product.madeToOrder && stock[product.slug] === 0) || !product.image), [stock]);

  const counts = useMemo(() => {
    const list = products ?? [];
    return {
      all: list.length,
      live: list.filter((p) => p.status === 'live').length,
      draft: list.filter((p) => p.status === 'draft').length,
      hidden: list.filter((p) => p.status === 'hidden').length,
      attention: list.filter(needsAttention).length,
    };
  }, [products, needsAttention]);

  const shown = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return (products ?? []).filter((product) => {
      if (filter === 'attention' ? !needsAttention(product) : filter !== 'all' && product.status !== filter) return false;
      const haystack = `${product.name} ${product.finish} ${product.sizeLabel} ${categories.find((c) => c.id === product.categoryId)?.name ?? ''}`.toLowerCase();
      return words.every((word) => haystack.includes(word));
    });
  }, [products, filter, query, needsAttention]);

  if (!products) return <AdminShell current="/admin/products" title="Products & stock">Loading...</AdminShell>;

  const FILTERS: Array<{ id: Filter; label: string; count: number }> = [
    { id: 'all', label: 'All', count: counts.all },
    { id: 'live', label: 'On the website', count: counts.live },
    { id: 'draft', label: 'Being prepared', count: counts.draft },
    { id: 'hidden', label: 'Taken down', count: counts.hidden },
    { id: 'attention', label: 'Needs attention', count: counts.attention },
  ];

  return (
    <AdminShell current="/admin/products" title="Products & stock" lead="Add pieces, change prices and stock. The website updates within seconds.">
      {failed ? <p className="ad-fail" role="alert">{failed}</p> : null}
      {notice ? <p className="pr-notice" role="status" onAnimationEnd={() => setNotice('')}>{notice}</p> : null}

      <div className="pr-bar">
        <input className="ad-input pr-search" type="search" value={query} placeholder="Search pieces"
          aria-label="Search pieces" onChange={(event) => setQuery(event.target.value)} />
        <div className="ov-chips" role="group" aria-label="Show">
          {FILTERS.map((option) => option.count || option.id === 'all' || option.id === filter ? (
            <button type="button" key={option.id} aria-pressed={filter === option.id}
              className={option.id === 'attention' ? 'is-late' : ''} onClick={() => setFilter(option.id)}>
              {option.label} <b>{option.count}</b>
            </button>
          ) : null)}
        </div>
        <a className="ad-btn" href="/admin/products/tags">Price tags</a>
        <button type="button" className="ad-btn ad-btn-primary pr-add" onClick={() => setEditing('new')}>
          <Plus size={15} /> Add a piece
        </button>
      </div>

      <div className="ad-panel">
        {shown.length === 0 ? (
          <div className="row"><span className="muted">{query ? 'Nothing matches that search.' : 'Nothing here.'}</span></div>
        ) : shown.map((product) => {
          const sold = facts.soldBySlug[product.slug] ?? 0;
          const prices = facts.history[product.id] ?? [];
          const previous = prices.length > 1 ? prices[prices.length - 2] : null;
          const count = stock[product.slug];
          return (
            <div className={`row row-pr is-${product.status}`} key={product.id}>
              <button type="button" className="pr-thumb" onClick={() => setEditing(product)} aria-label={`Edit ${product.name}`}>
                <Artwork src={product.image || undefined} alt={product.name} shape={product.dims.shape} ratio="1 / 1" />
              </button>

              <div className="pr-main">
                <button type="button" className="pr-name" onClick={() => setEditing(product)}>{product.name}</button>
                <small>{product.sizeLabel}{product.finish ? ` · ${product.finish}` : ''}</small>
                <span className="pr-tags">
                  <span className={`pill pill-st-${product.status}`}>{STATUS_LABEL[product.status ?? 'live']}</span>
                  {product.wasMinor ? <span className="pill pill-sale">On sale −{percentOff(product)}%{product.saleEndsOn ? ` until ${product.saleEndsOn.slice(8)}/${product.saleEndsOn.slice(5, 7)}` : ''}</span> : null}
                  {product.featured ? <span className="pill pill-soft">Home page</span> : null}
                  {!product.image ? <span className="pill pill-warn">No picture</span> : null}
                  {!product.madeToOrder && count === 0 ? <span className="pill pill-warn">Sold out on the website</span>
                    : !product.madeToOrder && count !== undefined && count <= 3 ? <span className="pill pill-soft">Only {count} left</span> : null}
                </span>
              </div>

              <div className="pr-price">
                <b>{money(product.priceMinor)}</b>
                {product.wasMinor ? <small><s>{money(product.wasMinor)}</s> regular</small>
                  : previous ? <small>was {money(previous.priceMinor)}</small> : null}
              </div>

              <div className="pr-sold"><b>{sold}</b><small>sold</small></div>

              <div className="pr-stock">
                {product.madeToOrder ? (
                  <small>Made to order{product.leadTimeDays ? `, ${product.leadTimeDays} days` : ''}</small>
                ) : (
                  <label title="Leave blank if you do not count this piece. At 0 it shows as sold out.">
                    <small>{count === undefined ? 'Stock not tracked' : count === 0 ? 'Sold out' : 'In stock'}</small>
                    <input className={`ad-input${count === 0 ? ' is-zero' : ''}`} type="number" min={0} inputMode="numeric" value={count ?? ''}
                      placeholder="–" aria-label={`Stock for ${product.name}`}
                      onChange={(event) => setStock(product.slug, event.target.value)} />
                  </label>
                )}
              </div>

              <div className="pr-actions">
                {product.status === 'live' ? (
                  <>
                    <a className="ad-btn" href={`/shop/${product.slug}`} target="_blank" rel="noreferrer">View</a>
                    <button type="button" className="ad-btn" onClick={() => setStatus(product, 'hidden')}>Take down</button>
                  </>
                ) : (
                  <button type="button" className="ad-btn ad-btn-primary" onClick={() => setStatus(product, 'live')}>Publish</button>
                )}
                <button type="button" className="ad-btn" onClick={() => setEditing(product)}>Edit</button>
              </div>
            </div>
          );
        })}
      </div>

      {editing ? (
        <ProductEditor
          key={editing === 'new' ? 'new' : editing.id}
          product={editing === 'new' ? null : editing}
          history={editing === 'new' ? [] : facts.history[editing.id] ?? []}
          sold={editing === 'new' ? 0 : facts.soldBySlug[editing.slug] ?? 0}
          cost={editing === 'new' ? null : facts.costs[editing.id] ?? null}
          onClose={() => setEditing(null)}
          onSaved={(message) => { setEditing(null); setNotice(message); load(); }}
        />
      ) : null}
    </AdminShell>
  );
}
