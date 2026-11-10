'use client';

import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { stableContext } from '@/lib/stable-context';
import { ArrowRight, Minus, Plus, ShoppingBag, X } from '@/lib/icons';
import { fewLeft, money, soldOut, type Product } from '@/data/catalogue';
import { useCatalogue } from '@/components/catalogue';
import { Artwork } from '@/components/artwork';
import { useAccount } from '@/components/account';

const WHATSAPP = '2348168572880';

type Line = { slug: string; qty: number };
type CartApi = {
  lines: Line[];
  count: number;
  add: (slug: string) => void;
  setQty: (slug: string, qty: number) => void;
  /** Emptied once an order is placed, so the cart cannot be ordered twice. */
  clear: () => void;
  open: boolean;
  setOpen: (open: boolean) => void;
  /** True once the cart has been read (from this browser, or from the account), so a page never shows "empty" too early. */
  loaded: boolean;
};

// Stable across hot reloads. See lib/stable-context.ts for the crash it fixes.
const CartContext = stableContext<CartApi | null>('cart', null);
export const useCart = () => {
  const cart = useContext(CartContext);
  if (!cart) throw new Error('useCart used outside CartProvider');
  return cart;
};

const LOCAL = 'tfs-cart';

const readLocal = (): Line[] => {
  try { return JSON.parse(localStorage.getItem(LOCAL) || '[]'); } catch { return []; }
};

/**
 * TWO CARTS, ONE AT A TIME.
 *
 * Signed out, the cart is in localStorage, because making somebody create an
 * account before they can put something in a basket is the fastest way to lose
 * the sale. Signed in, the server is the only source of truth, so the same cart
 * is there on their laptop, and so the WhatsApp agent can see what they already
 * chose instead of making them say it twice.
 *
 * THE TRANSITION IS THE WHOLE PROBLEM. On sign in the browser's cart is sent up
 * once, merged, and the browser's copy is thrown away. From that moment the
 * server's answer is the truth and local state is only a cache of it. Without
 * the throwing away, the next sign in would merge the same lines again and
 * quantities would creep up every time somebody logged in.
 *
 * Writes are optimistic: the screen moves immediately and reconciles with what
 * the server returns. On a Lagos connection, waiting for a round trip before a
 * quantity changes feels like a broken button.
 */
export function CartProvider({ children }: { children: React.ReactNode }) {
  const { customer, ready } = useAccount();
  const { productBySlug } = useCatalogue();
  const [lines, setLines] = useState<Line[]>([]);
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const merged = useRef<string | null>(null);

  // Restore after mount, not during render, so the server and the client agree
  // on the first pass and React does not report a hydration mismatch.
  useEffect(() => { setLines(readLocal()); }, []);

  useEffect(() => {
    if (!ready) return;

    // Signed out: local is the cart. This also runs on sign OUT, which
    // deliberately leaves them with an empty basket rather than somebody else's.
    if (!customer) {
      merged.current = null;
      setLoaded(true);
      return;
    }

    if (merged.current === customer.id) return;
    merged.current = customer.id;

    const local = readLocal();
    fetch('/api/cart', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'merge', lines: local }),
    })
      .then((response) => response.json() as Promise<{ lines: Array<{ slug: string; qty: number }> }>)
      .then((data) => {
        setLines((data.lines ?? []).map((line) => ({ slug: line.slug, qty: line.qty })));
        // Handed over. Keeping it would merge the same lines again next time.
        try { localStorage.removeItem(LOCAL); } catch {}
        setLoaded(true);
      })
      .catch(() => { merged.current = null; setLoaded(true); });
  }, [customer, ready]);

  // Only mirrors to localStorage while signed out. Writing it for a signed in
  // customer would recreate the stale second copy this change exists to remove.
  useEffect(() => {
    if (customer) return;
    try { localStorage.setItem(LOCAL, JSON.stringify(lines)); } catch {}
  }, [lines, customer]);

  const push = useCallback((action: string, payload: Record<string, unknown>) => {
    if (!customer) return;
    fetch('/api/cart', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action, ...payload }),
    })
      .then((response) => response.json() as Promise<{ lines?: Array<{ slug: string; qty: number }> }>)
      .then((data) => { if (data.lines) setLines(data.lines.map((l) => ({ slug: l.slug, qty: l.qty }))); })
      .catch(() => {});
  }, [customer]);

  // The most of a piece anyone can put in the cart: its stock when it is
  // counted, otherwise the usual 99. The server checks again at checkout.
  const most = useCallback((slug: string) => {
    const stock = productBySlug(slug)?.stock;
    return typeof stock === 'number' ? Math.max(0, stock) : 99;
  }, [productBySlug]);

  const api = useMemo<CartApi>(() => ({
    lines,
    count: lines.reduce((sum, line) => sum + line.qty, 0),
    add(slug) {
      const product = productBySlug(slug);
      if (product && soldOut(product)) return;
      const have = lines.find((line) => line.slug === slug)?.qty ?? 0;
      if (have >= most(slug)) { setOpen(true); return; }
      setLines((current) => {
        const found = current.find((line) => line.slug === slug);
        return found
          ? current.map((line) => line.slug === slug ? { ...line, qty: line.qty + 1 } : line)
          : [...current, { slug, qty: 1 }];
      });
      push('add', { slug, qty: 1 });
      setOpen(true);
    },
    clear() { setLines([]); push('clear', {}); },
    setQty(slug, wanted) {
      const qty = Math.min(wanted, most(slug));
      setLines((current) => qty <= 0
        ? current.filter((line) => line.slug !== slug)
        : current.map((line) => line.slug === slug ? { ...line, qty } : line));
      push('set', { slug, qty });
    },
    open,
    setOpen,
    loaded,
  }), [lines, open, push, productBySlug, most, loaded]);

  return (
    <CartContext.Provider value={api}>
      {children}
      {open ? <CartDrawer /> : null}
    </CartContext.Provider>
  );
}

export function CartButton({ compact = false }: { compact?: boolean }) {
  const { count, setOpen } = useCart();
  if (compact) {
    // Icon with a count badge, the shape every shop header has taught people.
    return (
      <button type="button" className="sh-icon sh-cart" onClick={() => setOpen(true)}
        aria-label={count ? `Cart, ${count} item${count === 1 ? '' : 's'}` : 'Cart'}>
        <ShoppingBag size={19} />{count > 0 ? <b>{count}</b> : null}
      </button>
    );
  }
  return (
    <button type="button" className="cart-button" onClick={() => setOpen(true)}>
      <ShoppingBag size={16} /> Cart {count > 0 ? <b>{count}</b> : null}
    </button>
  );
}

export function AddToBag({ slug, label = 'Add to cart' }: { slug: string; label?: string }) {
  const { add } = useCart();
  const { productBySlug } = useCatalogue();
  const product = productBySlug(slug);
  if (product && soldOut(product)) {
    return <button type="button" className="btn btn-line is-sold-out" disabled>Sold out</button>;
  }
  return (
    <button type="button" className="btn btn-solid" onClick={() => add(slug)}>
      <ShoppingBag size={16} /> {label}
    </button>
  );
}

/** Phone-only. Once the buy button scrolls away the order has to stay reachable. */
export function BuyBar({ slug }: { slug: string }) {
  const { add } = useCart();
  const { productBySlug } = useCatalogue();
  const product = productBySlug(slug);
  // Steps aside while the page's own buy button is on screen, so a phone never
  // shows two "Add to cart" buttons at once.
  const [away, setAway] = useState(false);
  useEffect(() => {
    const main = document.querySelector('.product .buy button');
    if (!main) return;
    const check = () => {
      const box = main.getBoundingClientRect();
      // 80px at the bottom is where this bar itself sits.
      setAway(box.top >= 0 && box.bottom <= window.innerHeight - 80);
    };
    check();
    window.addEventListener('scroll', check, { passive: true });
    window.addEventListener('resize', check);
    return () => { window.removeEventListener('scroll', check); window.removeEventListener('resize', check); };
  }, [slug]);
  if (!product) return null;
  return (
    <div className={away ? 'buybar is-away' : 'buybar'} aria-hidden={away || undefined}>
      <span>
        <strong>{money(product.priceMinor)}</strong>
        <small>{product.sizeLabel}</small>
      </span>
      {soldOut(product) ? (
        <button type="button" className="btn btn-line is-sold-out" disabled>Sold out</button>
      ) : (
        <button type="button" className="btn btn-solid" onClick={() => add(slug)}>
          <ShoppingBag size={16} /> Add to cart
        </button>
      )}
    </div>
  );
}

export type Row = { slug: string; qty: number; product: Product };

/**
 * The bottom of the cart: the total and one button. The cart is for looking at
 * what you chose; the details are asked for on the checkout page, after the
 * customer has said whether they are a guest or signed in.
 */
function CartFoot({ rows, total, fallbackMessage }: { rows: Row[]; total: number; fallbackMessage: string }) {
  const { setOpen } = useCart();
  // Anything the shop no longer has enough of. Checked again on the server.
  const short = rows.some((row) => soldOut(row.product) || (typeof row.product.stock === 'number' && row.qty > row.product.stock));

  return (
    <div className="drawer-foot">
      <div className="drawer-total"><span>Subtotal</span><b>{money(total)}</b></div>
      <p className="drawer-note">Delivery is confirmed for your area at checkout.</p>
      {short ? <p className="acc-error" role="alert">Something in your cart has sold out or has fewer left. Adjust it above to continue.</p> : null}
      {short ? (
        <button type="button" className="btn btn-solid" disabled>Checkout</button>
      ) : (
        <a className="btn btn-solid" href="/checkout" onClick={() => setOpen(false)}>Checkout <ArrowRight size={16} /></a>
      )}
      <button type="button" className="btn btn-line" onClick={() => setOpen(false)}>Keep shopping</button>
      <p className="co-aside">
        Would rather talk to someone?{' '}
        <a href={`https://wa.me/${WHATSAPP}?text=${encodeURIComponent(fallbackMessage)}`} target="_blank" rel="noreferrer">
          Ask on WhatsApp
        </a>
      </p>
    </div>
  );
}
function CartDrawer() {
  const { lines, setQty, setOpen } = useCart();
  const { productBySlug } = useCatalogue();

  const rows = lines.flatMap((line) => {
    const product = productBySlug(line.slug);
    return product ? [{ ...line, product }] : [];
  });
  const total = rows.reduce((sum, row) => sum + row.product.priceMinor * row.qty, 0);

  useEffect(() => {
    function onKey(event: KeyboardEvent) { if (event.key === 'Escape') setOpen(false); }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [setOpen]);

  // The handoff that makes the pitch: the message arrives already complete.
  const message = rows.length
    ? `Hello! I would like to order:\n\n${rows
        .map((row) => `• ${row.product.name}, ${row.product.sizeLabel}, ${row.product.finish} x${row.qty} — ${money(row.product.priceMinor * row.qty)}`)
        .join('\n')}\n\nTotal ${money(total)}\n\nDelivering to: `
    : '';

  return (
    <>
      <div className="drawer-veil" onClick={() => setOpen(false)} />
      <aside className="drawer" role="dialog" aria-modal="true" aria-label="Your cart">
        <header>
          <h2>Your cart</h2>
          <button type="button" className="drawer-close" onClick={() => setOpen(false)} aria-label="Close cart"><X size={20} /></button>
        </header>
        <div className="drawer-body">
          {rows.length === 0 ? (
            <div className="cart-empty">
              <p>Your cart is empty.</p>
              <a className="btn btn-line" href="/shop" onClick={() => setOpen(false)}>Browse the shop</a>
            </div>
          ) : rows.map((row) => (
            <div className="drawer-line" key={row.slug}>
              <Artwork src={row.product.image} alt={row.product.name} shape={row.product.dims.shape} />
              <div>
                <strong>{row.product.name}</strong>
                <small>{row.product.sizeLabel} · {row.product.finish}</small>
                <div className="qty">
                  <button type="button" onClick={() => setQty(row.slug, row.qty - 1)} aria-label={`Fewer ${row.product.name}`}><Minus size={13} /></button>
                  <span>{row.qty}</span>
                  <button type="button" onClick={() => setQty(row.slug, row.qty + 1)} aria-label={`More ${row.product.name}`}
                    disabled={typeof row.product.stock === 'number' && row.qty >= row.product.stock}><Plus size={13} /></button>
                  <button type="button" className="qty-remove" onClick={() => setQty(row.slug, 0)} aria-label={`Remove ${row.product.name}`}>Remove</button>
                </div>
                {soldOut(row.product)
                  ? <small className="stock-note is-out">Sold out. Remove it to order the rest.</small>
                  : typeof row.product.stock === 'number' && row.qty > row.product.stock
                    ? <small className="stock-note is-out">Only {row.product.stock} left.</small>
                    : fewLeft(row.product) ? <small className="stock-note">Only {row.product.stock} left</small> : null}
              </div>
              <span className="price">{money(row.product.priceMinor * row.qty)}</span>
            </div>
          ))}
        </div>
        {rows.length > 0 ? <CartFoot rows={rows} total={total} fallbackMessage={message} /> : null}
      </aside>
    </>
  );
}
