'use client';

import { useEffect, useRef, useState } from 'react';
import {
  Boxes, Hammer, House, MessageSquare, Menu, MoreHorizontal, Package,
  ArrowRight, Images, Lock, Megaphone, Ruler, Settings, Star, Truck, Users, Wallet, X,
} from '@/lib/icons';
import { LogoMark } from '@/components/logo';

/**
 * Five screens she uses every day, then everything else under "More".
 *
 * The menu used to list thirteen screens in five groups, which is a map of what
 * was built rather than of her day. Her day is: what needs me (Today), what
 * people have ordered, who is asking, what is in the shop, and whether money
 * came in. Those five are always one tap away, on a phone in the bottom bar.
 * The rest are still here, one tap further, and nothing was removed.
 */
const EVERYDAY = [
  { href: '/admin', label: 'Today', short: 'Today', icon: House, built: true },
  { href: '/admin/orders', label: 'Orders', short: 'Orders', icon: Package, built: true },
  { href: '/admin/enquiries', label: 'Enquiries', short: 'Enquiries', icon: MessageSquare, built: true },
  { href: '/admin/products', label: 'Products & stock', short: 'Products', icon: Boxes, built: true },
  { href: '/admin/financials', label: 'Financials', short: 'Financials', icon: Wallet, built: true },
];

/**
 * Kept deliberately short (2026-11). Quotes & projects, Order desk, the
 * WhatsApp agent and the Assistant are off the menu for now; their pages send
 * people back to Today (proxy.ts) and the AI ones are switched off in
 * lib/features.ts. The code is all still there.
 */
export const MODULES = [
  { group: '', items: EVERYDAY },
  { group: 'More', items: [
    { href: '/admin/campaigns', label: 'Campaigns', icon: Megaphone, built: true },
    { href: '/admin/framing-studio', label: 'Framing studio', icon: Ruler, built: true },
    { href: '/admin/collection', label: 'Image collection', icon: Images, built: true },
    { href: '/admin/production', label: 'Workshop', icon: Hammer, built: true },
    { href: '/admin/deliveries', label: 'Deliveries', icon: Truck, built: true },
    { href: '/admin/customers', label: 'Customers', icon: Users, built: true },
    { href: '/admin/reviews', label: 'Reviews', icon: Star, built: true },
    { href: '/admin/settings', label: 'Settings', icon: Settings, built: true },
  ]},
];

/** On a phone, four everyday screens and More fit the bottom bar at a 44px touch size. */
const TABS = EVERYDAY.filter((item) => item.href !== '/admin/products');

/** Clearing the cookie is the server's job, so this asks rather than deletes. */
async function signOut() {
  await fetch('/api/admin/session', { method: 'DELETE' }).catch(() => {});
  window.location.href = '/admin/login';
}

export function AdminShell({ current, title, lead, children }: {
  current: string; title: string; lead?: string; children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      setPinned(false);
      if (window.matchMedia('(max-width: 900px)').matches) toggle.current?.focus();
      else heading.current?.focus();
    };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, []);
  return (
    <div className="ad" data-open={open ? 'true' : 'false'}>
      <a className="ad-skip" href="#admin-content">Skip to content</a>
      <aside className="ad-side" data-open={open ? 'true' : 'false'} data-pinned={pinned ? 'true' : 'false'}>
        <div className="ad-brand">
          <button type="button" className="ad-pin" aria-label="Keep navigation expanded" aria-pressed={pinned}
            title={pinned ? 'Unpin navigation' : 'Keep navigation expanded'} onClick={() => setPinned((value) => !value)}><LogoMark size={26} /></button>
          <div className="ad-brand-copy"><b>The Frame Shop</b><span>Back office</span></div>
          <button ref={toggle} type="button" className="ad-burger" onClick={() => setOpen((value) => !value)}
            aria-controls="admin-navigation" aria-expanded={open} aria-label={open ? 'Close menu' : 'Open menu'}>
            {open ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
        <nav id="admin-navigation" aria-label="Admin navigation">
          {MODULES.map((group) => (
            <div className="ad-group" key={group.group}>
              {group.group ? <h4>{group.group}</h4> : null}
              {group.items.map(({ href, label, icon: Icon, built }) => (
                <a key={href} href={href} title={built ? label : `${label} (planned)`} aria-label={built ? label : `${label} (planned)`}
                  aria-current={href === current ? 'page' : undefined} className={href === current ? 'active' : ''} onClick={() => setOpen(false)}>
                  <Icon size={18} aria-hidden="true" /> <span className="ad-nav-label">{label}</span>
                  {built ? null : <em>planned</em>}
                </a>
              ))}
            </div>
          ))}
        </nav>
        <a className="ad-exit" href="/" aria-label="View the shop" title="View the shop"><ArrowRight size={18} /><span className="ad-nav-label">View the shop</span></a>
        <button type="button" className="ad-signout" onClick={signOut} aria-label="Sign out" title="Sign out"><Lock size={18} /><span className="ad-nav-label">Sign out</span></button>
      </aside>

      <div className="ad-main">
        <header className="ad-top">
          <div>
            <h1 ref={heading} tabIndex={-1}>{title}</h1>
            {lead ? <p>{lead}</p> : null}
          </div>
        </header>
        <main id="admin-content" className="ad-body" tabIndex={-1}>{children}</main>
      </div>

      {/* Phone only. The thumb's reach, not the top of the screen. */}
      <nav className="ad-tabs" aria-label="Main screens">
        {TABS.map(({ href, short, icon: Icon }) => (
          <a key={href} href={href} aria-current={href === current ? 'page' : undefined}>
            <Icon size={20} aria-hidden="true" /><span>{short}</span>
          </a>
        ))}
        <button type="button" aria-expanded={open} aria-controls="admin-navigation"
          aria-current={!TABS.some((tab) => tab.href === current) ? 'page' : undefined}
          onClick={() => { setOpen((value) => !value); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
          <MoreHorizontal size={20} aria-hidden="true" /><span>More</span>
        </button>
      </nav>
    </div>
  );
}
