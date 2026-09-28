'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { blockSize, FOCAL_WIDTHS, type Dims, type Placement } from '@/lib/stage';
import { artworkUrl } from '@/data/catalogue';

/**
 * Hangs a real piece on a real wall, to scale.
 *
 * Nothing here is generated. The room is the customer's own photograph, the
 * measurement comes from /api/stage, and the piece is drawn at the size the
 * catalogue actually sells. That is deliberate: asked to draw this directly,
 * the best image model available produced something entirely convincing whose
 * frame was 21% too small. Convincing and wrong is the worst outcome when the
 * 24 inch and the 36 inch are different products at different prices.
 *
 * So the model says where the wall is, and this draws what is for sale.
 *
 * DOM rather than canvas, because the frame stays crisp at any zoom, the CSS
 * shadow is better than one that would have to be painted by hand, and a
 * screen reader can still read the size out. Canvas appears only on export,
 * where a flat image is what WhatsApp and Instagram need.
 */

export type Piece = {
  slug: string;
  name: string;
  sizeLabel: string;
  /** The authority for anything drawn. See lib/stage.ts on why not sizeLabel. */
  dims?: Dims;
  finish: string;
  image?: string;
  price: string;
};

/** The finish is written for people. The compositor needs a colour. */
function finishColour(finish: string) {
  const lower = finish.toLowerCase();
  if (lower.includes('walnut')) return { frame: '#5A3A22', edge: '#6E4A2E' };
  if (lower.includes('gold')) return { frame: '#B8953F', edge: '#D4B15C' };
  return { frame: '#1C1814', edge: '#2E2820' };
}

/**
 * Keeps the piece inside the photograph.
 *
 * Eye level is 58 inches from the floor, which is the right answer and
 * sometimes lands above the top edge of the picture. That happens because a
 * single reference object only gives the scale at that object's distance: a bed
 * is nearer the camera than the wall behind it, so the wall reads as smaller
 * than the bed's scale implies, and in a tight crop 58 inches can be off frame.
 *
 * Rather than pretend the scale is perfect, the piece is nudged back into view.
 * It is still drawn at the true size, which is the part that matters, and the
 * customer can drag it where they want.
 */
function keepOnScreen(
  at: { x: number; y: number },
  width: number,
  height: number,
  aspect: number,
) {
  const margin = 0.02;
  return {
    x: Math.min(Math.max(at.x, margin), Math.max(margin, 1 - width - margin)),
    y: Math.min(Math.max(at.y, margin), Math.max(margin, aspect - height - margin)),
  };
}

/** Light from the left throws the shadow right, and so on. */
function shadowFor(light: Placement['light'], scale: number) {
  const blur = Math.max(6, 18 * scale);
  const drop = Math.max(3, 10 * scale);
  const offsets: Record<Placement['light'], [number, number]> = {
    left: [drop, drop * 0.7],
    right: [-drop, drop * 0.7],
    front: [0, drop],
    above: [0, drop * 1.2],
  };
  const [x, y] = offsets[light];
  return `${x}px ${y}px ${blur}px rgba(18, 16, 13, .38)`;
}

/** How far the room leans with the pointer. Small: a room that swings is broken. */
const LEAN_DEG = 2.6;

/**
 * How far a framed piece stands off the wall, in inches.
 *
 * A real one is about this, moulding plus the hanging hardware, and using the
 * true figure rather than a pixel count means the stand-off scales with the
 * room like everything else here: it is bigger on a near wall and smaller on a
 * far one, without a second rule to maintain.
 */
const DEPTH_INCHES = 1.6;

export function StageView({ photo, placement, piece, busy, onMeasure }: {
  photo: string;
  placement: Placement;
  piece: Piece;
  /** Drives the shimmer while a room is being measured. */
  busy?: boolean;
  /** Reports the live size so the page can offer a quote for a bespoke one,
   *  and whether the piece actually fits, which is worth knowing before buying. */
  onMeasure?: (inches: { width: number; height: number; custom: boolean; fits: boolean }) => void;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<HTMLDivElement>(null);
  const lean = useRef(0);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [artMissing, setArtMissing] = useState(false);

  useEffect(() => { setArtMissing(false); }, [piece.slug]);

  // dims first, label only as a fallback for an entry that has none.
  const block = blockSize(piece.dims ?? piece.sizeLabel);

  /** Scale multiplier the customer applies by dragging. 1 is the sold size. */
  const [scale, setScale] = useState(1);
  /** Top left of the block, as a fraction of the image. */
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const drag = useRef<{ pointer: number; fromX: number; fromY: number; atX: number; atY: number } | null>(null);
  const grip = useRef<{ pointer: number; fromX: number; scale: number } | null>(null);

  // The rendered image size drives everything, and it changes with the viewport,
  // so it is measured rather than assumed.
  useEffect(() => {
    const element = boxRef.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  /**
   * Dropped on the room's hang point the first time, and reset whenever the
   * piece or the room changes, because a position that made sense for a nine
   * piece set is nonsense for a single portrait.
   *
   * THE SAME POINT THE SERVER USES. lib/composite.ts draws the WhatsApp
   * preview from `placement.hang` too, so the two channels put the piece in the
   * same place. They did not before: this centred on the wall polygon and hung
   * at eye level, which in the bedroom is beside the bed rather than over it.
   *
   * `hang` is a centre and `at` is a top left corner, both in image widths.
   */
  useEffect(() => {
    if (!block || !size.width || !size.height) return;
    setScale(1);
    setAt(keepOnScreen(
      {
        x: placement.hang.x - (block.blockWidth * placement.widthPerInch) / 2,
        y: placement.hang.y - (block.blockHeight * placement.widthPerInch) / 2,
      },
      block.blockWidth * placement.widthPerInch,
      block.blockHeight * placement.widthPerInch,
      size.height / size.width,
    ));
  }, [piece.slug, photo, placement, block?.blockWidth, block?.blockHeight, size.width, size.height]);

  const inches = block
    ? { width: Math.round(block.blockWidth * scale), height: Math.round(block.blockHeight * scale) }
    : { width: 0, height: 0 };

  /**
   * Does it actually go on the wall?
   *
   * Worth answering out loud. A 36 by 70 inch piece is nearly six feet tall,
   * and plenty of walls above a sofa cannot take it. Better to say so here than
   * to find out on delivery, and it is the kind of thing only a to-scale
   * drawing can tell you.
   */
  const aspect = size.height && size.width ? size.height / size.width : 0.56;
  const wallWidth = Math.abs(placement.wall[1].x - placement.wall[0].x);
  const wallHeight = Math.abs(placement.wall[2].y - placement.wall[1].y) * aspect;
  const fits = !block ? true
    : block.blockWidth * scale * placement.widthPerInch <= wallWidth
      && block.blockHeight * scale * placement.widthPerInch <= wallHeight;

  useEffect(() => {
    onMeasure?.({ ...inches, custom: Math.abs(scale - 1) > 0.04, fits });
  }, [inches.width, inches.height, scale, fits]);

  const onPointerDown = useCallback((event: React.PointerEvent) => {
    if (!at) return;
    // Stand the room up before the drag starts. Sizing is a precise gesture and
    // a leaning room moves under it.
    if (sceneRef.current) sceneRef.current.style.transform = '';
    (event.target as Element).setPointerCapture?.(event.pointerId);
    drag.current = { pointer: event.pointerId, fromX: event.clientX, fromY: event.clientY, atX: at.x, atY: at.y };
  }, [at]);

  const onPointerMove = useCallback((event: React.PointerEvent) => {
    const state = drag.current;
    if (!state || state.pointer !== event.pointerId || !size.width) return;
    setAt({
      x: state.atX + (event.clientX - state.fromX) / size.width,
      y: state.atY + (event.clientY - state.fromY) / size.width,
    });
  }, [size.width]);

  const onPointerUp = useCallback(() => { drag.current = null; grip.current = null; }, []);

  /**
   * The room leans with the pointer, a couple of degrees.
   *
   * WHAT IT IS FOR, because a tilting photograph on its own is a gimmick. The
   * frame stands off the wall on the Z axis, so when the scene turns it
   * parallaxes against the wall behind it: it moves by a different amount from
   * the picture it is hanging on. That is the thing the eye reads as "object in
   * a room" rather than "rectangle on a JPEG", and it is the whole argument
   * this page exists to make.
   *
   * Held still while the piece is being dragged or resized. Sizing is a precise
   * gesture and the room should not move under it. Skipped on touch, where
   * there is no hovering pointer to drive it and every move is a drag.
   */
  const onLean = useCallback((event: React.PointerEvent) => {
    const scene = sceneRef.current;
    const element = boxRef.current;
    if (!scene || !element || event.pointerType === 'touch' || drag.current || grip.current) return;
    // Asked for in JavaScript rather than overridden in the stylesheet: an
    // !important transform there would also beat the one `composite()` sets to
    // stand the room upright before reading coordinates off the DOM.
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const rect = element.getBoundingClientRect();
    const mx = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
    const my = ((event.clientY - rect.top) / rect.height - 0.5) * 2;
    if (lean.current) cancelAnimationFrame(lean.current);
    lean.current = requestAnimationFrame(() => {
      // `scale(var(--bleed))` carries the stylesheet's resting scale through the
      // lean. Leaving it off would shrink the piece by 4% the moment the
      // pointer arrived, on the one page whose whole claim is that what is on
      // screen is the size that arrives.
      scene.style.transform =
        `rotateY(${(mx * LEAN_DEG).toFixed(2)}deg) rotateX(${(my * -LEAN_DEG * 0.65).toFixed(2)}deg) scale(var(--bleed))`;
      lean.current = 0;
    });
  }, []);

  const onRest = useCallback(() => {
    if (lean.current) cancelAnimationFrame(lean.current);
    lean.current = 0;
    if (sceneRef.current) sceneRef.current.style.transform = '';
  }, []);

  const onGripDown = useCallback((event: React.PointerEvent) => {
    event.stopPropagation();
    (event.target as Element).setPointerCapture?.(event.pointerId);
    grip.current = { pointer: event.pointerId, fromX: event.clientX, scale };
  }, [scale]);

  /**
   * Scale tracks horizontal drag against the piece's own current width, so the
   * grip feels the same on a small portrait and a nine piece set. Clamped to a
   * range she would actually make: much under half and it is a different
   * product, much over double and it stops being a frame.
   */
  const onGripMove = useCallback((event: React.PointerEvent) => {
    const state = grip.current;
    if (!state || state.pointer !== event.pointerId || !size.width || !block) return;
    const basePx = block.blockWidth * placement.widthPerInch * size.width;
    if (basePx < 1) return;
    const next = state.scale + (event.clientX - state.fromX) / basePx;
    setScale(Math.min(2.2, Math.max(0.45, next)));
  }, [size.width, block?.blockWidth, placement.widthPerInch]);

  if (!block || !at) {
    return (
      <div className="stage" ref={boxRef} data-busy={busy ? 'true' : 'false'}>
        <img src={photo} alt="Your room" />
        {/* Silence was the old behaviour here and it was the wrong one: a piece
            with no usable measurements simply vanished off the wall with no
            explanation. Saying so is better than drawing nothing. */}
        {!block ? (
          <p className="stage-nosize">
            This piece has no measurements on file yet, so it cannot be drawn to scale.
          </p>
        ) : null}
      </div>
    );
  }

  // Everything is expressed in fractions of the image WIDTH, including the
  // vertical, so the piece keeps its proportions whatever shape the photograph
  // is. Dividing y by the height instead would squash it on a landscape shot.
  const toPercentX = (value: number) => `${value * 100}%`;
  const toPercentY = (value: number) => `${(value * size.width) / (size.height || 1) * 100}%`;

  const blockWidthFraction = block.blockWidth * scale * placement.widthPerInch;
  const blockHeightFraction = block.blockHeight * scale * placement.widthPerInch;
  const pieceWidthPx = (block.widthInches * scale * placement.widthPerInch) * size.width;
  // The gap comes from the block, because split panels hang almost touching
  // while a gallery set needs room to breathe.
  const gapPx = (block.gapInches * scale * placement.widthPerInch) * size.width;

  const colours = finishColour(piece.finish);
  const borderPx = Math.max(2, pieceWidthPx * 0.045);
  const shadowScale = Math.max(0.4, pieceWidthPx / 220);

  /**
   * THE PERSPECTIVE IS THE PHOTOGRAPH'S OWN, not a number chosen because it
   * looked nice. A phone sees about 65 degrees across, which puts its focal
   * length near 1.1 image widths, so setting the CSS perspective to 1.1 times
   * the displayed width makes the browser's camera the same shape as the one
   * that took the picture. Turning a piece into the plane of the wall then
   * lands its edges on the same vanishing point as the skirting board.
   *
   * It also makes the lean read as the room turning rather than as the image
   * being sheared, which a wrong perspective always looks like.
   */
  const perspectivePx = Math.max(240, size.width * FOCAL_WIDTHS);
  const depthPx = DEPTH_INCHES * placement.widthPerInch * size.width;

  return (
    <div
      className="stage"
      ref={boxRef}
      data-busy={busy ? 'true' : 'false'}
      style={{ perspective: `${perspectivePx}px` }}
      onPointerMove={onLean}
      onPointerLeave={onRest}
    >
    <div className="stage-scene" ref={sceneRef}>
      <img src={photo} alt="Your room" draggable={false} />

      <div
        className="stage-piece"
        style={{
          left: toPercentX(at.x),
          top: toPercentY(at.y),
          width: toPercentX(blockWidthFraction),
          height: toPercentY(blockHeightFraction),
          gridTemplateColumns: `repeat(${block.columns}, 1fr)`,
          gap: `${gapPx}px`,
          filter: `drop-shadow(${shadowFor(placement.light, shadowScale)})`,
          // Into the plane of the wall, then out from it by the thickness of a
          // real frame. The second half is what parallaxes when the room leans.
          transform: `rotateY(${placement.tilt}deg) translateZ(${depthPx.toFixed(1)}px)`,
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        role="group"
        aria-label={`${piece.name}, ${inches.width} by ${inches.height} inches, drag to move`}
      >
        {Array.from({ length: block.count }).map((_, index) => (
          <span
            key={index}
            className="stage-frame"
            style={{
              borderWidth: `${borderPx}px`,
              borderColor: colours.frame,
              boxShadow: `inset 0 0 0 1px ${colours.edge}`,
              // A round piece is the same measurement drawn differently, so it
              // stays one rule here rather than a second code path.
              borderRadius: block.shape === 'round' ? '50%' : block.shape === 'arch' ? `${pieceWidthPx / 2}px ${pieceWidthPx / 2}px 0 0` : undefined,
            }}
          >
            {/* The real photographs are not in /public/artwork yet, so a missing
                file must fall back to the drawn mount rather than a broken image
                icon hanging on the customer's wall. Drop the files in and they
                appear with no code change, exactly like the Artwork component. */}
            {piece.image && !artMissing ? (
              <img src={artworkUrl(piece.image)} alt="" draggable={false} onError={() => setArtMissing(true)} />
            ) : null}
          </span>
        ))}

        {/* Resizing away from the sold size is allowed on purpose. She makes
            bespoke pieces, so a customer who drags this to fit their own wall
            has just specified a commission, and the page turns that into a
            quote. The readout keeps saying the true inches throughout, so
            nobody does it by accident. */}
        <button
          type="button"
          className="stage-grip"
          aria-label="Resize"
          onPointerDown={onGripDown}
          onPointerMove={onGripMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        />
      </div>

      {/* Inside the scene, so it travels with the room rather than sliding
          away from the piece it is labelling every time the room leans. It
          stays on the wall plane, not out on the frame's Z, because it is the
          interface talking and not part of the furniture. */}
      <span
        className={inches.width === Math.round(block.blockWidth) ? 'stage-size' : 'stage-size custom'}
        style={{ left: toPercentX(at.x), top: toPercentY(at.y + blockHeightFraction) }}
      >
        {inches.width} x {inches.height} in
        {Math.abs(scale - 1) > 0.04 ? <em>made to order</em> : null}
      </span>
    </div>
    </div>
  );
}
