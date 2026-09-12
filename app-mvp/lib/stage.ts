/**
 * The shape of a staged wall, shared by every channel.
 *
 * THE IMPORTANT IDEA: this is a placement spec, not a picture. The model is
 * asked where the wall is and how big things are, never to draw the product.
 * The product is drawn afterwards, from the real photograph, at the real size.
 *
 * That is the same rule the rest of this app already runs on. The concierge
 * returns a slug and the server resolves it against the catalogue, so a
 * hallucinated frame cannot become a priced line. Here the model returns a
 * rectangle and the compositor fills it with the actual piece, so a
 * hallucinated frame cannot become a size decision.
 *
 * It matters because the size decision is the purchase. Asked to composite
 * directly, the best image model available got the frame's proportions 13%
 * wrong and its width 21% wrong on a real photograph, while producing something
 * that looked completely convincing. Convincing and 21% wrong is the worst
 * possible combination when the customer is choosing between a 24 inch and a 36
 * inch piece.
 *
 * Because a spec is just numbers, the same one renders on a canvas in the
 * browser, into a PNG for WhatsApp, or into a square crop for Instagram. The
 * channel changes; the measurement does not.
 */

/** Fractions of the image's width and height, so a spec survives any resize. */
export type Point = { x: number; y: number };

export type Placement = {
  /** The usable bare wall, clockwise from top left. */
  wall: [Point, Point, Point, Point];
  /** Scale at the wall plane, in image widths per inch. Resolution independent. */
  widthPerInch: number;
  /** What the scale was judged against, shown to the customer so they can argue with it. */
  reference: string;
  /** Where the floor sits, as a fraction of image height. Used to hang at eye level. */
  floorY: number;
  /**
   * Where a piece should actually hang in this photograph: the centre of it.
   *
   * BOTH VALUES ARE FRACTIONS OF THE IMAGE WIDTH, including `y`. That looks
   * wrong and is deliberate: every other measurement here is in image widths so
   * that nothing changes when the photograph is resized, and mixing a width
   * fraction with a height fraction is exactly the bug that once hung pieces at
   * sofa level. Multiply by the width, divide by the aspect ratio to get a
   * height fraction.
   *
   * MEASURED, NOT DERIVED. The middle of the bare wall is rarely where a piece
   * goes. You hang over the sofa, over the headboard, over the console: the
   * furniture decides, and in most of these photographs the furniture is not
   * centred in the frame. Deriving this from the wall polygon put the bedroom
   * piece well to the right of the bed.
   */
  hang: Point;
  /**
   * How far the wall is turned away from the camera, in degrees, read as a CSS
   * `rotateY`: 0 is a wall square on to the lens, positive turns its right edge
   * away, negative turns its left edge away.
   *
   * WHY A FLAT NUMBER IS NOT ENOUGH. Four of these rooms are photographed
   * square on and a frame drawn as a plain rectangle looks hung. The hallway is
   * not: its wall runs away toward the front door, so every real line on it
   * slopes and its far end is smaller than its near end. A rectangle there
   * reads as a sticker on a photograph, which is the one thing this tool cannot
   * afford to look like.
   *
   * `widthPerInch` is the TRUE scale at the wall, before the turn squashes it.
   * The renderer applies the turn, the same way a camera did. Keeping the two
   * apart is what lets the browser draw a real trapezoid and the server draw
   * its best flat approximation from one set of numbers.
   */
  tilt: number;
  /** Which side the light comes from, so the shadow falls the right way. */
  light: 'left' | 'right' | 'front' | 'above';
  /** Average wall colour as #rrggbb, so the shadow blends instead of smearing grey. */
  wallTone: string;
  /** Set when the model could not find a reference object worth trusting. */
  uncertain: boolean;
  note: string;
};

/**
 * A sample room ships with its placement already measured, so picking one
 * costs nothing. `photo` is served from /rooms.
 */
export type Room = {
  id: string;
  name: string;
  blurb: string;
  photo: string;
  placement: Placement;
};

/**
 * How much a turned wall squashes what is drawn on it, from 1 for a wall square
 * on to the lens down toward 0 for one seen nearly edge on.
 *
 * The floor is there because a wall at 89 degrees would divide the scale by
 * almost nothing and produce a piece a mile wide. No photograph worth measuring
 * shows a wall that steep.
 */
export function foreshorten(placement: Pick<Placement, 'tilt'>) {
  return Math.max(0.2, Math.cos((placement.tilt * Math.PI) / 180));
}

/**
 * Inches of wall a placement can actually hold, for sanity checks and copy.
 *
 * The polygon is in image coordinates, so on a turned wall it is already
 * squashed, while `widthPerInch` is the unsquashed scale. Undoing the
 * foreshortening is what stops the hallway reporting a wall half its real
 * length. Height is unaffected: turning a wall about its vertical axis does
 * nothing to vertical distances.
 */
export function wallInches(placement: Placement) {
  const [topLeft, topRight, bottomRight] = placement.wall;
  const width = Math.hypot(topRight.x - topLeft.x, topRight.y - topLeft.y);
  const height = Math.hypot(bottomRight.x - topRight.x, bottomRight.y - topRight.y);
  return {
    width: Math.round(width / foreshorten(placement) / placement.widthPerInch),
    height: Math.round(height / placement.widthPerInch),
  };
}

/**
 * Where the wall's horizontal lines vanish, in the units the compositors use:
 * `x` a fraction of the image width, `y` a fraction of the image HEIGHT.
 *
 * This is the point every real horizontal line on that wall aims at, the
 * skirting board, the picture rail, the top of the console table, so it is also
 * what the top and bottom of a frame have to aim at to look hung rather than
 * stuck on. A wall square on to the lens has no such point and returns null.
 *
 * `focal` is the camera's focal length in image widths. 1.1 is a phone held
 * normally, and it is an assumption rather than a measurement: nothing here
 * knows what took the photograph. It is only ever used for the slope of a line,
 * where being a little out is invisible.
 */
export const FOCAL_WIDTHS = 1.1;

export function vanishingPoint(placement: Pick<Placement, 'tilt'>) {
  if (Math.abs(placement.tilt) < 1) return null;
  return { x: 0.5 + FOCAL_WIDTHS / Math.tan((placement.tilt * Math.PI) / 180), y: 0.5 };
}

/**
 * Eye level. The centre of a hung piece sits about 58 inches from the floor,
 * which is the one rule every framer follows and almost every customer gets
 * wrong by hanging too high.
 */
export const EYE_LEVEL_INCHES = 58;

/**
 * Eye level as a position: the centre of a hung piece, in WIDTH units, the same
 * units everything else on the stage uses.
 *
 * THE FALLBACK, NOT THE RULE. A measured `placement.hang` is what actually gets
 * used, because where a piece goes is decided by the furniture underneath it
 * and eye level only says how high. This is for a placement that has no hang
 * point worth trusting, which in practice means a customer's own photograph
 * where the model would not commit to one.
 *
 * `aspect` is the image's height divided by its width, and it is required
 * rather than optional because `floorY` is a fraction of HEIGHT while
 * `widthPerInch` is per WIDTH. Subtracting one from the other directly is a
 * unit error, and a quiet one: on a landscape photograph it hangs the piece
 * down at sofa level and still looks like a plausible position.
 */
export function eyeLevelY(placement: Pick<Placement, 'floorY' | 'widthPerInch'>, aspect: number) {
  return placement.floorY * aspect - EYE_LEVEL_INCHES * placement.widthPerInch;
}

/**
 * The geometry of a piece.
 *
 * THIS IS THE AUTHORITY, not `sizeLabel`. `sizeLabel` is marketing copy written
 * for a person: "3 frames per room", "6 frames, 20 x 28 in", "A2 or A1". Deriving
 * the drawing from prose meant the hotel set, whose label carries no dimensions
 * at all, silently rendered nothing on the wall. A number the shop types in
 * cannot fail that way.
 */
export type Dims = {
  /** One panel, in inches. Landscape simply means width is the larger. */
  width: number;
  height: number;
  /** Panels in the piece. 1 single, 2 diptych, 3 triptych, 6 and 9 grids. */
  pieces?: number;
  /**
   * How the panels sit. `row` keeps them in one line, which is what a diptych
   * or triptych has to do: they are one artwork cut into panels and stacking
   * them would be nonsense. `grid` balances the block, for a gallery wall.
   */
  layout?: 'row' | 'grid';
  /** Rectangular unless said otherwise. Round and oval pieces are drawn as such. */
  shape?: 'rect' | 'round' | 'arch';
};

/**
 * Falls back to reading the label when a product has no explicit dims, so an
 * older entry still draws something rather than disappearing. Anything it
 * cannot read returns null and the interface says the size is not on file,
 * which is the honest outcome.
 */
export function parseSize(sizeLabel: string): Dims | null {
  const count = /(\d+)\s*(?:frames|panels|piece)/i.exec(sizeLabel);
  const inches = /(\d+(?:\.\d+)?)\s*(?:x|by|×)\s*(\d+(?:\.\d+)?)\s*(?:in|")/i.exec(sizeLabel);
  const centimetres = /(\d+(?:\.\d+)?)\s*(?:x|by|×)\s*(\d+(?:\.\d+)?)\s*cm/i.exec(sizeLabel);

  const dimensions = inches
    ? { width: Number(inches[1]), height: Number(inches[2]) }
    : centimetres
      ? { width: Number(centimetres[1]) / 2.54, height: Number(centimetres[2]) / 2.54 }
      : null;

  if (!dimensions) return null;
  return { ...dimensions, pieces: count ? Number(count[1]) : 1 };
}

/**
 * How a set is arranged.
 *
 * Two and three panels stay in a row, always. They are one image cut into
 * panels, and a triptych stacked two over one is not a thing anyone hangs.
 * Larger sets balance into a grid, which is how six and nine are really hung:
 * three by two, three by three.
 */
export function gridFor(pieces: number, layout: Dims['layout'] = 'grid') {
  if (pieces <= 1) return { columns: 1, rows: 1 };
  if (layout === 'row' || pieces <= 3) return { columns: pieces, rows: 1 };
  const columns = Math.ceil(Math.sqrt(pieces));
  return { columns, rows: Math.ceil(pieces / columns) };
}

/** Gap between panels, in inches. Tight, so a set reads as one piece. */
export const SET_GAP_INCHES = 2.5;
/** Panels of one split artwork hang almost touching. */
export const SPLIT_GAP_INCHES = 0.75;

/**
 * Everything the compositor needs, from explicit dims where they exist and the
 * label only as a fallback.
 */
export function blockSize(source: Dims | string | null | undefined) {
  const dims = typeof source === 'string' ? parseSize(source) : source ?? null;
  if (!dims || !(dims.width > 0) || !(dims.height > 0)) return null;

  const pieces = Math.max(1, Math.round(dims.pieces ?? 1));
  const layout = dims.layout ?? (pieces <= 3 ? 'row' : 'grid');
  const { columns, rows } = gridFor(pieces, layout);
  const gap = layout === 'row' && pieces > 1 ? SPLIT_GAP_INCHES : SET_GAP_INCHES;

  return {
    widthInches: dims.width,
    heightInches: dims.height,
    count: pieces,
    shape: dims.shape ?? 'rect',
    columns,
    rows,
    gapInches: gap,
    blockWidth: columns * dims.width + (columns - 1) * gap,
    blockHeight: rows * dims.height + (rows - 1) * gap,
  };
}
