import { campaignPhase, type Campaign } from '@/data/campaign';
export async function campaignRevision(campaign: Campaign, now: number) {
  const bytes = new TextEncoder().encode(JSON.stringify([campaign, campaignPhase(campaign, now)]));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}
