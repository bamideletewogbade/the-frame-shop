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
import {
  CAPABILITIES, DEFAULT_SETTINGS, type Assistant, type Business, type Capability, type Settings, type Zone,
} from '@/data/settings';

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
      business: cleanBusiness(stored.business ?? {}),
      zones: cleanZones(stored.zones ?? []),
      assistant: cleanAssistant(stored.assistant ?? {}),
    };
    cache = { at: Date.now(), value };
    return value;
  } catch (error) {
    console.error('[settings] read failed, using', cache ? 'the last good copy' : 'the defaults', error instanceof Error ? error.message : error);
    return cache?.value ?? DEFAULT_SETTINGS;
  }
}

export async function saveSetting(key: Key, raw: unknown): Promise<Settings> {
  const value = key === 'business' ? cleanBusiness(raw) : key === 'zones' ? cleanZones(raw) : cleanAssistant(raw);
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
    bankName: text(input.bankName, 60),
    accountName: text(input.accountName, 80),
    accountNumber: text(input.accountNumber, 20).replace(/[^\d]/g, ''),
    nairaPerDollar: Number.isFinite(rate) && rate >= 1 && rate <= 100_000 ? Math.round(rate) : base.nairaPerDollar,
  };
}

function cleanZones(raw: unknown): Zone[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 40).map((entry, index) => {
    const input = record(entry);
    const fee = Math.round(Number(input.feeMinor));
    return {
      id: text(input.id, 40) || `z${index + 1}`,
      name: text(input.name, 60),
      places: text(input.places, 400),
      feeMinor: Number.isFinite(fee) && fee >= 0 && fee <= 10_000_000_00 ? fee : 0,
      days: text(input.days, 60),
    };
  }).filter((zone) => zone.name);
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
