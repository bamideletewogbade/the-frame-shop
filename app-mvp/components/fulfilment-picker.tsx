'use client';

import { useMemo, useState } from 'react';
import { SavedAddressPicker } from '@/components/saved-address-picker';
import { money } from '@/data/catalogue';
import { deliveryPlaces, type Zone } from '@/data/settings';

export type Fulfilment = 'delivery' | 'collection';
export type PayAt = 'online' | 'store';

const OTHER = '__other';

/**
 * How the order reaches the customer, and how they pay. Shared by the cart
 * checkout and custom framing so both work the same way:
 *
 *   Deliver to me        pay online, the delivery fee included
 *   Pick up, pay online  pay now, collect at the studio
 *   Pick up, pay there   the order is saved, sent on WhatsApp, paid on collection
 *
 * The area is chosen from the shop's own list of places, so the fee is known
 * before paying. An area not on the list can still order: the goods are paid
 * now and the delivery fee is sent on WhatsApp before dispatch.
 */
export function FulfilmentPicker({
  zones, shopAddress, deliveryHint, fulfilment, onFulfilment, payAt, onPayAt,
  area, onArea, address, onAddress, onPhone, zone, feeMinor, van,
}: {
  zones: Zone[];
  shopAddress: string;
  /** Under "Deliver to me": how long delivery takes. */
  deliveryHint: string;
  fulfilment: Fulfilment;
  onFulfilment: (value: Fulfilment) => void;
  payAt: PayAt;
  onPayAt: (value: PayAt) => void;
  area: string;
  onArea: (value: string) => void;
  address: string;
  onAddress: (value: string) => void;
  onPhone: (value: string) => void;
  /** The zone the area matched, worked out by the parent the same way the server does. */
  zone: Zone | null;
  feeMinor: number;
  /** The order has a van-sized piece, so a zone's van extra is in the fee. */
  van: boolean;
}) {
  const groups = useMemo(() => deliveryPlaces(zones), [zones]);
  const listed = groups.some(({ places }) => places.some((place) => place.toLowerCase() === area.trim().toLowerCase()));
  const [other, setOther] = useState(false);
  // A saved area that is not on the list (typed on an earlier visit) opens the "not listed" box.
  const otherOpen = !listed && (other || Boolean(area.trim()));
  const choice = listed ? `place:${area.trim().toLowerCase()}` : otherOpen ? OTHER : '';

  return (
    <div className="fp">
      <div className="cf-choices is-two" role="radiogroup" aria-label="Delivery or pickup">
        <button type="button" role="radio" aria-checked={fulfilment === 'delivery'} aria-pressed={fulfilment === 'delivery'} onClick={() => onFulfilment('delivery')}>
          <b>Deliver to me</b><small>{deliveryHint}</small>
        </button>
        <button type="button" role="radio" aria-checked={fulfilment === 'collection'} aria-pressed={fulfilment === 'collection'} onClick={() => onFulfilment('collection')}>
          <b>Pick up at studio</b><small>{shopAddress}</small>
        </button>
      </div>

      {fulfilment === 'collection' ? (
        <div className="cf-subchoice">
          <span className="cf-sublabel">How will you pay?</span>
          <div className="cf-choices is-two" role="radiogroup" aria-label="How will you pay">
            <button type="button" role="radio" aria-checked={payAt === 'online'} aria-pressed={payAt === 'online'} onClick={() => onPayAt('online')}>
              <b>Pay online now</b><small>Card or bank transfer</small>
            </button>
            <button type="button" role="radio" aria-checked={payAt === 'store'} aria-pressed={payAt === 'store'} onClick={() => onPayAt('store')}>
              <b>Pay at the studio</b><small>Send the order on WhatsApp, pay when you collect</small>
            </button>
          </div>
        </div>
      ) : (
        <>
          <SavedAddressPicker onChoose={(saved) => {
            onArea(saved.area);
            onAddress(saved.address);
            if (saved.phone) onPhone(saved.phone);
          }} />

          {groups.length ? (
            <label className="fp-area">Your area
              <span className="fp-select">
                <select required value={choice} onChange={(event) => {
                  const value = event.target.value;
                  if (value === OTHER) { setOther(true); onArea(''); return; }
                  setOther(false);
                  const place = groups.flatMap((group) => group.places).find((entry) => `place:${entry.toLowerCase()}` === value);
                  onArea(place ?? '');
                }}>
                  <option value="" disabled>Choose your area</option>
                  {groups.map(({ zone: group, places }) => (
                    <optgroup key={group.id} label={`${group.name} · ${money(group.feeMinor)}`}>
                      {places.map((place) => <option key={place} value={`place:${place.toLowerCase()}`}>{place}</option>)}
                    </optgroup>
                  ))}
                  <option value={OTHER}>My area is not listed</option>
                </select>
              </span>
            </label>
          ) : null}

          {!groups.length || otherOpen ? (
            <label>{groups.length ? 'Which area or town?' : 'Area or town'}
              <input className="acc-input" required value={area} autoComplete="address-level2" placeholder="e.g. Ibadan, Abeokuta, Ikorodu"
                onChange={(event) => onArea(event.target.value)} />
            </label>
          ) : null}

          {zone ? (
            <p className="fp-fee" aria-live="polite">
              Delivery to {zone.name}: <b>{money(feeMinor)}</b>
              {zone.days ? ` · ${zone.days}` : ''}
              {van && zone.vanExtraMinor ? <small>Includes {money(zone.vanExtraMinor)} for a large piece that goes by van</small> : null}
            </p>
          ) : area.trim() ? (
            <p className="fp-fee is-quote" aria-live="polite">
              We will send the delivery fee for {area.trim()} on WhatsApp before we dispatch. You pay for your order now.
            </p>
          ) : null}

          <label>Street address or landmark
            <input className="acc-input" required value={address} autoComplete="street-address" placeholder="House number and street, or a landmark"
              onChange={(event) => onAddress(event.target.value)} />
          </label>
        </>
      )}
    </div>
  );
}
