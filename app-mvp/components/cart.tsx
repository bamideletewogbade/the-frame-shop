'use client';

import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { Minus, Plus, ShoppingBag, X } from '@/lib/icons';
import { money, productBySlug } from '@/data/catalogue';
import { Artwork } from '@/components/artwork';

const WHATSAPP = '2348168572880';

type Line = { slug: string; qty: number };
type CartApi = {
  lines: Line[];
  count: number;
  add: (slug: string) => void;
  setQty: (slug: string, qty: number) => void;
  open: boolean;
  setOpen: (open: boolean) => void;
};

const CartContext = createContext<CartApi | null>(null);
export const useCart = () => {
  const cart = useContext(CartContext);
  if (!cart) throw new Error('useCart used outside CartProvider');
  return cart;
};

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [lines, setLines] = useState<Line[]>([]);
  const [open, setOpen] = useState(false);

  // Restore after mount so the server and client render the same first pass.
  useEffect(() => {
    try {
      const saved = localStorage.getItem('tfs-cart');
      if (saved) setLines(JSON.parse(saved));
    } catch {}
  }, []);

  useEffect(() => {
    try { localStorage.setItem('tfs-cart', JSON.stringify(lines)); } catch {}
  }, [lines]);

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
      setOpen(true);
    },
    setQty(slug, qty) {
      setLines((current) => qty <= 0
        ? current.filter((line) => line.slug !== slug)
        : current.map((line) => line.slug === slug ? { ...line, qty } : line));
    },
    open,
    setOpen,
  }), [lines, open]);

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

function CartDrawer() {
  const { lines, setQty, setOpen } = useCart();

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
        {rows.length > 0 ? (
          <div className="drawer-foot">
            <div className="drawer-total"><span>Total</span><b>{money(total)}</b></div>
            <button type="button" className="btn btn-solid" disabled>Pay by card</button>
            <a
              className="btn wa"
              href={`https://wa.me/${WHATSAPP}?text=${encodeURIComponent(message)}`}
              target="_blank"
              rel="noreferrer"
            >
              Order on WhatsApp
            </a>
            {/* Card is genuinely not wired yet, so the button stays disabled.
                The note says what to do instead rather than apologising for a
                build stage the customer has no reason to care about. */}
            <p className="drawer-note">
              Card payment is coming shortly. Order on WhatsApp now and your whole cart goes with it,
              every piece, size, finish and the total.
            </p>
          </div>
        ) : null}
      </aside>
    </>
  );
}
