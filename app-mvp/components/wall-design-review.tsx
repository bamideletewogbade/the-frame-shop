'use client';
import type { WallDesign } from '@/data/wall-design';
import { quoteTotals } from '@/data/admin-store';
import { money } from '@/data/catalogue';
import { WallImage } from './wall-image';

export function WallDesignReview({ design, token, selected, onSelect, rooms, deliveryMinor, depositPct, locked = false }: {
  design: WallDesign; token?: string; selected: string; onSelect?: (id: string) => void;
  rooms: number; deliveryMinor: number; depositPct: number; locked?: boolean;
}) {
  return <section className="wall-review" aria-label="Your wall design">
    <div className="wall-heading"><div><p className="eyebrow">Made for your space</p><h2>{locked ? 'The agreed design' : 'Picture it on your wall'}</h2></div></div>
    {design.wallImageId ? <details className="wall-original"><summary>See the original wall</summary><WallImage id={design.wallImageId} token={token} alt="Original room photograph" /></details> : null}
    <div className="wall-options">
      {design.options.filter((option) => !locked || option.id === design.selectedOptionId).map((option) => {
        const total = quoteTotals({ items: option.items, rooms, deliveryMinor, depositPct }).total;
        return <article className={`wall-option ${selected === option.id ? 'is-selected' : ''}`} key={option.id}>
          <WallImage id={option.imageId} token={token} alt={`${option.label}: proposed arrangement on your wall`} />
          {!option.imageId ? <p className="muted">Mockup being prepared</p> : null}
          <div className="wall-option-body"><h3>{option.label}</h3><strong className="money">{money(total)}</strong>
            <p className="wall-spec">{option.specification || 'Specification being prepared.'}</p>
            {onSelect && !locked ? <button type="button" className={selected === option.id ? 'btn btn-solid' : 'btn btn-line'} aria-pressed={selected === option.id} onClick={() => onSelect(option.id)}>{selected === option.id ? 'Selected' : 'Choose this design'}</button> : null}
          </div>
        </article>;
      })}
    </div>
    <div className="wall-measurements"><strong>{design.measurementsConfirmed ? 'Confirmed measurements' : 'Measurements still to confirm'}</strong><p className="wall-spec">{design.measurements || 'The shop will check the dimensions with you before production.'}</p><small>The mockup is a visual guide. The written sizes and finish describe what will be made; screen colours can vary.</small></div>
    {design.changeRequest ? <p className="wall-request" role="status">Change requested: {design.changeRequest}. The shop needs to revise this proposal before it can be accepted.</p> : null}
  </section>;
}
