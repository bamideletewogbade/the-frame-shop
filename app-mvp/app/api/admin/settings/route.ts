import { deliveryMethodsProblem } from '@/data/custom-frame';
import { dbError } from '@/lib/db';
import { campaignError } from '@/data/campaign';
import { getSettings, saveSetting } from '@/lib/settings';
import { aiUsage } from '@/lib/ai-log';
import { PRIMARY_MODEL } from '@/lib/openrouter';
import { bachsConfigured, bachsMode } from '@/lib/bachs';

/**
 * The Settings screen. Behind the passcode, like everything under /api/admin.
 *
 *   GET                      the settings, and what the AI has cost
 *   PUT  { key, value }      replace one group: business, zones, assistant or custom (frame rates)
 *
 * One group at a time, whole, because each is edited as a whole on its own
 * part of the screen. Whatever arrives is checked in lib/settings.ts.
 */

const KEYS = new Set(['business', 'zones', 'delivery', 'assistant', 'custom', 'campaign']);
const noStore = { 'cache-control': 'no-store' };

function failed(where: string, error: unknown) {
  console.error(`[admin/settings ${where}]`, error instanceof Error ? error.message : error);
  const { status, message } = dbError(error);
  return Response.json({ error: message }, { status });
}

/** `?usage=0` skips the AI figures, for screens that only need the settings. */
export async function GET(request: Request) {
  try {
    const skip = new URL(request.url).searchParams.get('usage') === '0';
    const [settings, usage] = await Promise.all([getSettings(), skip ? null : aiUsage(PRIMARY_MODEL)]);
    // Whether the gateway key is in place, and which kind. Never the key itself.
    const payments = { configured: bachsConfigured(), mode: bachsMode(), webhook: Boolean(process.env.BACHS_WEBHOOK_SECRET) };
    return Response.json({ settings, usage, payments }, { headers: noStore });
  } catch (error) { return failed('GET', error); }
}

export async function PUT(request: Request) {
  let input: Record<string, unknown>;
  try { input = (await request.json()) as Record<string, unknown>; } catch { return Response.json({ error: 'Send a setting.' }, { status: 400 }); }
  const key = String(input.key ?? '');
  if (!KEYS.has(key)) return Response.json({ error: `Unknown setting: ${key}` }, { status: 400 });
  if (key === 'custom') {
    const error = deliveryMethodsProblem(input.value);
    if (error) return Response.json({ error }, { status: 400 });
  }
  if (key === 'campaign') {
    const error = campaignError(input.value);
    if (error) return Response.json({ error }, { status: 400 });
  }
  try {
    const settings = await saveSetting(key as 'business' | 'zones' | 'delivery' | 'assistant' | 'custom' | 'campaign', input.value);
    return Response.json({ settings }, { headers: noStore });
  } catch (error) { return failed('PUT', error); }
}
