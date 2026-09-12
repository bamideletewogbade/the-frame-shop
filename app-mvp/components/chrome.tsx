'use client';

import { CartButton } from '@/components/cart';
import { useAccount } from '@/components/account';
import { UserRound } from '@/lib/icons';
import { liveBrands } from '@/data/catalogue';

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

export function SiteFooter() {
  const others = liveBrands().filter((brand) => brand.id !== 'tfs');
  return (
    <footer className="foot">
      <div className="shell">
        <div className="foot-grid">
          <div>
            <h4>The Frame Shop</h4>
            <p>Wall frames for elegant homes and hotels. Premium finish, nationwide delivery.</p>
          </div>
          <div>
            <h4>Visit</h4>
            <p>60 Shipeolu Street</p>
            <p>Palmgrove, Lagos</p>
          </div>
          <div>
            <h4>Talk to us</h4>
            <a href="https://wa.me/2348168572880" target="_blank" rel="noreferrer">WhatsApp</a>
            <a href="https://instagram.com/theframe_shop" target="_blank" rel="noreferrer">@theframe_shop</a>
            {others.map((brand) => (
              <a key={brand.id} href={`https://instagram.com/${brand.instagram}`} target="_blank" rel="noreferrer">
                @{brand.instagram}
              </a>
            ))}
          </div>
          <div>
            <h4>Orders</h4>
            <a href="/projects">Hotels and designers</a>
            <a href="/#shop">Delivery</a>
            <a href="/#shop">Made to order</a>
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
