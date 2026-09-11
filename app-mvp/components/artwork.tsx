'use client';

import { useEffect, useRef, useState } from 'react';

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
export function Artwork({ src, alt, tag, ratio, shape = 'rect' }: {
  src?: string;
  alt: string;
  tag?: string;
  /** CSS aspect-ratio, for slots that should not be the default portrait. */
  ratio?: string;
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

  return (
    <div className="art" data-shape={shape} style={ratio ? { aspectRatio: ratio } : undefined}>
      {show ? (
        <img ref={imgRef} src={`/artwork/${src}`} alt={alt} loading="lazy" onError={() => setFailed(true)} />
      ) : (
        <span className="art-placeholder" role="img" aria-label={alt}>
          <i />
        </span>
      )}
      {tag ? <span className="art-tag">{tag}</span> : null}
    </div>
  );
}
