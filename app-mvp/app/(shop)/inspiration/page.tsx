import { pageMeta } from '@/lib/seo';

export const metadata = pageMeta({
  title: 'The frame journal | The Frame Shop',
  description: 'How to choose wall art for each room, what a good frame is made of, and real customer walls. A short guide before you buy.',
  path: '/inspiration',
  image: '/artwork/wall-art-guide.jpg',
});
export default function InspirationPage() {
  return <main className="shell frame-journal home-section">
    <span className="campaign-kicker">The frame journal</span><h1>A home that feels like you.</h1><p>Good art starts with a feeling. A little guidance helps you find its place.</p>
    <section className="journal-story" id="styling"><img src="/artwork/wall-art-guide.jpg" alt="The Frame Shop guide to wall art for bedrooms, hallways and living rooms" loading="lazy" /><div><h2>The right art. The right place.</h2><p>Start with the room: the mood you want, the space on the wall, and the furniture around it. Measure before you choose a frame.</p><p>For bedrooms, consider a calm palette. In narrow hallways, give each piece room to breathe. Above a sofa, think about the size of the whole arrangement.</p><a className="campaign-cta" href="/try">Try art on your wall ↗</a></div></section>
    <section className="journal-story" id="materials"><img src="/artwork/frame-materials.jpg" alt="Fibre frame, acrylic glazing, acid-free semi-gloss print, Brazilian backing board and pre-installed sawtooth hanger" loading="lazy" /><div><h2>Beautiful, inside and out.</h2><p>Our material guide shows how the frame, glazing, print and backing work together. The finish matters as much as the picture.</p><p>Looking for a particular material or finish? Check the details for your chosen piece or ask us before ordering.</p><a className="campaign-cta" href="/custom">Explore custom framing ↗</a></div></section>
    <section className="journal-story" id="at-home"><img src="/artwork/customer-room.jpg" alt="A colourful artwork of seated figures installed above a sofa" loading="lazy" /><div><h2>One piece. A different room.</h2><p>A look from our customer-review collection: warm walls, a black frame, and colour that brings the seating area to life.</p><a className="campaign-cta" href="/shop">Find your piece ↗</a></div></section>
    <section className="journal-story"><video src="/video/frame-buying-guide.mp4" poster="/artwork/frame-buying-poster.jpg" controls playsInline preload="none" aria-label="The Frame Shop frame-buying guide" /><div><h2>Before you choose your frame</h2><p>Watch the shop’s guide to size, artwork, finish, placement and quality.</p><p>Check your wall measurements, consider how the artwork fits your room, and ask about frame construction and glazing before you buy.</p></div></section>
  </main>;
}
