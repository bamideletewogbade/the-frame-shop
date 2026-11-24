import './wall-design.css';
import './globals.css';
import type { Metadata } from 'next';
import { SITE_NAME, SITE_URL } from '@/lib/seo';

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
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/*
          Fraunces for display, DM Sans for text.

          Chosen against what the established stores in this exact category
          actually run, rather than by taste: Desenio pairs DM Sans with a
          serif display, King & McGaw pairs Scto Grotesk with Portrait Light.
          Both use a light elegant serif for headings over a neutral grotesk
          for everything else, and neither uses a high contrast Didone.

          Bodoni Moda was that Didone, and the old stylesheet already admitted
          the problem: its hairlines break up below 28px on a low end Android,
          which is most of this shop's traffic. Fraunces carries the same
          editorial weight with optical sizing that thickens the strokes as the
          text gets smaller, so it survives the places Bodoni could not go.
        */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,300..600;1,9..144,300..600&family=DM+Sans:ital,opsz,wght@0,9..40,400..700;1,9..40,400..500&display=swap"
        />
        {/*
          The logo's two fonts (components/logo.tsx), cut down to only the
          letters in "THE FRAME SHOP" and "Luxury wall decor", so they cost
          a few kilobytes. Change the text= list if the logo's words change.
        */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Montserrat:wght@700&family=Quicksand:wght@500&display=block&text=THEFRAMSOPLuxrywaldeco%20"
        />
      </head>
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
