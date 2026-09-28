'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Ruler } from '@/lib/icons';
import { artworkUrl } from '@/data/catalogue';

/**
 * The hero is the sizing tool, working.
 *
 * WHY THIS IS THE HERO.
 *
 * This shop has one thing no competitor in Lagos offers: it will tell you what
 * size actually fits your wall before you buy. So the opening is that, live.
 * Pick a room, pick a piece, drag the corner, and the number is a true
 * measurement taken against something real in the photograph.
 *
 * Nothing is mocked. `widthPerInch` on each room was measured once, offline,
 * against the sofa or the bed in that photograph, and it is the same scale the
 * /try page uses. The piece sizes come from the catalogue.
 *
 * THE 3D IS REAL 3D. The scene has a perspective, the frame is pushed forward
 * on the Z axis, and the whole thing rotates a few degrees with the pointer.
 * Because the frame genuinely sits in front of the wall it parallaxes against
 * it rather than sliding around on top, which is the difference between depth
 * and a sticker. The tilt freezes while you are dragging: sizing is a precise
 * gesture and the room should hold still for it.
 */

/**
 * Everything here is in fractions of the PHOTOGRAPH's width, straight out of
 * data/rooms.ts, and the component converts into what is on screen.
 *
 * That conversion is the reason this used to carry a second, hand-tuned table
 * of hang points that disagreed with the real one. The hero shows the
 * photograph cropped, `object-fit: cover` inside a box whose shape changes at
 * every breakpoint, so a point measured on the photograph is simply not at that
 * fraction of the box. Rather than keep a set of numbers tuned by eye against
 * one breakpoint, `cover` is undone below, which works at all of them and
 * leaves data/rooms.ts as the only place a hang point is written down.
 */
export type SizerRoom = {
  id: string;
  name: string;
  photo: string;
  /** Fractions of the image width, per inch. Measured, not guessed. */
  widthPerInch: number;
  /** Where to hang by default, as fractions of the image width. Both of them. */
  centreX: number;
  centreY: number;
  /** How far the wall is turned from the lens, in degrees. See lib/stage.ts. */
  tilt: number;
  reference: string;
};

export type SizerPiece = {
  slug: string;
  name: string;
  image: string;
  widthInches: number;
  heightInches: number;
};

/** How far the scene leans. Small: a room that swings is a broken room. */
const TILT_DEG = 3.4;
/** How far in front of the wall the frame sits, in pixels of Z. */
const FRAME_Z = 34;

export function HeroSizer({ rooms, pieces }: { rooms: SizerRoom[]; pieces: SizerPiece[] }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<HTMLDivElement>(null);
  const [roomIndex, setRoomIndex] = useState(0);
  const [pieceIndex, setPieceIndex] = useState(0);
  const [scale, setScale] = useState(1);
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [box, setBox] = useState({ w: 0, h: 0 });
  /** The photograph's own shape, read off the element once it has decoded.
   *  Every room photo is 16:9 today, which is the starting value, but reading
   *  it means a photograph swapped for a differently shaped one still lands in
   *  the right place instead of quietly drifting. */
  const [photoAspect, setPhotoAspect] = useState(768 / 1376);

  const room = rooms[roomIndex] ?? rooms[0];
  const piece = pieces[pieceIndex] ?? pieces[0];

  const grip = useRef<{ pointer: number; fromX: number; fromScale: number } | null>(null);
  const move = useRef<{ pointer: number; fromX: number; fromY: number; atX: number; atY: number } | null>(null);
  const frame = useRef(0);

  useEffect(() => {
    const element = boxRef.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) =>
      setBox({ w: entry.contentRect.width, h: entry.contentRect.height }));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // Hangs itself at the room's measured hang point whenever the room or piece
  // changes. `at` is kept in the photograph's coordinates, not the box's, so a
  // resize or a breakpoint change moves the piece with the wall behind it
  // rather than sliding it across the room.
  useEffect(() => {
    setScale(1);
    setAt({ x: room.centreX, y: room.centreY });
  }, [room.id, piece.slug]);

  /**
   * Pointer parallax, on a frame callback so a fast mouse cannot outrun the
   * compositor.
   *
   * The transform is written here rather than composed in CSS from custom
   * properties. `rotateY(calc(var(--mx) * 3.4deg))` looked cleaner and did not
   * work: the declaration never reached the computed style and the scene stayed
   * at an identity matrix however the pointer moved. Building the string in
   * JavaScript is one line longer and is a thing that actually happens.
   */
  const onPointer = useCallback((event: React.PointerEvent) => {
    if (busy || event.pointerType === 'touch') return;
    const element = boxRef.current;
    const scene = sceneRef.current;
    if (!element || !scene) return;
    const rect = element.getBoundingClientRect();
    const mx = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
    const my = ((event.clientY - rect.top) / rect.height - 0.5) * 2;

    // Cancel and reschedule rather than "skip if one is pending". The pending
    // check latched: the id is only cleared inside the callback, so a single
    // frame that never runs, because the tab went to the background or the page
    // was mid-scroll, left the guard permanently true and the tilt dead for the
    // rest of the session. Cancelling first cannot deadlock.
    if (frame.current) cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      scene.style.transform =
        `rotateY(${(mx * TILT_DEG).toFixed(2)}deg) rotateX(${(my * -TILT_DEG * 0.7).toFixed(2)}deg)`;
      frame.current = 0;
    });
  }, [busy]);

  const rest = useCallback(() => {
    if (sceneRef.current) sceneRef.current.style.transform = '';
  }, []);

  const widthInches = piece.widthInches * scale;
  const heightInches = piece.heightInches * scale;
  const aspect = box.w ? box.h / box.w : 0.66;

  /**
   * Undoing `object-fit: cover`.
   *
   * The photograph is scaled until it covers the box and the overflow is
   * cropped away, so one photograph width is `cover` box widths on screen and
   * the middle of the box is the middle of the photograph. Everything measured
   * on the photograph passes through those two facts to become something that
   * can be written into a style.
   */
  const cover = Math.max(1, aspect / photoAspect);
  const perInch = room.widthPerInch * cover;
  const w = widthInches * perInch;
  const h = heightInches * perInch;

  /** Photograph coordinates to box coordinates. Both in widths of their own. */
  const toBox = (point: { x: number; y: number }) => ({
    x: (point.x - 0.5) * cover + 0.5,
    y: (point.y - photoAspect / 2) * cover + aspect / 2,
  });

  /**
   * Keeps the piece on the part of the photograph that is actually visible,
   * which under a crop is narrower than the photograph. Bounds are worked out
   * in the photograph's coordinates because that is what `at` holds.
   */
  const clamp = (point: { x: number; y: number }) => {
    const halfW = w / cover / 2 + 0.02;
    const halfH = h / cover / 2 + 0.02;
    const seenX = 0.5 / cover;
    const seenY = aspect / cover / 2;
    const limit = (value: number, centre: number, seen: number, half: number) =>
      Math.min(Math.max(value, centre - seen + half), Math.max(centre - seen + half, centre + seen - half));
    return {
      x: limit(point.x, 0.5, seenX, halfW),
      y: limit(point.y, photoAspect / 2, seenY, halfH),
    };
  };

  const onGripDown = useCallback((event: React.PointerEvent) => {
    event.stopPropagation();
    (event.target as Element).setPointerCapture?.(event.pointerId);
    grip.current = { pointer: event.pointerId, fromX: event.clientX, fromScale: scale };
    setTouched(true); setBusy(true); rest();
  }, [scale, rest]);

  const onGripMove = useCallback((event: React.PointerEvent) => {
    const state = grip.current;
    if (!state || state.pointer !== event.pointerId || !box.w) return;
    const base = piece.widthInches * perInch * box.w;
    if (base < 1) return;
    // Doubled, because the corner is dragged outward and the piece grows both ways.
    const next = state.fromScale + ((event.clientX - state.fromX) * 2) / base;
    setScale(Math.min(2.1, Math.max(0.5, next)));
  }, [box.w, piece.widthInches, perInch]);

  const onFrameDown = useCallback((event: React.PointerEvent) => {
    if (!at) return;
    (event.currentTarget as Element).setPointerCapture?.(event.pointerId);
    move.current = { pointer: event.pointerId, fromX: event.clientX, fromY: event.clientY, atX: at.x, atY: at.y };
    setTouched(true); setBusy(true); rest();
  }, [at, rest]);

  const onFrameMove = useCallback((event: React.PointerEvent) => {
    const state = move.current;
    if (!state || state.pointer !== event.pointerId || !box.w) return;
    // Divided by `cover` as well as by the box width: a pixel of pointer travel
    // crosses less of the photograph than of the box when the photograph has
    // been scaled up to fill it, and without this the piece outruns the cursor.
    setAt(clamp({
      x: state.atX + (event.clientX - state.fromX) / box.w / cover,
      y: state.atY + (event.clientY - state.fromY) / box.w / cover,
    }));
  }, [box.w, w, h, aspect, cover, photoAspect]);

  const release = useCallback(() => {
    grip.current = null; move.current = null; setBusy(false);
  }, []);

  const spot = toBox(clamp(at ?? { x: room.centreX, y: room.centreY }));
  const toY = (value: number) => `${(value * box.w) / (box.h || 1) * 100}%`;

  return (
    <div
      className={busy ? 'sizer sizer-busy' : 'sizer'}
      ref={boxRef}
      onPointerMove={onPointer}
      onPointerLeave={rest}
    >
      <div className="sizer-scene" ref={sceneRef}>
        <img
          className="sizer-room"
          src={room.photo}
          alt={`A ${room.name.toLowerCase()} with a bare wall`}
          draggable={false}
          onLoad={(event) => {
            const image = event.currentTarget;
            if (image.naturalWidth) setPhotoAspect(image.naturalHeight / image.naturalWidth);
          }}
        />

        <div
          className={touched ? 'sizer-frame' : 'sizer-frame sizer-idle'}
          style={{
            left: `${(spot.x - w / 2) * 100}%`,
            top: toY(spot.y - h / 2),
            width: `${w * 100}%`,
            // aspect-ratio rather than padding-bottom: padding resolves against
            // the container width and then adds the borders on top, which drew
            // the piece 2.8% taller than the number claimed.
            aspectRatio: `${piece.widthInches} / ${piece.heightInches}`,
            // Into the plane of the wall, then out from it. Overrides the
            // translateZ in the stylesheet, which cannot know the wall's angle.
            // All three hero rooms are photographed square on so the rotation
            // is currently zero in every one of them, and it is written this
            // way so that swapping in a room that is not stays correct.
            transform: `rotateY(${room.tilt}deg) translateZ(${FRAME_Z}px)`,
          }}
          onPointerDown={onFrameDown}
          onPointerMove={onFrameMove}
          onPointerUp={release}
          onPointerCancel={release}
        >
          <img className="sizer-art" src={artworkUrl(piece.image)} alt="" draggable={false} />
          <button
            type="button"
            className="sizer-grip"
            aria-label={`Resize. Currently ${Math.round(widthInches)} by ${Math.round(heightInches)} inches`}
            onPointerDown={onGripDown}
            onPointerMove={onGripMove}
            onPointerUp={release}
            onPointerCancel={release}
          />
        </div>
      </div>

      {/* Rooms, top left. Thumbnails rather than names, because a picture of a
          bedroom says "bedroom" faster than the word does. */}
      <div className="sizer-rooms" role="group" aria-label="Choose a room">
        {rooms.map((option, index) => (
          <button
            type="button"
            key={option.id}
            className={index === roomIndex ? 'on' : ''}
            onClick={() => setRoomIndex(index)}
            aria-label={option.name}
            aria-pressed={index === roomIndex}
          >
            <img src={option.photo} alt="" />
          </button>
        ))}
      </div>

      {/* Pieces, bottom right, opposite the measurement. */}
      <div className="sizer-pieces" role="group" aria-label="Choose a piece">
        {pieces.map((option, index) => (
          <button
            type="button"
            key={option.slug}
            className={index === pieceIndex ? 'on' : ''}
            onClick={() => setPieceIndex(index)}
            aria-label={option.name}
            aria-pressed={index === pieceIndex}
          >
            <img src={artworkUrl(option.image)} alt="" />
          </button>
        ))}
      </div>

      <a className="sizer-readout" href={`/try?piece=${piece.slug}`}>
        <strong aria-live="polite">{Math.round(widthInches)} &times; {Math.round(heightInches)} in</strong>
        <span>measured against the {room.reference}</span>
        <em>Try it on your own wall &rarr;</em>
      </a>

      <p className={touched ? 'sizer-hint gone' : 'sizer-hint'} aria-hidden="true">
        <Ruler size={13} /> Drag to move, corner to resize
      </p>
    </div>
  );
}
