'use client';

import { useState } from 'react';
import {
  BarChart3, Boxes, Hammer, LayoutGrid, MessageSquare, Menu, Package,
  Settings, Sparkles, Truck, Users, Wallet, X,
} from '@/lib/icons';

export const MODULES = [
  { group: 'Every day', items: [
    { href: '/admin', label: 'Today', icon: LayoutGrid, built: true },
    { href: '/admin/enquiries', label: 'Enquiries', icon: MessageSquare, built: true },
    { href: '/admin/orders', label: 'Orders', icon: Package, built: true },
  ]},
  { group: 'The work', items: [
    { href: '/admin/production', label: 'Production', icon: Hammer, built: false },
    { href: '/admin/deliveries', label: 'Deliveries', icon: Truck, built: false },
  ]},
  { group: 'The business', items: [
    { href: '/admin/products', label: 'Products & stock', icon: Boxes, built: true },
    { href: '/admin/customers', label: 'Customers', icon: Users, built: true },
    { href: '/admin/projects', label: 'Projects & quotes', icon: BarChart3, built: false },
    { href: '/admin/money', label: 'Money', icon: Wallet, built: false },
  ]},
  { group: 'Set up', items: [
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
              <h4>{group.group}</h4>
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
