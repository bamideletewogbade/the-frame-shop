'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Clock, Search, X } from '@/lib/icons';
import { Artwork } from '@/components/artwork';
import { useCatalogue } from '@/components/catalogue';
import { money, soldOut } from '@/data/catalogue';
import { search } from '@/data/shop-filters';

const RECENT = 'tfs-recent-searches';

/** Quick ways in, worded the way customers ask for things. Each is a search or a filtered shop. */
const QUICK: Array<{ label: string; href: string }> = [
  { label: 'Gold frames', href: '/shop?finish=gold' },
  { label: 'Large statement pieces', href: '/shop?size=large' },
  { label: 'Gallery walls', href: '/shop?cats=gallery-walls' },
  { label: 'Under ₦50,000', href: '/shop?price=u50' },
  { label: 'Family portraits', href: '/shop?q=portrait' },
  { label: 'Mirrors', href: '/shop?cats=mirrors' },
  { label: 'Ready to ship', href: '/shop?ready=1' },
];

const readRecent = (): string[] => {
  try { return JSON.parse(localStorage.getItem(RECENT) || '[]').slice(0, 5); } catch { return []; }
};

/**
 * The search panel. Results come from the catalogue already in the page, so
 * they appear as each letter is typed, with no round trip on a slow phone
 * connection. Enter, or "See all", opens the full shop with the filters.
 */
export function SearchPanel({ onClose }: { onClose: () => void }) {
  const { products } = useCatalogue();
  const [query, setQuery] = useState('');
  const [recent, setRecent] = useState<string[]>([]);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setRecent(readRecent());
    input.current?.focus();
    // The page behind stays where it was and does not scroll under the panel.
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('keydown', close);
    return () => { document.body.style.overflow = before; document.removeEventListener('keydown', close); };
  }, [onClose]);

  const results = useMemo(() => (query.trim() ? search(products, query) : []), [products, query]);

  function remember(text: string) {
    const value = text.trim();
    if (!value) return;
    const next = [value, ...readRecent().filter((entry) => entry.toLowerCase() !== value.toLowerCase())].slice(0, 5);
    try { localStorage.setItem(RECENT, JSON.stringify(next)); } catch {}
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const value = query.trim();
    if (!value) return;
    remember(value);
    window.location.href = `/shop?q=${encodeURIComponent(value)}`;
  }

  const shown = results.slice(0, 6);

  return (
    <div className="sp" role="dialog" aria-modal="true" aria-label="Search the shop">
      <div className="sp-veil" onClick={onClose} />
      <div className="sp-panel">
        <div className="shell sp-inner">
          <div className="sp-top">
            <h2>Search the shop</h2>
            <button type="button" className="sh-icon" onClick={onClose} aria-label="Close search"><X size={20} /></button>
          </div>

          <form className="sp-form" onSubmit={submit} role="search">
            <Search size={18} aria-hidden="true" />
            <input ref={input} type="search" value={query} onChange={(event) => setQuery(event.target.value)}
              placeholder="Try “gold”, “mirror” or “36 x 48”" aria-label="Search frames and decor" enterKeyHint="search" />
            {query ? <button type="button" className="sp-clear" onClick={() => { setQuery(''); input.current?.focus(); }} aria-label="Clear"><X size={16} /></button> : null}
          </form>

          {!query.trim() ? (
            <div className="sp-start">
              {recent.length ? (
                <div className="sp-group">
                  <h3>Recent</h3>
                  <div className="sp-chips">
                    {recent.map((text) => (
                      <a key={text} href={`/shop?q=${encodeURIComponent(text)}`}><Clock size={13} /> {text}</a>
                    ))}
                  </div>
                </div>
              ) : null}
              <div className="sp-group">
                <h3>Popular</h3>
                <div className="sp-chips">
                  {QUICK.map((item) => <a key={item.href} href={item.href}>{item.label}</a>)}
                </div>
              </div>
              <a className="sp-custom" href="/custom">
                <span><b>Have your own photo?</b> Frame it at any size, priced instantly.</span>
                <ArrowRight size={16} />
              </a>
            </div>
          ) : (
            <div className="sp-results" aria-live="polite">
              {shown.length ? (
                <>
                  <p className="sp-count">{results.length} piece{results.length === 1 ? '' : 's'}</p>
                  <ul>
                    {shown.map((product) => (
                      <li key={product.id}>
                        <a href={`/shop/${product.slug}`} onClick={() => remember(query)}>
                          <Artwork src={product.image} alt="" ratio="1 / 1" shape={product.dims.shape} />
                          <span>
                            <strong>{product.name}</strong>
                            <small>{product.sizeLabel} · {product.finish}</small>
                          </span>
                          <b>{soldOut(product) ? 'Sold out' : money(product.priceMinor)}</b>
                        </a>
                      </li>
                    ))}
                  </ul>
                  <a className="btn btn-solid sp-all" href={`/shop?q=${encodeURIComponent(query.trim())}`} onClick={() => remember(query)}>
                    See all {results.length} result{results.length === 1 ? '' : 's'} <ArrowRight size={16} />
                  </a>
                </>
              ) : (
                <div className="sp-none">
                  <p><b>Nothing called “{query.trim()}” online yet.</b> The shop has more in store, and can make most things to order.</p>
                  <div className="sp-chips">
                    <a href="/custom">Design a custom frame</a>
                    <a href={`https://wa.me/2348168572880?text=${encodeURIComponent(`Hello! Do you have ${query.trim()}?`)}`} target="_blank" rel="noreferrer">Ask on WhatsApp</a>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
