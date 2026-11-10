'use client';

import { useCallback, useEffect, useState } from 'react';
import { CartButton } from '@/components/cart';
import { SearchPanel } from '@/components/search-panel';
import { useAccount } from '@/components/account';
import { MapPin, Menu, MessageCircle, Phone, Search, UserRound, X } from '@/lib/icons';
import { brands } from '@/data/catalogue';
import { Logo, LogoMark } from '@/components/logo';

/**
 * Renders nothing until the session is known.
 *
 * Showing "Sign in" first and swapping it for a name a moment later makes the
 * masthead jump on every page load, and briefly tells a signed in customer they
 * are not. A blank slot of a fixed width costs nothing and never lies.
 */
function AccountLink() {
  const { customer, ready, ask } = useAccount();
  if (!ready) return <span className="sh-icon is-waiting" aria-hidden="true" />;

  // Signed out goes to "Your orders": orders placed on this device first, and
  // signing in offered there as an option, never as a wall.
  if (!customer) {
    return (
      <a className="sh-icon" href="/account" aria-label="Your orders" title="Your orders">
        <UserRound size={19} />
      </a>
    );
  }

  return (
    <a className="sh-icon" href="/account" aria-label={`Your account, ${customer.name.split(' ')[0]}`} title={customer.email}>
      <UserRound size={19} />
    </a>
  );
}

/**
 * Plain on purpose: what a customer who has come to buy needs, and nothing
 * else. The ticker, the dark hero and the scroll effects made the first screen
 * work hard to say very little.
 */
const NAV = [
  { href: '/', label: 'Home' },
  { href: '/shop', label: 'Shop' },
  { href: '/shop?aisle=frames', label: 'Frames' },
  { href: '/shop?aisle=decor', label: 'Decor' },
  { href: '/custom', label: 'Custom framing' },
];

export function Masthead() {
  const [menu, setMenu] = useState(false);
  const [searching, setSearching] = useState(false);
  const [here, setHere] = useState('');
  const closeSearch = useCallback(() => setSearching(false), []);

  // Which link is the current page. Read after mount so the server and the
  // first client render agree.
  useEffect(() => { setHere(window.location.pathname + window.location.search); }, []);
  useEffect(() => {
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') { setMenu(false); setSearching(false); } };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, []);

  const current = (href: string) => (href === '/' ? here === '/' : here === href) ? 'page' as const : undefined;

  return (
    <header className="site-head" data-menu={menu ? 'open' : 'closed'}>
      <div className="shell sh-row">
        <button type="button" className="sh-icon sh-burger" aria-label={menu ? 'Close menu' : 'Open menu'}
          aria-expanded={menu} aria-controls="site-nav" onClick={() => setMenu((value) => !value)}>
          {menu ? <X size={20} /> : <Menu size={20} />}
        </button>

        <a className="sh-mark" href="/" aria-label="The Frame Shop, home">
          <LogoMark size={40} />
          <span aria-hidden="true">The Frame Shop</span>
        </a>

        <nav id="site-nav" className="sh-nav" aria-label="Shop">
          {NAV.map((item) => (
            <a key={item.href} href={item.href} aria-current={current(item.href)} onClick={() => setMenu(false)}>{item.label}</a>
          ))}
          <a className="sh-nav-extra" href="/projects">Hotels and projects</a>
          <a className="sh-nav-extra" href="/try">See it on your wall</a>
        </nav>

        <div className="sh-end">
          <button type="button" className="sh-icon" aria-label="Search the shop" aria-expanded={searching}
            onClick={() => { setMenu(false); setSearching(true); }}>
            <Search size={19} />
          </button>
          <AccountLink />
          <CartButton compact />
        </div>
      </div>

      {searching ? <SearchPanel onClose={closeSearch} /> : null}
    </header>
  );
}

const WHATSAPP = '2348168572880';
const ADDRESS = '60 Shipeolu Street, Palmgrove, Lagos';

/**
 * The footer is where people look when they already know what they want: the
 * number, the address, the way to a particular kind of piece. So it leads with
 * the three things a customer acts on (message, call, directions) and then
 * links every part of the shop by name.
 *
 * HER OTHER PAGES ARE LISTED WHETHER OR NOT THEY SELL HERE. Decors Store and
 * TFS Gallery are `live: false`, which means their products are not on this
 * site yet. Their Instagram pages are real and active today, and a customer
 * looking for interiors should find them from here. The loop used to filter on
 * `live`, so both handles were silently missing.
 */
export function SiteFooter() {
  const family = brands.filter((brand) => brand.id !== 'tfs');
  return (
    <footer className="foot">
      <div className="shell">
        <div className="foot-quick">
          <p className="foot-lede">Have a wall in mind? Send us a photograph.</p>
          <div className="foot-actions">
            <a className="foot-btn is-solid" href={`https://wa.me/${WHATSAPP}`} target="_blank" rel="noreferrer">
              <MessageCircle size={16} /> WhatsApp us
            </a>
            <a className="foot-btn" href={`tel:+${WHATSAPP}`}>
              <Phone size={16} /> +234 816 857 2880
            </a>
            <a
              className="foot-btn"
              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(ADDRESS)}`}
              target="_blank"
              rel="noreferrer"
            >
              <MapPin size={16} /> Get directions
            </a>
          </div>
        </div>

        <div className="foot-grid">
          <div>
            <div className="foot-logo"><Logo width={150} /></div>
            {/* Her own line, from her own graphics, rather than one we wrote. */}
            <p className="foot-tagline">Art that feels like home.</p>
            <p>Wall frames for homes and hotels. Premium finish, nationwide delivery.</p>
          </div>
          <div>
            <h4>Shop</h4>
            <a href="/shop?aisle=frames">Frames</a>
            <a href="/shop?aisle=decor">Decor</a>
            <a href="/custom">Custom framing</a>
            <a href="/shop">Everything</a>
          </div>
          <div>
            <h4>Help</h4>
            <a href="/try">See it on your wall</a>
            <a href="/projects">Hotels, short-lets and designers</a>
            <a href="/account">Your orders</a>
            <a href={`https://wa.me/${WHATSAPP}`} target="_blank" rel="noreferrer">Delivery questions</a>
          </div>
          <div>
            <h4>Visit</h4>
            <p>60 Shipeolu Street<br />Palmgrove, Lagos</p>
            <a href="https://instagram.com/theframe_shop" target="_blank" rel="noreferrer">@theframe_shop</a>
          </div>
        </div>

        <div className="foot-family">
          <h4>Also from the same studio</h4>
          <div className="foot-family-row">
            {family.map((brand) => (
              <a key={brand.id} href={`https://instagram.com/${brand.instagram}`} target="_blank" rel="noreferrer">
                <b>{brand.name}</b>
                <span>{brand.tagline}</span>
                <i>@{brand.instagram}</i>
              </a>
            ))}
          </div>
        </div>

        <div className="foot-base">
          <span>The Frame Shop, Lagos</span>
          <span>Built by Aksen Labs</span>
        </div>
      </div>
    </footer>
  );
}
