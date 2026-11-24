'use client';

import { useEffect, useRef, useState } from 'react';
import {
  Boxes, ExternalLink, Hammer, House, Images, LogOut, Megaphone, Menu,
  MessageSquare, Package, PanelLeftClose, PanelLeftOpen, Ruler, Settings,
  Star, Truck, Users, Wallet, X,
} from '@/lib/icons';

/**
 * Five screens she uses every day, then everything else under "More".
 *
 * Matches the Stitch back-office navigation: warm paper sidebar on desktop
 * (expanded by default, collapsible to a slim icon rail) and a clean five-tab
 * paper bar at the bottom on mobile.
 */
const EVERYDAY = [
  { href: '/admin', label: 'Today', short: 'Today', icon: House, built: true },
  { href: '/admin/orders', label: 'Orders', short: 'Orders', icon: Package, built: true },
  { href: '/admin/enquiries', label: 'Enquiries', short: 'Enquiries', icon: MessageSquare, built: true },
  { href: '/admin/products', label: 'Products & stock', short: 'Products', icon: Boxes, built: true },
  { href: '/admin/financials', label: 'Financials', short: 'Money', icon: Wallet, built: true },
];

export const MODULES = [
  { group: 'Everyday', items: EVERYDAY },
  { group: 'More', items: [
    { href: '/admin/production', label: 'Workshop', icon: Hammer, built: true },
    { href: '/admin/deliveries', label: 'Deliveries', icon: Truck, built: true },
    { href: '/admin/customers', label: 'Customers', icon: Users, built: true },
    { href: '/admin/reviews', label: 'Reviews', icon: Star, built: true },
    { href: '/admin/campaigns', label: 'Campaigns', icon: Megaphone, built: true },
    { href: '/admin/framing-studio', label: 'Framing studio', icon: Ruler, built: true },
    { href: '/admin/collection', label: 'Image collection', icon: Images, built: true },
    { href: '/admin/settings', label: 'Settings', icon: Settings, built: true },
  ]},
];

/** On a phone, Today, Orders, Enquiries, Money and More sit in the bottom bar. */
const TABS = EVERYDAY.filter((item) => item.href !== '/admin/products');

/** Clearing the cookie is the server's job, so this asks rather than deletes. */
async function signOut() {
  await fetch('/api/admin/session', { method: 'DELETE' }).catch(() => {});
  window.location.href = '/admin/login';
}

function FrameGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="ad-brand-glyph" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
      <polygon points="4,5 19,3 20,19 5,21" />
      <polygon points="7.5,8 16,6.8 16.8,16 8.2,17.2" stroke="#9A7433" strokeWidth="1.25" />
    </svg>
  );
}

export function AdminShell({ current, title, lead, hideTitle = false, children }: {
  current: string; title: string; lead?: string;
  /** Keep the page heading for screen readers but not on screen, for a page whose own design opens it (Today). */
  hideTitle?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      if (window.matchMedia('(max-width: 900px)').matches) toggle.current?.focus();
      else heading.current?.focus();
    };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, []);

  return (
    <div className="ad" data-open={open ? 'true' : 'false'} data-collapsed={collapsed ? 'true' : 'false'}>
      <a className="ad-skip" href="#admin-content">Skip to content</a>

      <aside className="ad-side" data-open={open ? 'true' : 'false'} data-collapsed={collapsed ? 'true' : 'false'} aria-label="Primary navigation">
        <div className="ad-side-top">
          <div className="ad-brand">
            <a href="/admin" className="ad-brand-link" aria-label="The Frame Shop — Today">
              <FrameGlyph />
              <div className="ad-brand-copy">
                <b>The Frame Shop</b>
                <span>Lagos</span>
              </div>
            </a>
            <button
              type="button"
              className="ad-collapse"
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-pressed={collapsed}
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              onClick={() => setCollapsed((value) => !value)}
            >
              {collapsed ? <PanelLeftOpen size={18} aria-hidden="true" /> : <PanelLeftClose size={18} aria-hidden="true" />}
            </button>
            <button
              ref={toggle}
              type="button"
              className="ad-burger"
              onClick={() => setOpen((value) => !value)}
              aria-controls="admin-navigation"
              aria-expanded={open}
              aria-label={open ? 'Close menu' : 'Open menu'}
            >
              {open ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>

          <nav id="admin-navigation" aria-label="Admin navigation">
            {MODULES.map((group) => (
              <div className="ad-group" key={group.group}>
                {group.group ? <h4>{group.group}</h4> : null}
                {group.items.map(({ href, label, icon: Icon, built }) => (
                  <a
                    key={href}
                    href={href}
                    title={built ? label : `${label} (planned)`}
                    aria-label={built ? label : `${label} (planned)`}
                    aria-current={href === current ? 'page' : undefined}
                    className={href === current ? 'active' : ''}
                    onClick={() => setOpen(false)}
                  >
                    <Icon size={18} aria-hidden="true" />
                    <span className="ad-nav-label">{label}</span>
                    {built ? null : <em>planned</em>}
                  </a>
                ))}
              </div>
            ))}
          </nav>
        </div>

        <div className="ad-side-foot">
          <a className="ad-exit" href="/" aria-label="View the shop" title="View the shop">
            <ExternalLink size={17} aria-hidden="true" />
            <span className="ad-nav-label">View the shop</span>
          </a>
          <button type="button" className="ad-signout" onClick={signOut} aria-label="Sign out" title="Sign out">
            <LogOut size={17} aria-hidden="true" />
            <span className="ad-nav-label">Sign out</span>
          </button>
        </div>
      </aside>

      <div className="ad-main">
        <header className={hideTitle ? 'ad-top sr-only' : 'ad-top'}>
          <div>
            <h1 ref={heading} tabIndex={-1}>{title}</h1>
            {lead ? <p>{lead}</p> : null}
          </div>
        </header>
        <main id="admin-content" className={hideTitle ? 'ad-body is-flush' : 'ad-body'} tabIndex={-1}>
          {children}
        </main>
      </div>

      {/* Phone only. The thumb's reach, not the top of the screen. */}
      <nav className="ad-tabs" aria-label="Main screens">
        {TABS.map(({ href, short, icon: Icon }) => (
          <a key={href} href={href} aria-current={href === current ? 'page' : undefined}>
            <Icon size={20} aria-hidden="true" />
            <span>{short}</span>
          </a>
        ))}
        <button
          type="button"
          aria-expanded={open}
          aria-controls="admin-navigation"
          aria-current={!TABS.some((tab) => tab.href === current) ? 'page' : undefined}
          onClick={() => {
            setOpen((value) => !value);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        >
          <Menu size={20} aria-hidden="true" />
          <span>More</span>
        </button>
      </nav>
    </div>
  );
}
