'use client';

import { useEffect, useRef, useState } from 'react';
import { artworkUrl } from '@/data/catalogue';

/**
 * One image slot for the whole site.
 *
 * Drop a file into /public/artwork and it appears. Leave the slot empty, or
 * name a file that is not there, and it draws a framed placeholder instead of a
 * broken image icon. Both cases matter: the catalogue is filled in ahead of the
 * photographs, and the photographs arrive one at a time.
 *
 * It is a client component only so that a missing file can be caught. That is
 * worth the cost, because the alternative is a broken icon sitting where a
 * product photograph should be, on a page being shown to the client.
 */
export function Artwork({ src, alt, tag, ratio, shape = 'rect', fit = 'cover', priority = false }: {
  src?: string;
  alt: string;
  tag?: string;
  /** CSS aspect-ratio, for slots that should not be the default portrait. */
  ratio?: string;
  /**
   * How the image meets its slot.
   *
   * `cover` crops to a fixed shape, which is right in a grid: a row of cards
   * with the same edges reads as a catalogue, and a row of different shapes
   * reads as a mistake. The customer can click through for the whole thing.
   *
   * `whole` shows all of it and lets the image set its own height. That is the
   * product page, where cropping is not a tidiness question but a lie about
   * what is being sold. The photographs here range from 0.48 to 1.41 in aspect
   * ratio, so a single fixed slot was taking roughly forty percent off the top
   * and bottom of the tall ones.
   */
  fit?: 'cover' | 'whole';
  /**
   * Loads immediately instead of lazily.
   *
   * Set on the one image a page exists for. The product hero was lazy, which
   * means the browser waited to find out whether it was needed before fetching
   * the single thing the customer came to look at.
   */
  priority?: boolean;
  /**
   * The piece's real outline, from `dims.shape` in the catalogue.
   *
   * It applies to the photograph as well as to the placeholder, on purpose. A
   * round piece that is square everywhere except the wall preview is telling
   * the customer two different things about what they are buying, and the
   * catalogue card is where most of them will look first.
   */
  shape?: 'rect' | 'round' | 'arch';
}) {
  const imgRef = useRef<HTMLImageElement>(null);
  const [failed, setFailed] = useState(false);

  /**
   * `onError` alone is not enough here, and this is the bug it hid.
   *
   * The markup is server rendered, so the browser starts fetching the image the
   * moment the HTML arrives. A missing file 404s well before React hydrates and
   * attaches the handler, the error event fires into nothing, and the page is
   * left showing a browser broken image icon with the alt text sitting where a
   * product photograph should be.
   *
   * So the element is also asked directly, once, on mount. A finished image
   * with no intrinsic width is one that failed.
   */
  useEffect(() => {
    setFailed(false);
    const image = imgRef.current;
    if (image?.complete && image.naturalWidth === 0) setFailed(true);
  }, [src]);

  const show = Boolean(src) && !failed;
  const whole = fit === 'whole' && shape !== 'round';

  /**
   * An uncropped slot takes its height from the image, so it must NOT carry an
   * aspect ratio, or the image is boxed again and we are back where we started.
   * The placeholder is the exception: with no image there is nothing to give the
   * box a height, so it falls back to `ratio`, which the product page passes as
   * the piece's real dimensions. An empty slot is then the shape of the thing
   * that belongs in it.
   */
  const boxed = !whole || !show;

  return (
    <div
      className={whole ? 'art art-whole' : 'art'}
      data-shape={shape}
      style={boxed && ratio ? { aspectRatio: ratio } : undefined}
    >
      {show ? (
        <img
          ref={imgRef}
          src={artworkUrl(src!)}
          alt={alt}
          loading={priority ? 'eager' : 'lazy'}
          fetchPriority={priority ? 'high' : undefined}
          decoding={priority ? 'sync' : 'async'}
          onError={() => setFailed(true)}
        />
      ) : (
        <span className="art-placeholder" role="img" aria-label={alt}>
          <i />
        </span>
      )}
      {tag ? <span className="art-tag">{tag}</span> : null}
    </div>
  );
}
