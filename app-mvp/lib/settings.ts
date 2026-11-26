/**
 * Reading and writing the shop's settings.
 *
 * SERVER ONLY. The back office reaches this through /api/admin/settings.
 *
 * CACHED FOR A FEW SECONDS PER ISOLATE, like the catalogue, because the
 * assistant reads the settings on every message and a round trip to Neon
 * each time is latency a customer waits through. A save clears the cache in
 * the isolate that made it; others catch up within the TTL.
 *
 * NEVER FAILS A CUSTOMER. If the table cannot be read, the defaults are used,
 * which are what the shop did before this existed.
 *
 * EVERY VALUE IS CHECKED ON THE WAY IN by `clean`, one function per group, so
 * whatever is stored is always a complete, valid group. Readers never have to
 * guess whether a field is there.
 */

import { db } from '@/lib/db';
import { cleanCampaign, DEFAULT_CAMPAIGN } from '@/data/campaign';
import {
  CAPABILITIES, DEFAULT_SETTINGS, type Assistant, type Business, type Capability, type Delivery, type Settings, type Zone,
} from '@/data/settings';
import { framingDeliveryMethods, deliveryMethodsProblem, shopPriceList, type CustomPricing } from '@/data/custom-frame';

type Row = Record<string, unknown>;
type Key = keyof Settings;

const TTL_MS = 15_000;
let cache: { at: number; value: Settings } | null = null;

export async function getSettings(): Promise<Settings> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.value;
  try {
    const rows = await db()`select key, value from shop_settings` as Row[];
    const stored = Object.fromEntries(rows.map((row) => [String(row.key), row.value]));
    // Cleaned on the way out as well: a value written by an older version of
    // this file is brought up to the current shape, with defaults for anything new.
    const value: Settings = {
      campaign: cleanCampaign(stored.campaign ?? DEFAULT_CAMPAIGN),
      business: cleanBusiness(stored.business ?? {}),
      zones: cleanZones(stored.zones ?? []),
      delivery: cleanDelivery(stored.delivery ?? {}),
      assistant: cleanAssistant(stored.assistant ?? {}),
      custom: cleanCustom(stored.custom ?? DEFAULT_SETTINGS.custom),
    };
    cache = { at: Date.now(), value };
    return value;
  } catch (error) {
    console.error('[settings] read failed, using', cache ? 'the last good copy' : 'the defaults', error instanceof Error ? error.message : error);
    return cache?.value ?? DEFAULT_SETTINGS;
  }
}

export async function saveSetting(key: Key, raw: unknown): Promise<Settings> {
  const value = key === 'business' ? cleanBusiness(raw)
    : key === 'campaign' ? cleanCampaign(raw)
    : key === 'zones' ? cleanZones(raw)
    : key === 'delivery' ? cleanDelivery(raw)
    : key === 'custom' ? cleanCustom(raw)
    : cleanAssistant(raw);
  await db()`
    insert into shop_settings (key, value, updated_at) values (${key}, ${JSON.stringify(value)}::jsonb, now())
    on conflict (key) do update set value = excluded.value, updated_at = now()
  `;
  cache = null;
  return getSettings();
}

/* ---- checking what came in ---------------------------------------------- */

const record = (value: unknown) => (value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {});
const text = (value: unknown, max: number, fallback = '') => (typeof value === 'string' ? value.trim().slice(0, max) : fallback);

/**
 * Only a Google address is kept, so a pasted link cannot send customers
 * somewhere else from a printed card. "g.page/r/..." without https is fixed up.
 */
function googleLink(typed: string) {
  if (!typed) return '';
  try {
    const url = new URL(/^https?:\/\//i.test(typed) ? typed : `https://${typed}`);
    const host = url.hostname.toLowerCase();
    const google = host === 'g.page' || host === 'goo.gl' || host.endsWith('.goo.gl') || host === 'google.com' || host.endsWith('.google.com');
    return google ? url.toString().replace(/^http:/, 'https:') : '';
  } catch {
    return '';
  }
}

function cleanBusiness(raw: unknown): Business {
  const input = record(raw);
  const base = DEFAULT_SETTINGS.business;
  const digits = text(input.whatsapp, 20, base.whatsapp).replace(/\D/g, '');
  // A Nigerian number typed the local way, 0816..., becomes 234816... because
  // that is the only form a wa.me link accepts.
  const whatsapp = digits.startsWith('0') && digits.length === 11 ? `234${digits.slice(1)}` : digits;
  const rate = Number(input.nairaPerDollar);
  return {
    name: text(input.name, 80, base.name) || base.name,
    whatsapp: whatsapp.length >= 10 ? whatsapp : base.whatsapp,
    address: text(input.address, 200, base.address),
    hours: text(input.hours, 120),
    googleReviewUrl: googleLink(text(input.googleReviewUrl, 300)),
    nairaPerDollar: Number.isFinite(rate) && rate >= 1 && rate <= 100_000 ? Math.round(rate) : base.nairaPerDollar,
  };
}

function cleanZones(raw: unknown): Zone[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 40).map((entry, index) => {
    const input = record(entry);
    const fee = Math.round(Number(input.feeMinor));
    const van = Math.round(Number(input.vanExtraMinor));
    return {
      id: text(input.id, 40) || `z${index + 1}`,
      name: text(input.name, 60),
      places: text(input.places, 400),
      feeMinor: Number.isFinite(fee) && fee >= 0 && fee <= 10_000_000_00 ? fee : 0,
      vanExtraMinor: Number.isFinite(van) && van >= 0 && van <= 10_000_000_00 ? van : 0,
      days: text(input.days, 60),
    };
  }).filter((zone) => zone.name);
}

/** Whole working days; a range typed backwards is turned round rather than refused. */
function cleanDelivery(raw: unknown): Delivery {
  const input = record(raw);
  const base = DEFAULT_SETTINGS.delivery;
  const day = (value: unknown, fallback: number, max = 60) => {
    const n = Math.round(Number(value));
    return Number.isFinite(n) && n >= 1 && n <= max ? n : fallback;
  };
  const pair = (a: number, b: number) => [Math.min(a, b), Math.max(a, b)];
  const [lagosMin, lagosMax] = pair(day(input.lagosMin, base.lagosMin), day(input.lagosMax, base.lagosMax));
  const [nationwideMin, nationwideMax] = pair(day(input.nationwideMin, base.nationwideMin), day(input.nationwideMax, base.nationwideMax));
  return { lagosMin, lagosMax, nationwideMin, nationwideMax, madeToOrderDays: day(input.madeToOrderDays, base.madeToOrderDays, 180) };
}

/** Rates are kobo per square inch; a bad number falls back to the default rather than pricing at zero. */
function cleanCustom(raw: unknown): CustomPricing {
  const input = record(raw);
  const base = DEFAULT_SETTINGS.custom;
  const int = (value: unknown, min: number, max: number, fallback: number) => {
    const n = Math.round(Number(value));
    return Number.isFinite(n) && n >= min && n <= max ? n : fallback;
  };
  const finishes = Array.isArray(input.finishes)
    ? input.finishes.slice(0, 12).map((entry, index) => {
      const finish = record(entry);
      return {
        id: text(finish.id, 30).replace(/[^a-z0-9-]/gi, '').toLowerCase() || `f${index + 1}`,
        name: text(finish.name, 40),
        color: /^#[0-9a-f]{6}$/i.test(text(finish.color, 7)) ? text(finish.color, 7) : undefined,
        rateMinor: int(finish.rateMinor, 0, 10_000_000, 0),
      };
      // A per-square-inch rate is only needed while pricing by area; on the
      // price list a finish is priced per size instead.
    }).filter((finish) => finish.name && (finish.rateMinor > 0 || input.mode === 'table'))
    : base.finishes;
  const validMethods = !deliveryMethodsProblem({ deliveryMethods: input.deliveryMethods, deliveryMethodsManaged: input.deliveryMethodsManaged });
  const deliveryMethods = framingDeliveryMethods({
    deliveryMethodsManaged: validMethods && input.deliveryMethodsManaged === true,
    deliveryMethods: validMethods && Array.isArray(input.deliveryMethods)
      ? input.deliveryMethods.map(entry => { const method = record(entry); return { id: String(method.id), name: String(method.name).trim(), extraMinor: Number(method.extraMinor), useVanRates: method.useVanRates === true }; }) : [],
  });
  const carrierIds = new Set(deliveryMethods.map(method => method.id));
  const minInches = int(input.minInches, 1, 100, base.minInches);
  const finishIds = new Set((finishes.length ? finishes : base.finishes).map((finish) => finish.id));
  const seen = new Set<string>();
  // A size row keeps prices only for finishes that still exist, is stored
  // short side first, and a duplicate size keeps the first row.
  const sizes = Array.isArray(input.sizes)
    ? input.sizes.slice(0, 40).map((entry, index) => {
      const size = record(entry);
      const a = Math.round(Number(size.width) * 4) / 4;
      const b = Math.round(Number(size.height) * 4) / 4;
      const prices = record(size.framedMinor);
      return {
        id: text(size.id, 30).replace(/[^a-z0-9-]/gi, '').toLowerCase() || `s${index + 1}`,
        width: Math.min(a, b),
        height: Math.max(a, b),
        framedMinor: Object.fromEntries([...finishIds].map((id) => [id, int(prices[id], 0, 10_000_000_00, 0)])),
        canvasMinor: int(size.canvasMinor, 0, 10_000_000_00, 0),
        carrier: carrierIds.has(String(size.carrier)) ? String(size.carrier) : deliveryMethods[0].id,
      };
    }).filter((size) => {
      const key = `${size.width}x${size.height}`;
      if (!(size.width >= 1 && size.height <= 200) || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    // Settings saved before the price list existed carry no sizes: they get
    // the shop's printed list, priced the same in every finish she has.
    : shopPriceList([...finishIds]);
  return {
    enabled: typeof input.enabled === 'boolean' ? input.enabled : base.enabled,
    // Her choice once she has made one; settings from before the choice
    // existed move to the price list, which is how the shop prices.
    mode: input.mode === 'table' || input.mode === 'area' ? input.mode : base.mode,
    sizes,
    deliveryMethods,
    deliveryMethodsManaged: true,
    ownArtworkOffPct: int(input.ownArtworkOffPct, 0, 90, base.ownArtworkOffPct),
    studioTitle: text(input.studioTitle, 80, base.studioTitle) || base.studioTitle,
    studioIntro: text(input.studioIntro, 300, base.studioIntro) || base.studioIntro,
    allowSpacePreview: typeof input.allowSpacePreview === 'boolean' ? input.allowSpacePreview : true,
    finishes: finishes.length ? finishes : base.finishes,
    printRateMinor: int(input.printRateMinor, 0, 10_000_000, base.printRateMinor),
    minimumMinor: int(input.minimumMinor, 0, 10_000_000_00, base.minimumMinor),
    leadDays: int(input.leadDays, 1, 90, base.leadDays),
    minInches,
    maxInches: Math.max(minInches, int(input.maxInches, 1, 200, base.maxInches)),
  };
}

function cleanAssistant(raw: unknown): Assistant {
  const input = record(raw);
  const can = record(input.can);
  const base = DEFAULT_SETTINGS.assistant;
  return {
    enabled: typeof input.enabled === 'boolean' ? input.enabled : base.enabled,
    can: Object.fromEntries(CAPABILITIES.map(({ id }) => [id, typeof can[id] === 'boolean' ? can[id] : base.can[id]])) as Record<Capability, boolean>,
    instructions: text(input.instructions, 1500),
  };
}
