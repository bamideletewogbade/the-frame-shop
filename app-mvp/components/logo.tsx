/**
 * The Frame Shop logo: TFS hung inside a frame with a mount line, the full
 * name beneath. Chosen 2026-11 from four directions ("framed monogram").
 *
 * Drawn as inline SVG rather than an image so the letters use the site's own
 * Fraunces and DM Sans, and so one component can sit on the cream shop and the
 * dark back office. Letters take `currentColor`; the frame takes `--logo-frame`
 * (brass on cream, the lighter brass on dark), set per surface in CSS.
 *
 * Two drawings, not one scaled: at header and icon size the stacked name would
 * be unreadable, so the small mark is the frame and TFS alone, with heavier
 * strokes so the mount line does not vanish at 30px.
 */

const DISPLAY = { fontFamily: 'var(--display, Fraunces, Georgia, serif)' };
const BODY = { fontFamily: 'var(--body, "DM Sans", Arial, sans-serif)' };
const FRAME = 'var(--logo-frame, #9A7433)';

/** Frame and TFS only. For the header, the back office and the browser tab. */
export function LogoMark({ size = 32, title }: { size?: number; title?: string }) {
  return (
    <svg className="logo-mark" width={size} height={Math.round(size * 38 / 48)} viewBox="0 0 48 38"
      role={title ? 'img' : undefined} aria-hidden={title ? undefined : true}>
      {title ? <title>{title}</title> : null}
      <rect x="1.25" y="1.25" width="45.5" height="35.5" fill="none" stroke={FRAME} strokeWidth="2.5" />
      <rect x="5.5" y="5.5" width="37" height="27" fill="none" stroke={FRAME} strokeWidth="0.9" />
      <text x="24" y="24.6" textAnchor="middle" fill="currentColor"
        style={{ ...DISPLAY, fontSize: 14.5, fontWeight: 400, letterSpacing: '0.5px' }}>TFS</text>
    </svg>
  );
}

/** The whole logo: framed TFS, the name spaced out beneath. */
export function Logo({ width = 160, title = 'The Frame Shop' }: { width?: number; title?: string }) {
  return (
    <svg className="logo-full" width={width} height={Math.round(width * 100 / 144)} viewBox="28 10 144 100" role="img">
      <title>{title}</title>
      <rect x="56" y="14" width="88" height="68" fill="none" stroke={FRAME} strokeWidth="2.5" />
      <rect x="63" y="21" width="74" height="54" fill="none" stroke={FRAME} strokeWidth="0.75" />
      <text x="100" y="60" textAnchor="middle" fill="currentColor"
        style={{ ...DISPLAY, fontSize: 30, fontWeight: 400, letterSpacing: '2px' }}>TFS</text>
      <text x="100" y="104" textAnchor="middle" fill="currentColor"
        style={{ ...BODY, fontSize: 10.5, fontWeight: 500, letterSpacing: '3.4px' }}>THE FRAME SHOP</text>
    </svg>
  );
}
