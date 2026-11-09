import type { WallDesign } from '@/data/wall-design';
import { dbError } from '@/lib/db';
import { allProducts } from '@/lib/products';
import {
  quoteHistory, acceptQuote, listQuotes, markDeclined, markSent, saveQuote, QuoteLocked, type QuoteDraft,
} from '@/lib/quotes';
import { lagosToday, type QuoteItem } from '@/data/admin-store';
import type { Product } from '@/data/catalogue';

/**
 * Quotes: list, write, rewrite, and move along.
 *
 * Behind the passcode, like everything under /api/admin.
 *
 * PRICES. A catalogue line takes the catalogue's name, size and finish, and
 * the catalogue's price unless the shop typed a different one: pricing a
 * forty-room job below list is the shop's decision to make. A custom or
 * service line has no catalogue entry, so its name and price must be given.
 * Either way every number is checked here, not trusted.
 */

const CHANNELS = new Set(['shop', 'whatsapp', 'instagram', 'walk_in']);
const noStore = { 'cache-control': 'no-store' };

const record = (input: unknown) => (input ?? {}) as Record<string, unknown>;
const text = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const whole = (value: unknown, min: number, max: number, fallback: number) => {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

function resolveItems(raw: unknown, products: Product[]): QuoteItem[] | string {
  if (!Array.isArray(raw) || !raw.length) return 'A quote needs at least one line.';
  const items: QuoteItem[] = [];

  for (const entry of raw.slice(0, 60)) {
    const line = record(entry);
    const slug = text(line.productSlug, 120) || 'custom';
    const qty = whole(line.qty, 1, 999, 1);
    const typed = line.unitMinor === undefined || line.unitMinor === '' || line.unitMinor === null
      ? null
      : whole(line.unitMinor, 0, 100_000_000_00, 0);
    // Optional, and null rather than zero when not given: see cost_minor in schema.sql.
    const costMinor = line.costMinor === undefined || line.costMinor === '' || line.costMinor === null
      ? null
      : whole(line.costMinor, 0, 100_000_000_00, 0);

    if (slug === 'custom' || slug === 'service') {
      const name = text(line.name, 160);
      if (!name) return 'Every custom line needs a description.';
      if (typed === null) return `"${name}" needs a price.`;
      items.push({ productSlug: slug, name, sizeLabel: text(line.sizeLabel, 80), finish: text(line.finish, 80), qty, unitMinor: typed, costMinor });
      continue;
    }

    const product = products.find((candidate) => candidate.slug === slug);
    if (!product) return `There is no piece called ${slug} in the catalogue.`;
    items.push({
      productSlug: product.slug,
      name: product.name,
      sizeLabel: product.sizeLabel,
      finish: text(line.finish, 80) || product.finish,
      qty,
      unitMinor: typed ?? product.priceMinor,
      // Left null for a catalogue piece unless typed: the order then takes the
      // catalogue's cost at the moment of sale, which is the more current one.
      costMinor,
    });
  }
  return items;
}

async function readDraft(request: Request): Promise<{ draft: QuoteDraft; id: string } | string> {
  let input: unknown;
  try { input = await request.json(); } catch { return 'Send a quote.'; }
  const body = record(input);

  const products = await allProducts();
  let design: WallDesign | null = null;
  if (body.design) {
    const raw = record(body.design);
    if (!Array.isArray(raw.options) || raw.options.length < 1 || raw.options.length > 3) return 'Add one to three design options.';
    const options: WallDesign['options'] = [];
    for (const entry of raw.options) {
      const option = record(entry);
      const items = resolveItems(option.items, products);
      if (typeof items === 'string') return items;
      const id = text(option.id, 64);
      if (!id || options.some((existing) => existing.id === id)) return 'Each design needs a different identifier.';
      const label = text(option.label, 80);
      if (!label) return 'Name each design option.';
      options.push({ id, label, imageId: text(option.imageId, 64), specification: text(option.specification, 1500), items });
    }
    design = { wallImageId: text(raw.wallImageId, 64), budget: text(raw.budget, 160),
      measurements: text(raw.measurements, 1000), measurementsConfirmed: raw.measurementsConfirmed === true,
      options, selectedOptionId: null, changeRequest: '' };
    if (design.measurementsConfirmed && !design.measurements) return 'Record the measurements and who confirmed them.';
  }
  const items = design ? design.options[0].items : resolveItems(body.items, products);
  if (typeof items === 'string') return items;

  const channel = text(body.channel, 16) || 'whatsapp';
  if (!CHANNELS.has(channel)) return `Unknown channel: ${channel}`;

  const validUntil = text(body.validUntil, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(validUntil)) return 'The quote needs a date it is good until.';

  const customerName = text(body.customerName, 120);
  if (!customerName) return 'Who is the quote for?';

  return {
    id: text(body.id, 64),
    draft: {
      revision: whole(body.revision, 0, 1000000, 0),
      design,
      enquiryId: text(body.enquiryId, 64) || null,
      customerName,
      phone: text(body.phone, 24),
      area: text(body.area, 120),
      channel: channel as QuoteDraft['channel'],
      title: text(body.title, 160),
      rooms: whole(body.rooms, 1, 999, 1),
      items,
      deliveryMinor: whole(body.deliveryMinor, 0, 100_000_000_00, 0),
      depositPct: whole(body.depositPct, 0, 100, 50),
      leadDays: whole(body.leadDays, 0, 365, 7),
      validUntil,
      note: text(body.note, 1000),
    },
  };
}

function failed(where: string, error: unknown) {
  if (error instanceof QuoteLocked) return Response.json({ error: error.message }, { status: 409 });
  console.error(`[admin/quotes ${where}]`, error instanceof Error ? error.message : error);
  const { status, message } = dbError(error);
  return Response.json({ error: message }, { status });
}

export async function GET(request: Request) {
  try {
    const id = new URL(request.url).searchParams.get('history');
    if (id) return Response.json({ history: await quoteHistory(id) }, { headers: noStore });
    return Response.json({ quotes: await listQuotes(), today: lagosToday() }, { headers: noStore });
  } catch (error) { return failed('GET', error); }
}

export async function POST(request: Request) {
  const read = await readDraft(request);
  if (typeof read === 'string') return Response.json({ error: read }, { status: 400 });
  try {
    const quote = await saveQuote(read.draft);
    return Response.json({ quote }, { status: 201, headers: noStore });
  } catch (error) { return failed('POST', error); }
}

export async function PUT(request: Request) {
  const read = await readDraft(request);
  if (typeof read === 'string') return Response.json({ error: read }, { status: 400 });
  if (!read.id) return Response.json({ error: 'Which quote?' }, { status: 400 });
  try {
    const quote = await saveQuote(read.draft, read.id);
    if (!quote) return Response.json({ error: 'That quote is not here any more.' }, { status: 404 });
    return Response.json({ quote }, { headers: noStore });
  } catch (error) { return failed('PUT', error); }
}

/** { id, action: 'sent' | 'declined' | 'accept' } */
export async function PATCH(request: Request) {
  let input: unknown;
  try { input = await request.json(); } catch { return Response.json({ error: 'Send a change.' }, { status: 400 }); }
  const body = record(input);
  const id = text(body.id, 64);
  const action = text(body.action, 16);
  if (!id) return Response.json({ error: 'Which quote?' }, { status: 400 });

  try {
    if (action === 'sent') return Response.json({ quote: await markSent(id) }, { headers: noStore });
    if (action === 'declined') return Response.json({ quote: await markDeclined(id) }, { headers: noStore });
    if (action === 'accept') {
      const result = await acceptQuote(id, 'shop', Number(body.revision), text(body.optionId, 64));
      if (!result.ok) {
        const why = { changed: 'This quote changed. Reload it before accepting.', design: 'Choose a complete design and confirm the measurements before accepting. Resolve any requested changes first.', missing: 'That quote is not here any more.', declined: 'This quote was declined.', expired: 'This quote has expired.', empty: 'This quote has no lines.' };
        return Response.json({ error: why[result.reason] }, { status: 409 });
      }
      return Response.json({ quote: result.quote, orderReference: result.orderReference }, { headers: noStore });
    }
    return Response.json({ error: `Unknown action: ${action}` }, { status: 400 });
  } catch (error) { return failed('PATCH', error); }
}
