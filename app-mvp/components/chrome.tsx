'use client';

import { CartButton } from '@/components/cart';
import { useAccount } from '@/components/account';
import { MapPin, MessageCircle, Phone, UserRound } from '@/lib/icons';
import { brands, categories } from '@/data/catalogue';

/**
 * Renders nothing until the session is known.
 *
 * Showing "Sign in" first and swapping it for a name a moment later makes the
 * masthead jump on every page load, and briefly tells a signed in customer they
 * are not. A blank slot of a fixed width costs nothing and never lies.
 */
function AccountLink() {
  const { customer, ready, ask } = useAccount();
  if (!ready) return <span className="mast-account is-waiting" aria-hidden="true" />;

  if (!customer) {
    return (
      <button type="button" className="mast-account" onClick={() => ask()}>
        <UserRound size={15} /> <span>Sign in</span>
      </button>
    );
  }

  return (
    <a className="mast-account" href="/account" title={customer.email}>
      <UserRound size={15} /> <span>{customer.name.split(' ')[0]}</span>
    </a>
  );
}

export function Masthead() {
  return (
    <header className="masthead">
      <div className="shell masthead-inner">
        <a className="wordmark" href="/">
          <b>The Frame Shop</b>
          <span>Lagos</span>
        </a>
        <nav>
          <a href="/#shop">Shop</a>
          <a href="/#gallery-walls">Gallery walls</a>
          <a href="/try">See it on your wall</a>
          <a href="/projects">Projects</a>
          <a href="/#visit">Visit</a>
        </nav>
        <div className="mast-end">
          <AccountLink />
          <CartButton />
        </div>
      </div>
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
            <h4>The Frame Shop</h4>
            {/* Her own line, from her own graphics, rather than one we wrote. */}
            <p className="foot-tagline">Art that feels like home.</p>
            <p>Wall frames for homes and hotels. Premium finish, nationwide delivery.</p>
          </div>
          <div>
            <h4>Shop</h4>
            {categories.filter((category) => category.brandId === 'tfs').map((category) => (
              <a key={category.id} href={`/#${category.id}`}>{category.name}</a>
            ))}
          </div>
          <div>
            <h4>Help</h4>
            <a href="/try">See it on your wall</a>
            <a href="/projects">Hotels, short-lets and designers</a>
            <a href="/#visit">Delivery</a>
            <a href="/#portraits">Made to order</a>
            <a href="/account">Your orders</a>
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
