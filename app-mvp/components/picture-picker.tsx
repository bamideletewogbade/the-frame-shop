'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronRight, X } from '@/lib/icons';
import { galleryPreviewUrl, sharpLimit, type GalleryImage } from '@/data/gallery';

/**
 * Choosing the picture to print. On the page it is one row: either an
 * invitation to choose, or the chosen picture with a Change button. The
 * pictures themselves open in a sheet, which rises from the bottom on a
 * phone (where most customers are) and sits in the middle on a wide screen,
 * so browsing gets the whole screen and the order form stays short.
 */
export function PicturePicker({ gallery, pickedId, onPick }: {
  gallery: GalleryImage[];
  pickedId: string;
  onPick: (image: GalleryImage) => void;
}) {
  const sheet = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [group, setGroup] = useState('all');
  const groups = useMemo(() => [...new Set(gallery.map((image) => image.category).filter(Boolean))], [gallery]);
  const picked = gallery.find((image) => image.id === pickedId);
  const limit = picked ? sharpLimit(picked) : null;
  const shown = gallery.filter((image) => group === 'all' || image.category === group);

  // The page behind must not scroll while the sheet is up.
  useEffect(() => {
    if (!open) return;
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = before; };
  }, [open]);

  function show() {
    if (!sheet.current?.open) sheet.current?.showModal();
    setOpen(true);
  }
  function hide() {
    sheet.current?.close();
  }

  return (
    <>
      {picked ? (
        <div className="pp-picked">
          <button type="button" className="pp-picked-art" onClick={show} aria-label={`Change picture. Chosen: ${picked.title}`}>
            <img src={galleryPreviewUrl(picked.id)} alt="" />
          </button>
          <div className="pp-picked-text" aria-live="polite">
            <small>Your picture</small>
            <b>{picked.title}</b>
            {limit ? <span>Prints sharp up to {limit.width} × {limit.height}"</span> : null}
          </div>
          <button type="button" className="pp-change" onClick={show}>Change</button>
        </div>
      ) : (
        <button type="button" className="pp-open" onClick={show}>
          <span className="pp-stack" aria-hidden="true">
            {gallery.slice(0, 3).map((image) => <img key={image.id} src={galleryPreviewUrl(image.id)} alt="" />)}
          </span>
          <span className="pp-open-text">
            <b>Choose a picture</b>
            <small>{gallery.length} to choose from{groups.length > 1 ? ` · ${groups.slice(0, 3).join(', ')}` : ''}</small>
          </span>
          <ChevronRight size={20} aria-hidden="true" />
        </button>
      )}

      <dialog ref={sheet} className="pp-sheet" aria-label="Choose a picture"
        onClose={() => setOpen(false)}
        onClick={(event) => { if (event.target === event.currentTarget) hide(); }}>
        <div className="pp-sheet-body">
          <header className="pp-sheet-head">
            <div>
              <h3>Choose a picture</h3>
              <small>{shown.length} {shown.length === 1 ? 'picture' : 'pictures'}</small>
            </div>
            <button type="button" className="pp-close" onClick={hide} aria-label="Close"><X size={20} /></button>
          </header>

          {groups.length > 1 ? (
            <div className="pp-groups" role="group" aria-label="Kind of picture">
              {['all', ...groups].map((name) => (
                <button type="button" key={name} aria-pressed={group === name} onClick={() => setGroup(name)}>
                  {name === 'all' ? 'All' : name}
                </button>
              ))}
            </div>
          ) : null}

          <ul className="pp-grid">
            {shown.map((image) => (
              <li key={image.id}>
                <button type="button" aria-pressed={pickedId === image.id} onClick={() => { onPick(image); hide(); }}>
                  <span className="pp-tile">
                    <img src={galleryPreviewUrl(image.id)} alt="" loading="lazy" />
                    {pickedId === image.id ? <span className="pp-tick" aria-hidden="true"><Check size={14} /></span> : null}
                  </span>
                  <b>{image.title}</b>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </dialog>
    </>
  );
}
