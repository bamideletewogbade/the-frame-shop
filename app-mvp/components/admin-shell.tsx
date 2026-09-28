'use client';

import { useEffect, useRef, useState } from 'react';
import {
  BarChart3, Boxes, Hammer, LayoutGrid, MessageSquare, Menu, Package,
  ArrowRight, Lock, Settings, Sparkles, Truck, Users, Wallet, X,
} from '@/lib/icons';

/**
 * Grouped by where a sale is in its life, not by how often we imagine she opens
 * a screen.
 *
 * The old grouping was "Every day / The work / The business / Set up", and it
 * broke on both counts. Deliveries are every bit as daily as Orders, so that
 * line described our build order rather than her day. And "The business" held
 * products, customers, projects and money, which have nothing in common except
 * that there was nowhere else to put them. A junk drawer gets worse every time
 * something is added, which is the opposite of what a growing business needs.
 *
 * This grouping follows the money: somebody asks, they order, we make it, we
 * deliver it, we get paid. New modules have an obvious home before they are
 * built, which is why Quotes and Expenses already have their slot. Returns will
 * sit under Sales, suppliers under Workshop, staff and roles under Shop.
 */
export const MODULES = [
  { group: '', items: [
    { href: '/admin', label: 'Overview', icon: LayoutGrid, built: true },
  ]},
  { group: 'Sales', items: [
    { href: '/admin/enquiries', label: 'Enquiries', icon: MessageSquare, built: true },
    { href: '/admin/projects', label: 'Quotes & projects', icon: BarChart3, built: false },
    { href: '/admin/orders', label: 'Orders', icon: Package, built: true },
    { href: '/admin/customers', label: 'Customers', icon: Users, built: true },
  ]},
  { group: 'Workshop', items: [
    { href: '/admin/production', label: 'Production', icon: Hammer, built: false },
    { href: '/admin/deliveries', label: 'Deliveries', icon: Truck, built: false },
  ]},
  { group: 'Money', items: [
    { href: '/admin/money', label: 'Money', icon: Wallet, built: true },
  ]},
  { group: 'Shop', items: [
    { href: '/admin/products', label: 'Products & stock', icon: Boxes, built: true },
    { href: '/admin/agent', label: 'Agent', icon: MessageSquare, built: true },
    { href: '/admin/assistant', label: 'Assistant', icon: Sparkles, built: true },
    { href: '/admin/settings', label: 'Settings', icon: Settings, built: false },
  ]},
];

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
            title={pinned ? 'Unpin navigation' : 'Keep navigation expanded'} onClick={() => setPinned((value) => !value)}>TF</button>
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
    </div>
  );
}
