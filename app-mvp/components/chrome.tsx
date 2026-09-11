'use client';

import { CartButton } from '@/components/cart';
import { liveBrands } from '@/data/catalogue';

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
        <CartButton />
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
