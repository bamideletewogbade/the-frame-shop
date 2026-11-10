import { instagramPieces } from '@/data/instagram-pieces';
import type { Aisle } from '@/data/catalogue';

export function InstagramCatalogue({ aisle = '', query = '' }: { aisle?: Aisle | ''; query?: string }) {
  const pieces = instagramPieces.filter((piece) => (!aisle || piece.aisle === aisle) &&
    query.toLowerCase().split(/\s+/).every((word) => `${piece.name} ${piece.detail} ${piece.aisle}`.toLowerCase().includes(word)));
  if (!pieces.length) return null;
  return (
    <section className="instagram-catalogue" aria-labelledby="instagram-catalogue-title">
      <p className="eyebrow">Seen on our Instagram</p>
      <h2 id="instagram-catalogue-title">Found something you love?</h2>
      <p>Ask us about sizes, today’s price and availability.</p>
      <div className="grid">
        {pieces.map((piece) => (
          <article className="card instagram-piece" key={piece.image}>
            <a className="instagram-photo" href={piece.source} target="_blank" rel="noreferrer" aria-label={`See ${piece.name} on Instagram`}>
              <img src={`/artwork/${piece.image}`} alt={piece.name} loading="lazy" width="720" height="960" />
            </a>
            <h3>{piece.name}</h3>
            <p className="card-meta">{piece.detail}</p>
            <a className="btn btn-line" href={`https://wa.me/2348168572880?text=${encodeURIComponent(`Hello! I am interested in ${piece.name}: ${piece.source} Please confirm the available sizes, price and availability.`)}`} target="_blank" rel="noreferrer">Ask about this piece</a>
          </article>
        ))}
      </div>
    </section>
  );
}
