'use client';

import { money } from '@/data/catalogue';

/**
 * Choosing a size: one list, smallest to biggest, each line with its price.
 * It is a plain dropdown on purpose. On a phone it opens the system's own
 * picker, which every customer already knows how to use, and a list of 27
 * sizes takes one row on the page. Under it, Portrait or Landscape.
 */
export function SizePicker({ sizes, prices, tooBig, preset, landscape, onPreset, onOwn, onLandscape }: {
  /** The offered sizes, short side first. */
  sizes: Array<[number, number]>;
  /** Kobo for each size in the option chosen; 0 when it is not priced. */
  prices: number[];
  tooBig: (w: number, h: number) => boolean;
  preset: number | 'own';
  landscape: boolean;
  onPreset: (index: number) => void;
  onOwn: () => void;
  onLandscape: (value: boolean) => void;
}) {
  const own = preset === 'own';
  const chosen = own ? null : sizes[preset];
  const square = chosen ? chosen[0] === chosen[1] : false;

  return (
    <div className="szp">
      <label className="szp-select">
        <span className="sr-only">Size</span>
        <select value={own ? 'own' : String(preset)} onChange={(event) => {
          if (event.target.value === 'own') onOwn();
          else onPreset(Number(event.target.value));
        }}>
          {sizes.map(([w, h], index) => {
            const off = tooBig(w, h);
            const name = landscape ? `${h} × ${w}` : `${w} × ${h}`;
            return (
              <option key={`${w}x${h}`} value={index} disabled={off}>
                {name} in · {off ? 'too big for this picture' : prices[index] ? money(prices[index]) : 'ask us'}
              </option>
            );
          })}
          {/* "My own size" is hidden for now (Nov 2026); the custom-size form behind it still works if this comes back. */}
        </select>
      </label>

      {own || square ? null : (
        <div className="szp-way" role="group" aria-label="Orientation">
          <button type="button" aria-pressed={!landscape} onClick={() => onLandscape(false)}>
            <i className="is-tall" aria-hidden="true" /> Portrait
          </button>
          <button type="button" aria-pressed={landscape} onClick={() => onLandscape(true)}>
            <i className="is-wide" aria-hidden="true" /> Landscape
          </button>
        </div>
      )}
    </div>
  );
}
