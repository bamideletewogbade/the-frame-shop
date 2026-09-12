'use client';

import { useState } from 'react';
import {
  BarChart3, Boxes, Hammer, LayoutGrid, MessageSquare, Menu, Package,
  Settings, Sparkles, Truck, Users, Wallet, X,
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
  return (
    <div className="ad" data-open={open ? 'true' : 'false'}>
      {open ? <div className="ad-veil" onClick={() => setOpen(false)} /> : null}
      {/* Position set inline: a stylesheet override for this kept losing to the
          base rule, and the drawer stranding off screen is not worth debugging. */}
      <aside className="ad-side" data-open={open ? 'true' : 'false'}>
        <div className="ad-brand">
          <b>The Frame Shop</b>
          <span>Back office</span>
        </div>
        <nav>
          {MODULES.map((group) => (
            <div className="ad-group" key={group.group}>
              {group.group ? <h4>{group.group}</h4> : null}
              {group.items.map(({ href, label, icon: Icon, built }) => (
                <a key={href} href={href} className={href === current ? 'active' : ''} onClick={() => setOpen(false)}>
                  <Icon size={16} /> {label}
                  {built ? null : <em>soon</em>}
                </a>
              ))}
            </div>
          ))}
        </nav>
        <a className="ad-exit" href="/">View the shop →</a>
        <button type="button" className="ad-signout" onClick={signOut}>Sign out</button>
      </aside>

      <div className="ad-main">
        <header className="ad-top">
          <button type="button" className="ad-burger" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-label={open ? 'Close menu' : 'Open menu'}>
            {open ? <X size={18} /> : <Menu size={18} />}
          </button>
          <div>
            <h1>{title}</h1>
            {lead ? <p>{lead}</p> : null}
          </div>
        </header>
        <div className="ad-body">{children}</div>
      </div>
    </div>
  );
}
