import { getSettings } from '@/lib/settings';
import { campaignRevision } from '@/lib/campaign-revision';
export async function GET() {
  const { campaign } = await getSettings();
  return Response.json({ revision: await campaignRevision(campaign, Date.now()) }, { headers: { 'Cache-Control': 'no-store' } });
}
