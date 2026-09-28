import { ArrowRight } from '@/lib/icons';
import { Artwork } from '@/components/artwork';

const WHATSAPP = '2348168572880';

export const metadata = {
  title: 'Projects | The Frame Shop',
  description: 'Hotels, short-lets, restaurants and interior designers. Quoted per room, one specification across a floor, installed to your handover date.',
};

/**
 * The kinds of space she works in, not a list of past jobs.
 *
 * These were four named projects ("Hotel, Victoria Island, 48 rooms") that
 * were invented, and they drew empty placeholders because no photographs of
 * them exist. Putting pictures under invented jobs would have made them read
 * as real case studies, so the cards now describe the offer and every image
 * says what it is:
 *
 * - `Installed` and `Showroom` are her own photographs, from Instagram.
 * - `Illustration` is her real artwork drawn into one of the generated sample
 *   rooms by /api/preview, at its catalogue size, saved once as a static file.
 *   Regenerate with /api/preview?room=hotel-room&piece=tree-of-life-landscape.
 *
 * When she sends real project photographs, swap them in and put the named
 * projects back.
 */
const work = [
  {
    title: 'Hotels',
    detail: 'One specification repeated in every room, quoted per room, installed floor by floor.',
    image: 'projects/hotel-room.jpg', tag: 'Illustration',
  },
  {
    title: 'Short-lets',
    detail: 'Sized from a photograph of the wall and hung before the first guest arrives.',
    image: 'tree-diptych.jpg', tag: 'Installed',
  },
  {
    title: 'Homes',
    detail: 'A statement piece for the living room, the stairwell or the wall above the bed.',
    image: 'projects/living-room.jpg', tag: 'Illustration',
  },
  {
    title: 'Interior designers',
    detail: 'Specify from the showroom in Palmgrove, at full size, before the client sees it.',
    // Not ashford.jpg directly. That photograph is portrait with the person at
    // its far left edge, so the 4:3 card plus the parallax zoom cut her out of
    // her own picture, and she is the scale reference the shot exists for. This
    // is the same photograph whole, on a darkened blur of itself.
    image: 'projects/showroom.jpg', tag: 'Showroom',
  },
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
                <Artwork src={item.image} alt={item.title} tag={item.tag} />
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
