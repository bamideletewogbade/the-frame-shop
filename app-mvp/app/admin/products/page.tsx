'use client';

import { useEffect, useState } from 'react';
import { AdminShell } from '@/components/admin-shell';
import { Artwork } from '@/components/artwork';
import { money, products } from '@/data/catalogue';
import { type Store } from '@/data/admin-store';
import { fetchStore, setStock as saveStock } from '@/lib/admin-client';

export default function AdminProducts() {
  const [store, setStore] = useState<Store | null>(null);
  const [failed, setFailed] = useState('');

  useEffect(() => {
    fetchStore().then((result) => {
      setStore(result.store);
      if (!result.ok) setFailed(result.error);
    });
  }, []);

  if (!store) return <AdminShell current="/admin/products" title="Products & stock">Loading...</AdminShell>;

  /**
   * The number moves as she types and the save follows.
   *
   * No debounce: typing "12" sends a 1 and then a 12, which is two cheap writes
   * to a five row table rather than a timer to get wrong. The last write is the
   * one that sticks, and it is the one she meant.
   */
  function setStock(slug: string, value: number) {
    const qty = Math.max(0, Math.round(value) || 0);
    const before = store?.stock[slug] ?? 0;

    setFailed('');
    setStore((current) => current && ({ ...current, stock: { ...current.stock, [slug]: qty } }));

    saveStock(slug, qty).catch((error: unknown) => {
      setStore((current) => current && ({ ...current, stock: { ...current.stock, [slug]: before } }));
      setFailed(error instanceof Error ? error.message : 'That count did not save.');
    });
  }

  /**
   * Out of stock means counted, and the count was zero.
   *
   * A piece with no row at all has never been counted, which is not the same
   * thing and must not raise an alarm. Treating the two as one would greet her
   * on her first sign in with "9 pieces out of stock, still showing on the
   * shop", none of which is true, and a screen that cries wolf on day one does
   * not get believed on day ten.
   */
  const outOfStock = products.filter((p) => !p.madeToOrder && store.stock[p.slug] === 0);
  const uncounted = products.filter((p) => !p.madeToOrder && store.stock[p.slug] === undefined);

  return (
    <AdminShell
      current="/admin/products"
      title="Products & stock"
      lead="What is on the shop, what it costs, and how many you have."
    >
      {failed ? <p className="ad-fail" role="alert">{failed}</p> : null}

      {outOfStock.length || uncounted.length ? (
        <div className="ad-tiles">
          {outOfStock.length ? (
            <div className="tile alert">
              <span>Out of stock</span>
              <strong>{outOfStock.length}</strong>
              <small>still showing on the shop</small>
            </div>
          ) : null}
          {uncounted.length ? (
            <div className="tile">
              <span>Not counted yet</span>
              <strong>{uncounted.length}</strong>
              <small>no count has been entered</small>
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="ad-panel">
        <header><h2>{products.length} pieces</h2><small>Counts save as you type</small></header>
        {products.map((product) => {
          const stock = store.stock[product.slug] ?? 0;
          return (
            <div className="row row-prod" key={product.id}>
              <Artwork src={product.image} alt={product.name} shape={product.dims.shape} />
              <div>
                <strong>{product.name}</strong>
                <small>{product.sizeLabel} · {product.finish}</small>
              </div>
              <span className="money">{money(product.priceMinor)}</span>
              {product.madeToOrder ? (
                <span className="pill pill-in_production">Made to order</span>
              ) : (
                <label style={{ display: 'grid', gap: 4, fontSize: '.75rem', color: 'var(--warm)' }}>
                  In stock
                  <input
                    className="ad-input" type="number" min={0} style={{ width: 84 }}
                    value={stock}
                    onChange={(event) => setStock(product.slug, Number(event.target.value))}
                  />
                </label>
              )}
              <a className="ad-btn" href={`/shop/${product.slug}`} target="_blank" rel="noreferrer">View</a>
            </div>
          );
        })}
      </div>

      <p style={{ color: 'var(--warm)', fontSize: '.875rem', maxWidth: '60ch' }}>
        Prices and pieces come from one catalogue, so the shop and the back office always agree.
        Stock counts are yours to change here. Adding a piece, or changing a price, is something we
        do for you at the moment, and it goes live the same day.
      </p>
    </AdminShell>
  );
}

