/**
 * Plain facts about the shop, worded once, for the FAQ page, the store's
 * structured data and /llms.txt. Search engines and AI assistants quote this
 * text, so every sentence comes from the settings or the code that runs the
 * shop. Nothing here names a catalogue product or price: those are demo data
 * until Ope confirms them.
 *
 * Inert, like data/settings.ts, so tests can load it without a database.
 */

import { framingDeliveryMethods, priceCustom, sizeName, usesTable, type CustomPricing } from '@/data/custom-frame';
import { VAN_INCHES, lagosTime, outsideTime, type Business, type Settings } from '@/data/settings';

/**
 * Opening hours: Monday to Saturday, 9am to 6pm, closed on Sunday (given for
 * the shop on 26 Nov 2026). The free-text "Opening hours" in Admin, Settings
 * wins on the page when it is filled in; the structured data uses these.
 */
export const STORE_HOURS = {
  days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  opens: '09:00',
  closes: '18:00',
} as const;

export const hoursText = (business: Pick<Business, 'hours'>) => {
  const typed = business.hours.trim();
  if (!typed) return 'Monday to Saturday, 9am to 6pm. Closed on Sunday.';
  return /[.!?]$/.test(typed) ? typed : `${typed}.`;
};

/** Where the shop delivers most often, plus the rest of the country. */
export const AREAS_SERVED: Array<{ type: 'State' | 'City' | 'Country'; name: string }> = [
  { type: 'State', name: 'Lagos State' },
  { type: 'State', name: 'Ogun State' },
  { type: 'State', name: 'Oyo State' },
  { type: 'City', name: 'Abuja' },
  { type: 'Country', name: 'Nigeria' },
];

export const SHOP_SUMMARY =
  'Wall frames, statement art, home decor and custom framing from a studio and showroom in Palmgrove, Lagos. Order online or on WhatsApp, delivered across Nigeria.';

/**
 * The shop's Google Business Profile, worked out from the review link saved in
 * Admin, Settings, or '' while that is empty. Google's own review links come in
 * two shapes: g.page/r/<id>/review, whose profile is g.page/r/<id>, and
 * search.google.com/local/writereview?placeid=<id>, whose profile is the Maps
 * page for that place id. Anything else is left out rather than guessed.
 */
export function googleProfileUrl(reviewUrl: string): string {
  if (!reviewUrl) return '';
  try {
    const url = new URL(reviewUrl);
    const host = url.hostname.toLowerCase();
    const short = /^\/r\/([A-Za-z0-9_-]+)(?:\/review)?\/?$/.exec(url.pathname);
    if (host === 'g.page' && short) return `https://g.page/r/${short[1]}`;
    const place = url.searchParams.get('placeid');
    if (host === 'search.google.com' && url.pathname.startsWith('/local/writereview') && place && /^[A-Za-z0-9_-]+$/.test(place)) {
      return `https://www.google.com/maps/place/?q=place_id:${place}`;
    }
  } catch {}
  return '';
}

/** "+234 816 857 2880" from "2348168572880". */
export const phoneText = (whatsapp: string) => {
  const d = whatsapp.replace(/\D/g, '');
  return d.length === 13 && d.startsWith('234') ? `+${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6, 9)} ${d.slice(9)}` : `+${d}`;
};

const naira = (minor: number) => `₦${Math.round(minor / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;

/** "a, b and c". */
const list = (items: string[]) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);

/** Sizes people ask for most, quoted on the FAQ when the price list has them. */
const EXAMPLE_SIZES: Array<[number, number]> = [[12, 16], [16, 20], [24, 36], [36, 48]];

/**
 * What custom framing costs, from the saved price list, priced by the same
 * function the studio page and the order use (print and frame, one of the
 * shop's pictures). Print-only canvas prices are left out: they are still
 * placeholders in data/custom-frame.ts.
 */
export function customPriceFacts(custom: CustomPricing) {
  if (!usesTable(custom)) {
    return {
      range: null,
      examples: [] as string[],
      sentence: `Custom framing is priced by size and frame finish, from ${naira(custom.minimumMinor)} for the smallest job. The price shows as soon as you choose a size.`,
    };
  }
  const priced = custom.sizes
    .map((size) => ({ size, price: priceCustom(custom, { width: size.width, height: size.height, print: true, qty: 1 }) }))
    .flatMap(({ size, price }) => (price.ok && !price.upsized ? [{ size, unitMinor: price.unitMinor }] : []))
    .sort((a, b) => a.unitMinor - b.unitMinor || a.size.width * a.size.height - b.size.width * b.size.height);
  if (!priced.length) return { range: null, examples: [], sentence: 'Custom framing is priced by size. Message us on WhatsApp for a price.' };
  const low = priced[0];
  const high = priced.reduce((top, row) => (row.unitMinor > top.unitMinor || (row.unitMinor === top.unitMinor && row.size.width * row.size.height > top.size.width * top.size.height) ? row : top));
  const examples = EXAMPLE_SIZES.flatMap(([w, h]) => {
    const row = priced.find(({ size }) => size.width === w && size.height === h);
    return row && row !== low && row !== high ? [`${naira(row.unitMinor)} for ${sizeName(row.size)}`] : [];
  });
  const largest = [...custom.sizes].sort((a, b) => b.width * b.height - a.width * a.height)[0];
  return {
    range: { low: naira(low.unitMinor), lowSize: sizeName(low.size), high: naira(high.unitMinor), highSize: sizeName(high.size) },
    examples,
    sentence:
      `Custom framing has one fixed price per size, printed and framed, from ${naira(low.unitMinor)} for ${sizeName(low.size)} inches to ${naira(high.unitMinor)} for ${sizeName(high.size)} inches.`
      + (examples.length ? ` For example, ${list(examples)} inches.` : '')
      + ' A size between two on the list is priced as the next size up.'
      + ` For anything larger than ${sizeName(largest)} inches, message us and we will quote it.`,
  };
}

export type Faq = { q: string; a: string; link?: { href: string; label: string } };

/** The FAQ, built from the live settings. The page and its FAQPage data use the same text. */
export function shopFaq(settings: Pick<Settings, 'business' | 'delivery' | 'custom' | 'zones'>): Faq[] {
  const { business, delivery, custom, zones } = settings;
  const phone = phoneText(business.whatsapp);
  const days = (n: number) => `${n} working ${n === 1 ? 'day' : 'days'}`;
  const methods = framingDeliveryMethods(custom).map((method) => method.name.trim()).filter(Boolean);
  const prices = customPriceFacts(custom);

  return [
    {
      q: 'What does The Frame Shop sell?',
      a: 'Ready-to-hang wall frames and statement art, home decor such as vases, ornaments and sculpture, and custom framing.'
        + ' We also frame and hang whole projects for hotels, short-lets, restaurants and interior designers.',
      link: { href: '/shop', label: 'Shop everything' },
    },
    {
      q: 'Where is the shop?',
      a: `Our studio and showroom is at ${business.address}. Opening hours: ${hoursText(business)}`
        + ' You can collect an order there for free instead of having it delivered.',
    },
    {
      q: 'Do you deliver across Nigeria?',
      a: `Yes. We deliver in Lagos ${lagosTime(delivery)}, and outside Lagos in ${outsideTime(delivery)}, depending on distance.`
        + (zones.length
          ? ' The delivery fee for your area is shown at checkout before you pay. If your area is not on the list, we quote the fee on WhatsApp.'
          : ' We confirm the delivery fee for your address on WhatsApp.'),
    },
    {
      q: 'How are orders delivered?',
      a: `By dispatch bike for most pieces, and by van for large pieces (${VAN_INCHES} inches or more on the longest side), which can cost more to deliver.`
        + (methods.length ? ` Our delivery methods are ${list(methods.map((name) => name.toLowerCase()))}.` : '')
        + ' You can also collect your order from the studio.',
    },
    {
      q: 'How long does custom framing take?',
      a: `Making a custom frame takes ${days(custom.leadDays)}. After that, we deliver in Lagos ${lagosTime(delivery)}, and outside Lagos in ${outsideTime(delivery)}.`
        + ' Ready-made pieces that are made to order show how long they take on their own page.',
      link: { href: '/custom', label: 'Design a custom frame' },
    },
    {
      q: 'Can you frame my own photo?',
      a: `Yes. Send your photo and the size you want on WhatsApp (${phone}) and we will price it. On the website you can order one of our own pictures, printed and framed in the size you choose.`,
    },
    {
      q: 'How much does framing cost?',
      a: `${prices.sentence} Ready-made frames and decor each show their price in naira on their own page, and delivery is added at checkout.`,
      link: { href: '/custom', label: 'See the price for your size' },
    },
    {
      q: 'How do I pay?',
      a: 'Online: after you place your order, you pay in full by card or bank transfer on a secure payment page from Bachs, our payment provider. We start on your order once the payment is confirmed.'
        + ' In store: choose pickup at the studio, send us the order on WhatsApp, and pay when you collect it. We confirm the order with you before we make it.',
    },
    {
      q: 'Do you work with hotels and interior designers?',
      a: 'Yes. For hotels, short-lets, restaurants and interior designers we quote per room, keep one specification across a floor, install the pieces ourselves and work to your handover date.',
      link: { href: '/projects', label: 'Hotels and projects' },
    },
    {
      q: 'How do I contact you?',
      a: `WhatsApp or call ${phone}, or visit the studio at ${business.address}. We are on Instagram as @theframe_shop.`,
    },
  ];
}

/**
 * /llms.txt: who the shop is, the facts an assistant is asked for, and the
 * pages to read, in the markdown shape llmstxt.org describes.
 */
export function llmsTxt(settings: Pick<Settings, 'business' | 'delivery' | 'custom' | 'zones'>, siteUrl: string): string {
  const { business, delivery, custom } = settings;
  const url = (path: string) => `${siteUrl}${path}`;
  const prices = customPriceFacts(custom);
  const profile = googleProfileUrl(business.googleReviewUrl);
  const name = business.name || 'The Frame Shop';
  return [
    `# ${name}`,
    '',
    `> ${SHOP_SUMMARY}`,
    '',
    `${name} is a frame and home decor shop in Lagos, Nigeria. It sells ready-to-hang wall frames and statement art, home decor, and custom framing, and frames whole projects for hotels, short-lets and interior designers. Prices are in Nigerian naira (₦).`,
    '',
    '## Key facts',
    '',
    `- Address: ${business.address}, Nigeria (studio and showroom; free pickup)`,
    `- Opening hours: ${hoursText(business)}`,
    `- Phone and WhatsApp: ${phoneText(business.whatsapp)}`,
    '- Instagram: https://www.instagram.com/theframe_shop/',
    ...(profile ? [`- Google Business Profile: ${profile}`] : []),
    `- Delivery: across Nigeria. Lagos ${lagosTime(delivery)}; outside Lagos ${outsideTime(delivery)}, depending on distance. Most pieces go by dispatch bike, large pieces (${VAN_INCHES} inches or more) by van.`,
    `- Custom framing: made in ${custom.leadDays} working ${custom.leadDays === 1 ? 'day' : 'days'}. ${prices.sentence}`,
    '- Payment: online by card or bank transfer through Bachs, or pay at the studio when collecting.',
    '',
    '## Pages',
    '',
    `- [Shop](${url('/shop')}): every frame and decor piece, with prices and sizes`,
    `- [Frames](${url('/shop?aisle=frames')}): wall frames and statement art`,
    `- [Decor](${url('/shop?aisle=decor')}): vases, ornaments, sculpture and other decor`,
    `- [Custom framing](${url('/custom')}): choose a picture and a size and see the price`,
    `- [Questions and answers](${url('/faq')}): delivery, prices, timing and payment`,
    `- [Hotels and projects](${url('/projects')}): rooms quoted per room and installed`,
    `- [See it on your wall](${url('/try')}): preview a piece at its real size on a photo of your wall`,
    '',
    '## Optional',
    '',
    `- [Sitemap](${url('/sitemap.xml')})`,
    '',
  ].join('\n');
}
