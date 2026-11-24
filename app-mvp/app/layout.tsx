import './wall-design.css';
// Tokens, reset and the shop pieces the admin also renders. The storefront's
// own stylesheet (globals.css) is imported by app/(shop)/layout.tsx, so the
// back office does not download it.
import './base.css';
import type { Metadata } from 'next';
import { DM_Sans, Fraunces } from 'next/font/google';
import localFont from 'next/font/local';
import { SITE_NAME, SITE_URL } from '@/lib/seo';

/*
  Fraunces for display, DM Sans for text.

  Chosen against what the established stores in this exact category actually
  run, rather than by taste: Desenio pairs DM Sans with a serif display, King &
  McGaw pairs Scto Grotesk with Portrait Light. Both use a light elegant serif
  for headings over a neutral grotesk for everything else, and neither uses a
  high contrast Didone.

  Bodoni Moda was that Didone, and the old stylesheet already admitted the
  problem: its hairlines break up below 28px on a low end Android, which is
  most of this shop's traffic. Fraunces carries the same editorial weight with
  optical sizing (the opsz axis) that thickens the strokes as the text gets
  smaller, so it survives the places Bodoni could not go.

  Served from this site by next/font rather than linked from Google Fonts: the
  Google stylesheet blocked the first paint and cost two extra connections
  (fonts.googleapis.com, then fonts.gstatic.com) before any text showed.
  preload is off so a page downloads only the faces it actually uses, as
  before, instead of every weight and the italics up front. The families are
  exposed as --font-fraunces and --font-dm-sans; --display and --body in
  base.css read them.
*/
const fraunces = Fraunces({
  subsets: ['latin'],
  style: ['normal', 'italic'],
  axes: ['opsz'],
  display: 'swap',
  preload: false,
  variable: '--font-fraunces',
});
const dmSans = DM_Sans({
  subsets: ['latin'],
  style: ['normal', 'italic'],
  axes: ['opsz'],
  display: 'swap',
  preload: false,
  variable: '--font-dm-sans',
});

/*
  The logo's two fonts (components/logo.tsx): Montserrat Bold and Quicksand
  Medium (both SIL Open Font License), cut by Google Fonts down to only the
  letters in "THE FRAME SHOP" and "Luxury wall decor" (its text= option), so
  both files together are about 7 KB and are preloaded. To change the logo's
  words, download new cuts with the new letters:
  https://fonts.googleapis.com/css2?family=Montserrat:wght@700&family=Quicksand:wght@500&text=THEFRAMSOPLuxrywaldeco%20
  display: block, as before: the letters are stretched to fixed widths, so a
  fallback font would show the logo squashed for a moment.
*/
const logoName = localFont({
  src: './fonts/logo-montserrat.woff2',
  weight: '700',
  display: 'block',
  adjustFontFallback: false,
  variable: '--font-logo-name',
});
const logoTag = localFont({
  src: './fonts/logo-quicksand.woff2',
  weight: '500',
  display: 'block',
  adjustFontFallback: false,
  variable: '--font-logo-tag',
});

/**
 * Defaults for every page. metadataBase turns the relative canonical and image
 * links each page sets into full theframestore.com.ng addresses. There is no
 * canonical here on purpose: set at the root it would be inherited by every
 * page and tell Google they are all the home page.
 */
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: 'The Frame Shop | Wall frames for elegant homes and hotels',
  description:
    'Wall frames, gallery walls and statement pieces, sized for your wall and delivered nationwide. Order online or on WhatsApp.',
  applicationName: SITE_NAME,
  openGraph: { siteName: SITE_NAME, locale: 'en_NG', type: 'website', images: [{ url: '/artwork/hero-large-frames.jpg' }] },
  twitter: { card: 'summary_large_image' },
};

/** Only the document shell. The shop and the back office bring their own chrome. */
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // suppressHydrationWarning: browser extensions (Grammarly adds
    // data-gr-ext-installed and data-new-gr-c-s-check-loaded) write attributes
    // onto <html> and <body> before React loads. This only ignores attribute
    // differences on these two tags; mismatches inside the page still show.
    <html lang="en" className={`${fraunces.variable} ${dmSans.variable} ${logoName.variable} ${logoTag.variable}`} suppressHydrationWarning>
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
