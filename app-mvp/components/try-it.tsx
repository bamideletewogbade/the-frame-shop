'use client';

import { useEffect, useRef, useState } from 'react';
import { Camera, Download, Loader, Ruler, ShoppingBag, Sparkles } from '@/lib/icons';
import { StageView, type Piece } from '@/components/stage-view';
import { useCart } from '@/components/cart';
import { rooms } from '@/data/rooms';
import type { Placement } from '@/lib/stage';
import { wallInches } from '@/lib/stage';

const WHATSAPP = '2348168572880';
const MAX_EDGE = 1400;

/** Same reasoning as the concierge: a phone photo is megabytes of detail that
 *  does not help measure a wall, and the upload happens on a Lagos connection.
 *
 *  Returns the shape as well as the picture. The measuring endpoint has to turn
 *  a point the model gave in image fractions into the image widths everything
 *  else on the stage uses, and it cannot decode the photograph to find out how
 *  tall it is. Here it is already known. */
function shrink(file: File): Promise<{ url: string; aspect: number }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('read failed'));
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error('decode failed'));
      image.onload = () => {
        const scale = Math.min(1, MAX_EDGE / Math.max(image.width, image.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(image.width * scale);
        canvas.height = Math.round(image.height * scale);
        const context = canvas.getContext('2d');
        if (!context) { reject(new Error('no canvas')); return; }
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve({ url: canvas.toDataURL('image/jpeg', 0.84), aspect: canvas.height / canvas.width });
      };
      image.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

type Scene = { photo: string; placement: Placement; label: string; own: boolean };

export function TryIt({ pieces, initialSlug, wallImageId }: { pieces: Piece[]; initialSlug?: string; wallImageId?: string }) {
  const first = rooms[0];
  const [scene, setScene] = useState<Scene>({
    photo: first.photo, placement: first.placement, label: first.name, own: false,
  });
  const [slug, setSlug] = useState(initialSlug || pieces[0]?.slug);
  const [measuring, setMeasuring] = useState(false);
  const [rendering, setRendering] = useState(false);
  /** The photographed version, when one has been asked for. Cleared whenever
   *  anything it was made from changes, so it can never go stale on screen. */
  const [shot, setShot] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [live, setLive] = useState<{ width: number; height: number; custom: boolean; fits: boolean } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const { add } = useCart();

  const piece = pieces.find((item) => item.slug === slug) ?? pieces[0];
  const wall = wallInches(scene.placement);

  // A render is only true of the exact arrangement it was made from, so
  // changing the room, the piece or the size throws it away rather than leaving
  // a stale photograph sitting over a different mockup.
  useEffect(() => { setShot(null); }, [scene.photo, piece.slug, live?.width, live?.height]);

  useEffect(() => {
    if (!wallImageId) return;
    const abort = new AbortController();
    fetch(`/api/admin/wall-images?id=${encodeURIComponent(wallImageId)}`, { signal: abort.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Sign in to the admin to open this private room photo.');
        const blob = await response.blob();
        if (!abort.signal.aborted) await useMyRoom(new File([blob], 'client-wall.jpg', { type: blob.type }));
      }).catch((failure) => { if (!abort.signal.aborted) setError(failure.message); });
    return () => abort.abort();
  }, [wallImageId]);

  async function useMyRoom(file: File) {
    setMeasuring(true); setError('');
    try {
      const photo = await shrink(file);
      const response = await fetch('/api/stage', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ image: photo.url, aspect: photo.aspect }),
      });
      const data = await response.json() as { placement?: Placement; error?: string };
      if (!response.ok || !data.placement) { setError(data.error || 'That photograph did not work.'); return; }
      setScene({ photo: photo.url, placement: data.placement, label: 'Your room', own: true });
    } catch {
      setError('Could not measure that photograph. Try a wider shot showing the floor.');
    } finally { setMeasuring(false); }
  }

  /**
   * Flattens the stage to one image.
   *
   * The frames are DOM, so they are redrawn here as rectangles at the same
   * fractions of the picture. Deliberately plain: what has to survive the
   * flattening is the measurement, not the CSS shadow.
   *
   * Used for both the download and the photographic render, which is the point.
   * The render is only safe because the thing it receives is already correct.
   */
  function composite(): string | null {
    const stage = document.querySelector('.stage') as HTMLElement | null;
    const photo = stage?.querySelector('img') as HTMLImageElement | null;
    if (!photo || !stage || !photo.naturalWidth) return null;

    /**
     * Stand the room upright first.
     *
     * This reads positions out of the DOM with getBoundingClientRect, and that
     * returns an axis aligned box: under the lean it is the box AROUND a
     * rotated frame, which is wider than the frame and in the wrong place. The
     * saved picture would have come out subtly bigger than the measurement it
     * is supposed to prove, which is the one error this whole tool exists to
     * avoid.
     *
     * Clearing the transform and reading in the same synchronous block means no
     * paint happens in between, so nothing flickers. The lean comes back on the
     * next pointer move either way.
     */
    const scene = stage.querySelector('.stage-scene') as HTMLElement | null;
    const leaning = scene?.style.transform ?? '';
    if (scene) scene.style.transform = 'none';
    const stageBox = stage.getBoundingClientRect();

    const canvas = document.createElement('canvas');
    canvas.width = photo.naturalWidth;
    canvas.height = photo.naturalHeight;
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.drawImage(photo, 0, 0, canvas.width, canvas.height);

    const block = stage?.querySelector('.stage-piece');
    const scale = canvas.width / stageBox.width;
    for (const node of Array.from(block?.querySelectorAll('.stage-frame') ?? [])) {
      const box = (node as HTMLElement).getBoundingClientRect();
      const x = (box.left - stageBox.left) * scale;
      const y = (box.top - stageBox.top) * scale;
      const w = box.width * scale;
      const h = box.height * scale;
      context.fillStyle = 'rgba(18,16,13,.30)';
      context.fillRect(x + w * 0.03, y + h * 0.035, w, h);
      context.fillStyle = getComputedStyle(node as HTMLElement).borderColor || '#1C1814';
      context.fillRect(x, y, w, h);
      context.fillStyle = '#F4F0E8';
      const inset = Math.max(2, w * 0.05);
      context.fillRect(x + inset, y + inset, w - inset * 2, h - inset * 2);
    }

    if (scene) scene.style.transform = leaning;
    return canvas.toDataURL('image/jpeg', 0.9);
  }

  function download() {
    const url = shot ?? composite();
    if (!url) return;
    const link = document.createElement('a');
    link.download = `the-frame-shop-${piece.slug}.jpg`;
    link.href = url;
    link.click();
  }

  /**
   * Hands the finished, correctly measured mockup to an image model and asks
   * only for light and shadow. It is never asked where the frame goes or how
   * big it is, because that is the question it gets wrong: given the whole job
   * it put the frame 21% under size while looking entirely believable.
   *
   * Costs about two hundred times a chat reply, so it is a button somebody
   * presses, never something that fires while they drag.
   */
  async function photograph() {
    const mockup = composite();
    if (!mockup) return;
    setRendering(true); setError('');
    try {
      const response = await fetch('/api/render', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ image: mockup }),
      });
      const data = await response.json() as { image?: string; error?: string };
      if (!response.ok || !data.image) { setError(data.error || 'That did not work.'); return; }
      setShot(data.image);
    } catch {
      setError('The photographic preview did not come back.');
    } finally { setRendering(false); }
  }

  const bespoke = live?.custom === true;
  const quoteText = `Hello! I used the wall tool on your website. I would like the ${piece.name} at ${live?.width} x ${live?.height} inches. Is that possible and what would it cost?`;

  return (
    <div className="try">
      <div className="try-stage">
        {/* The measured stage stays mounted underneath. The photographed
            version is a layer on top, so dismissing it is instant and the
            accurate one is never actually replaced. */}
        <StageView photo={scene.photo} placement={scene.placement} piece={piece} busy={measuring} onMeasure={setLive} />

        {shot ? (
          <div className="try-shot">
            <img src={shot} alt={`${piece.name} photographed on your wall`} />
            <div className="try-shot-bar">
              <span>Photographed. Light and shadow are the model&rsquo;s work, the size is the measured one.</span>
              <button type="button" onClick={() => setShot(null)}>Back to the measured view</button>
            </div>
          </div>
        ) : null}

        <p className="try-measure">
          <Ruler size={14} />
          <span>
            {scene.placement.uncertain
              ? 'Scale is a rough guess, there was nothing of known size in the shot.'
              : <>Scale from the <strong>{scene.placement.reference}</strong>. This wall is about <strong>{wall.width} in</strong> across.</>}
          </span>
        </p>

        {live && !live.fits ? (
          <p className="try-toobig">
            At <strong>{live.width} x {live.height} in</strong> this is bigger than the clear wall here.
            It will still hang, but it will read as crowded. Try a smaller piece, or a set.
          </p>
        ) : null}
      </div>

      <div className="try-panel">
        <section>
          <h3>The room</h3>
          <div className="try-rooms">
            {rooms.map((room) => (
              <button
                type="button"
                key={room.id}
                className={!scene.own && scene.photo === room.photo ? 'on' : ''}
                onClick={() => setScene({ photo: room.photo, placement: room.placement, label: room.name, own: false })}
              >
                <img src={room.photo} alt="" loading="lazy" />
                <span>{room.name}</span>
              </button>
            ))}
          </div>

          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            capture="environment"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) useMyRoom(file);
            }}
          />
          <button type="button" className="try-own" onClick={() => fileRef.current?.click()} disabled={measuring}>
            {measuring ? <><Loader size={15} className="spin" /> Measuring your wall...</> : <><Camera size={15} /> Use a photo of my own wall</>}
          </button>
          {error ? <p className="try-err">{error}</p> : null}
          <p className="try-note">
            These are example rooms. A photograph of your own wall gives a truer answer.
          </p>
        </section>

        <section>
          <h3>The piece</h3>
          <div className="try-pieces">
            {pieces.map((item) => (
              <button
                type="button"
                key={item.slug}
                className={item.slug === piece.slug ? 'on' : ''}
                onClick={() => setSlug(item.slug)}
              >
                <strong>{item.name}</strong>
                <small>{item.sizeLabel}</small>
                <span>{item.price}</span>
              </button>
            ))}
          </div>
        </section>

        <section className="try-actions">
          {bespoke ? (
            <>
              <p className="try-bespoke">
                You have resized this to <strong>{live?.width} x {live?.height} in</strong>, which is not a
                stock size. She makes pieces to order, so this becomes a quote rather than a basket.
              </p>
              <a
                className="btn btn-solid"
                href={`https://wa.me/${WHATSAPP}?text=${encodeURIComponent(quoteText)}`}
                target="_blank"
                rel="noreferrer"
              >
                Ask for this size
              </a>
            </>
          ) : (
            <button type="button" className="btn btn-solid" onClick={() => add(piece.slug)}>
              <ShoppingBag size={16} /> Add the {piece.name} to the cart
            </button>
          )}
          <button type="button" className="btn btn-line" onClick={photograph} disabled={rendering}>
            {rendering
              ? <><Loader size={16} className="spin" /> Photographing...</>
              : <><Sparkles size={16} /> Photograph it on this wall</>}
          </button>
          <button type="button" className="btn btn-line" onClick={download}>
            <Download size={16} /> Save this picture
          </button>
        </section>
      </div>
    </div>
  );
}
