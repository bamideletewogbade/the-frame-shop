import { ArrowRight } from '@/lib/icons';
import { Artwork } from '@/components/artwork';

const WHATSAPP = '2348168572880';

export const metadata = {
  title: 'Projects | The Frame Shop',
  description: 'Hotels, short-lets, restaurants and interior designers. Quoted per room, one specification across a floor, installed to your handover date.',
};

const work = [
  { title: 'Hotel, Victoria Island', detail: 'Repeated three frame set across 48 rooms, installed over two weekends.' },
  { title: 'Short-let, Lekki Phase 1', detail: 'Six piece gallery wall in the living area, sized from a photograph.' },
  { title: 'Private residence, Ikoyi', detail: 'Commissioned statement piece for a double height stairwell.' },
  { title: 'Restaurant, Yaba', detail: 'Fourteen mixed frames, finished to match the joinery.' },
];

export default function Projects() {
  return (
    <main>
      <section className="projects-room">
        <div className="shell">
          <p className="eyebrow">Projects</p>
          {/* An h1, not an h2. This page had no h1 at all, which leaves a
              screen reader with no statement of what the page is and gives a
              search engine nothing to rank the page on. The size is set by the
              .projects-room rule, so nothing moves. */}
          <h1>You are furnishing more than one wall.</h1>
          <p>
            Hotels, short-lets, restaurants and interior designers. We quote per room, hold one
            specification across a floor, install ourselves, and work to your handover date.
          </p>
          <div className="hero-actions">
            <a
              className="btn btn-solid"
              href={`https://wa.me/${WHATSAPP}?text=${encodeURIComponent('Hello! I have a project I would like framed. It is a ')}`}
              target="_blank"
              rel="noreferrer"
            >
              Start a project <ArrowRight size={16} />
            </a>
          </div>

          <div className="project-grid">
            {work.map((item) => (
              <article key={item.title}>
                <Artwork alt={item.title} />
                <h3>{item.title}</h3>
                <p>{item.detail}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="shell section">
        <div className="section-head">
          <div>
            <p className="eyebrow">How a project runs</p>
            <h2>Four steps, no surprises.</h2>
          </div>
        </div>
        <div className="grid">
          {[
            ['01', 'Send the space', 'Photographs, a floor plan, or just the room count. Enough to understand the scale.'],
            ['02', 'We specify and quote', 'One specification per room type, priced per room so the total is obvious.'],
            ['03', 'Made and checked', 'Produced to the agreed finish. You approve a sample before the rest is made.'],
            ['04', 'Installed', 'We hang it, straight and level, on a date that suits your handover.'],
          ].map(([number, title, detail]) => (
            <article className="card" key={number}>
              <p className="eyebrow">{number}</p>
              <h3 style={{ marginTop: 8 }}>{title}</h3>
              <p className="card-meta" style={{ marginTop: 8 }}>{detail}</p>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
