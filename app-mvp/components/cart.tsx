'use client';

import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { stableContext } from '@/lib/stable-context';
import { Check, Minus, Plus, ShoppingBag, X } from '@/lib/icons';
import { money, type Product } from '@/data/catalogue';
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
  const [lines, setLines] = useState<Line[]>([]);
  const [open, setOpen] = useState(false);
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
      })
      .catch(() => { merged.current = null; });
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

  const api = useMemo<CartApi>(() => ({
    lines,
    count: lines.reduce((sum, line) => sum + line.qty, 0),
    add(slug) {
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
    setQty(slug, qty) {
      setLines((current) => qty <= 0
        ? current.filter((line) => line.slug !== slug)
        : current.map((line) => line.slug === slug ? { ...line, qty } : line));
      push('set', { slug, qty });
    },
    open,
    setOpen,
  }), [lines, open, push]);

  return (
    <CartContext.Provider value={api}>
      {children}
      {open ? <CartDrawer /> : null}
    </CartContext.Provider>
  );
}

export function CartButton() {
  const { count, setOpen } = useCart();
  return (
    <button type="button" className="cart-button" onClick={() => setOpen(true)}>
      <ShoppingBag size={16} /> Cart {count > 0 ? <b>{count}</b> : null}
    </button>
  );
}

export function AddToBag({ slug, label = 'Add to cart' }: { slug: string; label?: string }) {
  const { add } = useCart();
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
  if (!product) return null;
  return (
    <div className="buybar">
      <span>
        <strong>{money(product.priceMinor)}</strong>
        <small>{product.sizeLabel}</small>
      </span>
      <button type="button" className="btn btn-solid" onClick={() => add(slug)}>
        <ShoppingBag size={16} /> Add to cart
      </button>
    </div>
  );
}

type Row = { slug: string; qty: number; product: Product };

/**
 * The end of the cart, which is now an order rather than a message.
 *
 * WHAT CHANGED AND WHY. This used to be one WhatsApp link carrying a written
 * out list. Nothing was recorded: Ope read the message and typed the order in
 * by hand, and anybody who opened WhatsApp and then closed it left no trace at
 * all. Now the order is written to the shop's own records first, against a
 * signed in customer, and the message carries its reference. The shop sees the
 * order whether or not the message is ever sent.
 *
 * That is the whole argument for making somebody sign in. Asking for an account
 * to send a WhatsApp message would be friction for nothing; asking for one so
 * the order exists, has a number, and can be looked up later is a trade the
 * customer gets something out of.
 */
type Placed = { reference: string; whatsapp: string };

function Checkout({ rows, total, fallbackMessage, onPlaced }: {
  rows: Row[]; total: number; fallbackMessage: string; onPlaced: (order: Placed) => void;
}) {
  const { customer, ready, ask } = useAccount();
  const { clear } = useCart();

  const [area, setArea] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { if (customer?.phone) setPhone(customer.phone); }, [customer]);

  async function place() {
    if (busy) return;
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ items: rows.map((row) => ({ slug: row.slug, qty: row.qty })), area, phone }),
      });
      const data = await response.json() as { error?: string; order?: { reference: string }; whatsapp?: string };
      if (!response.ok || !data.order) { setError(data.error || 'The order did not go through.'); return; }

      // The confirmation is handed UP to the drawer before the cart is
      // emptied. Held here, it vanished the moment `clear()` ran: no rows meant
      // this component was no longer rendered, so the customer's order number
      // was replaced by "Your cart is empty" the instant the order succeeded.
      onPlaced({ reference: data.order.reference, whatsapp: data.whatsapp ?? '' });
      clear();
    } catch {
      setError('We could not reach the shop. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  /**
   * THE ORDER IS FINISHED HERE, on the web.
   *
   * It used to end by handing the customer to WhatsApp, which made the website
   * a form that produced a message somebody else had to act on. Now the order
   * is placed, it has a reference, and the next step belongs to the shop. The
   * WhatsApp link stays because plenty of this shop's customers would rather
   * talk to a person, but it is one option among the things you might do next,
   * not the way out.
   */
  return (
    <div className="drawer-foot">
      <div className="drawer-total"><span>Total</span><b>{money(total)}</b></div>

      {/* `ready` is waited for rather than treated as signed out, or every page
          load would flash "Sign in to order" at somebody already signed in. */}
      {!ready ? (
        <button type="button" className="btn btn-solid" disabled>One moment...</button>
      ) : !customer ? (
        <>
          <button type="button" className="btn btn-solid" onClick={() => ask()}>
            Sign in to order
          </button>
          <p className="drawer-note">
            Your cart is saved. Creating an account takes a moment and gives your order a reference
            you can check later.
          </p>
        </>
      ) : (
        <>
          <label className="co-field">
            Deliver to
            <input className="acc-input" value={area} placeholder="Lekki Phase 1, Lagos"
              onChange={(event) => setArea(event.target.value)} />
          </label>
          <label className="co-field">
            Phone
            <input className="acc-input" value={phone} inputMode="tel" placeholder="08031234567"
              onChange={(event) => setPhone(event.target.value)} />
          </label>

          {error ? <p className="acc-error" role="alert">{error}</p> : null}

          <button type="button" className="btn btn-solid" onClick={place} disabled={busy || !area.trim() || !phone.trim()}>
            {busy ? 'Placing your order...' : 'Place the order'}
          </button>
          <p className="drawer-note">
            Delivery is quoted once we know the area, and confirmed before you pay. Nothing is charged
            here.
          </p>
        </>
      )}

      {/* A quiet line, not a competing button. Plenty of this shop's customers
          would still rather talk to a person, and that has to stay possible.
          What it must not be is the obvious thing to press, or the website goes
          back to being a way of composing a WhatsApp message. */}
      <p className="co-aside">
        Would rather talk to someone?{' '}
        <a href={`https://wa.me/${WHATSAPP}?text=${encodeURIComponent(fallbackMessage)}`} target="_blank" rel="noreferrer">
          Ask on WhatsApp
        </a>
      </p>
    </div>
  );
}

/**
 * What the customer sees once the order exists.
 *
 * Lives at the drawer level rather than inside Checkout, because the cart is
 * emptied the moment an order is placed and anything rendered from the cart's
 * rows disappears with it.
 */
function Placed({ order }: { order: Placed }) {
  return (
    <div className="drawer-foot">
      <p className="co-done">
        <Check size={16} /> Order <b>{order.reference}</b> is placed.
      </p>
      <p className="drawer-note co-next">
        The shop will confirm delivery to your area and how to pay. Nothing has been charged.
      </p>
      <a className="btn btn-solid" href="/account">See your order</a>
      <a
        className="btn btn-line co-plain"
        href={`https://wa.me/${WHATSAPP}?text=${encodeURIComponent(order.whatsapp)}`}
        target="_blank"
        rel="noreferrer"
      >
        Message the shop about it
      </a>
    </div>
  );
}

function CartDrawer() {
  const { lines, setQty, setOpen } = useCart();
  const { productBySlug } = useCatalogue();
  const [placed, setPlaced] = useState<Placed | null>(null);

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
          {placed ? (
            <p className="cart-empty">
              Thank you. We have your order and the shop has been told.
            </p>
          ) : rows.length === 0 ? (
            <p className="cart-empty">Your cart is empty.</p>
          ) : rows.map((row) => (
            <div className="drawer-line" key={row.slug}>
              <Artwork src={row.product.image} alt={row.product.name} shape={row.product.dims.shape} />
              <div>
                <strong>{row.product.name}</strong>
                <small>{row.product.sizeLabel} · {row.product.finish}</small>
                <div className="qty">
                  <button type="button" onClick={() => setQty(row.slug, row.qty - 1)} aria-label={`Fewer ${row.product.name}`}><Minus size={13} /></button>
                  <span>{row.qty}</span>
                  <button type="button" onClick={() => setQty(row.slug, row.qty + 1)} aria-label={`More ${row.product.name}`}><Plus size={13} /></button>
                </div>
              </div>
              <span className="price">{money(row.product.priceMinor * row.qty)}</span>
            </div>
          ))}
        </div>
        {placed ? (
          <Placed order={placed} />
        ) : rows.length > 0 ? (
          <Checkout rows={rows} total={total} fallbackMessage={message} onPlaced={setPlaced} />
        ) : null}
      </aside>
    </>
  );
}
