'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { blockSize, type Dims, type Placement } from '@/lib/stage';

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

  return (
    <div className="stage" ref={boxRef} data-busy={busy ? 'true' : 'false'}>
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
              <img src={`/artwork/${piece.image}`} alt="" draggable={false} onError={() => setArtMissing(true)} />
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

      <span
        className={inches.width === Math.round(block.blockWidth) ? 'stage-size' : 'stage-size custom'}
        style={{ left: toPercentX(at.x), top: toPercentY(at.y + blockHeightFraction) }}
      >
        {inches.width} x {inches.height} in
        {Math.abs(scale - 1) > 0.04 ? <em>made to order</em> : null}
      </span>
    </div>
  );
}
