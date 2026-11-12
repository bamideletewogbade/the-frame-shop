export type Campaign = {
  enabled: boolean; bannerEnabled: boolean; title: string; eyebrow: string;
  description: string; bannerText: string; image: string; imageAlt: string;
  announceAt: string; startsAt: string; endsAt: string; productIds: string[];
};

// A prepared draft, never a promotion published without the shop's decision.
export const DEFAULT_CAMPAIGN: Campaign = {
  enabled: false, bannerEnabled: true, title: 'The December Art Collection',
  eyebrow: 'A new season for your walls',
  description: 'Make room for something beautiful. Explore wall art chosen to bring warmth, character and a fresh perspective to your home.',
  bannerText: 'The December Art Collection', image: 'december-collection-launch.jpg',
  imageAlt: 'The Frame Shop December Art Collection announcement: a woman holding a newspaper showing the launch date, November 16.',
  announceAt: '2026-11-12T09:00', startsAt: '2026-11-16T09:00', endsAt: '', productIds: [],
};

/** Admin times are always Lagos wall time, regardless of the device timezone. */
export function campaignTime(value: string) { return Date.parse(`${value}:00+01:00`); }
export function validCampaignDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return false;
  const n = Date.parse(`${value}:00Z`);
  return Number.isFinite(n) && new Date(n).toISOString().slice(0, 16) === value;
}
export function campaignPhase(c: Campaign, now = Date.now()): 'off' | 'scheduled' | 'teaser' | 'live' | 'ended' {
  if (!c.enabled) return 'off';
  if (now < campaignTime(c.announceAt)) return 'scheduled';
  if (c.endsAt && now >= campaignTime(c.endsAt)) return 'ended';
  return now < campaignTime(c.startsAt) ? 'teaser' : 'live';
}
export function campaignDate(value: string) {
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Lagos' }).format(new Date(campaignTime(value)));
}
export function cleanCampaign(raw: unknown): Campaign {
  const x = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  const text = (key: string, limit: number, fallback: string) => typeof x[key] === 'string' ? (x[key] as string).trim().slice(0, limit) : fallback;
  const date = (key: string, fallback: string) => typeof x[key] === 'string' && validCampaignDate(x[key] as string) ? x[key] as string : fallback;
  const image = text('image', 200, '');
  return {
    enabled: x.enabled === true, bannerEnabled: x.bannerEnabled !== false,
    title: text('title', 100, DEFAULT_CAMPAIGN.title), eyebrow: text('eyebrow', 80, DEFAULT_CAMPAIGN.eyebrow),
    description: text('description', 600, DEFAULT_CAMPAIGN.description), bannerText: text('bannerText', 120, DEFAULT_CAMPAIGN.bannerText),
    image: /^(?:\/api\/images\/[a-z0-9-]{8,64}|[a-z0-9][a-z0-9._-]{0,80}\.(?:jpe?g|png|webp))$/i.test(image) ? image : '',
    imageAlt: text('imageAlt', 200, ''), announceAt: date('announceAt', DEFAULT_CAMPAIGN.announceAt),
    startsAt: date('startsAt', DEFAULT_CAMPAIGN.startsAt), endsAt: date('endsAt', ''),
    productIds: Array.isArray(x.productIds) ? [...new Set(x.productIds.filter((id): id is string => typeof id === 'string' && /^[a-z0-9-]{1,80}$/i.test(id)))].slice(0, 100) : [],
  };
}
export function campaignError(raw: unknown): string | null {
  const c = cleanCampaign(raw);
  const x = (raw ?? {}) as Record<string, unknown>;
  if (!c.title || !c.bannerText) return 'Add a collection title and banner text.';
  if (!validCampaignDate(String(x.announceAt)) || !validCampaignDate(String(x.startsAt)) || (x.endsAt && !validCampaignDate(String(x.endsAt)))) return 'Enter valid announcement and launch dates. The end date is optional.';
  if (campaignTime(c.announceAt) > campaignTime(c.startsAt)) return 'The announcement must start on or before the launch.';
  if (c.endsAt && campaignTime(c.endsAt) <= campaignTime(c.startsAt)) return 'The end must be after the launch.';
  if (x.image && c.image !== x.image) return 'Upload a valid campaign image.';
  if (c.image && !c.imageAlt) return 'Describe the poster for customers using a screen reader.';
  return null;
}
