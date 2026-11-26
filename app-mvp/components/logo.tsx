/**
 * The Frame Shop logo, redrawn as vector from the shop's own logo (the white
 * PNG on the price list and Instagram, Nov 2026): an angled double frame,
 * THE FRAME SHOP stacked in a heavy geometric sans, "Luxury wall decor" under it.
 *
 * Every coordinate below is measured from that 1024 px file, so the drawing
 * keeps its proportions; the frame corners were fitted to its edges to a tenth
 * of a pixel. The letters are live text in Montserrat (bold) and Quicksand,
 * the closest open fonts to the original, each stretched to the measured line
 * width so the block keeps its shape while the fonts load.
 *
 * One colour, `currentColor`: dark on the white header, white on the footer
 * and the back office, set by the surrounding CSS. Two cuts:
 *
 *   Logo        everything: the header, the footer and sign-in
 *   LogoMark    the frame alone: the back office menu and the browser tab
 */

/** The two frame bands, as four nested outlines filled even-odd. */
const FRAME = [
  'M138.7 314.2 L542.6 339 L547.8 598.9 L174.3 708.8 Z',
  'M189.1 354.5 L516.7 364.5 L522.5 581.3 L215.3 663.1 Z',
  'M258.5 372.3 L485.3 374.4 L470 584.6 L253.5 535.7 Z',
  'M273.7 392.5 L449.6 398.9 L439.7 554.4 L280.2 522.5 Z',
].join(' ');

// The two --font-logo-* variables are set by next/font in app/layout.tsx.
const NAME = { fontFamily: 'var(--font-logo-name), "Arial Black", Arial, sans-serif', fontWeight: 700, fontSize: 83 };
const TAG = { fontFamily: 'var(--font-logo-tag), "Trebuchet MS", Arial, sans-serif', fontWeight: 500, fontSize: 31 };

/** Each line: where it starts, its baseline, and the width it fills. */
const LINES = [
  { text: 'THE', x: 576, y: 401, width: 176 },
  { text: 'FRAME', x: 574.9, y: 478, width: 316.2 },
  { text: 'SHOP', x: 575, y: 557, width: 253 },
];
// Checked by drawing each line in the real fonts and comparing ink edges with the original: within 1 px.
const TAGLINE = { text: 'Luxury wall decor', x: 573, y: 595, width: 233 };

function Frame() {
  return <path d={FRAME} fill="currentColor" fillRule="evenodd" />;
}

function Name() {
  return (
    <>
      {LINES.map((line) => (
        <text key={line.text} x={line.x} y={line.y} textLength={line.width} lengthAdjust="spacingAndGlyphs" fill="currentColor" style={NAME}>
          {line.text}
        </text>
      ))}
    </>
  );
}

/** The whole logo, tagline included. Width in px; height follows. */
export function Logo({ width = 180, title = 'The Frame Shop' }: { width?: number; title?: string }) {
  return (
    <svg className="logo-full" width={width} height={Math.round(width * 418 / 772)} viewBox="130 304 772 418"
      role={title ? 'img' : undefined} aria-hidden={title ? undefined : true}>
      {title ? <title>{title}</title> : null}
      <Frame />
      <Name />
      <text x={TAGLINE.x} y={TAGLINE.y} textLength={TAGLINE.width} lengthAdjust="spacingAndGlyphs" fill="currentColor" style={TAG}>
        {TAGLINE.text}
      </text>
    </svg>
  );
}

/** The frame alone. Size is its height in px. */
export function LogoMark({ size = 32, title }: { size?: number; title?: string }) {
  return (
    <svg className="logo-mark" height={size} width={Math.round(size * 422 / 408)} viewBox="132 307 422 408"
      role={title ? 'img' : undefined} aria-hidden={title ? undefined : true}>
      {title ? <title>{title}</title> : null}
      <Frame />
    </svg>
  );
}
