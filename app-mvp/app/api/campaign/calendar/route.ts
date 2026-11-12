import { getSettings } from '@/lib/settings';
import { campaignPhase, campaignTime } from '@/data/campaign';
const escape = (s: string) => s.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
const stamp = (n: number) => new Date(n).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
export async function GET() {
  const { campaign: c } = await getSettings();
  if (!['teaser', 'live'].includes(campaignPhase(c))) return new Response('No scheduled launch is available.', { status: 404 });
  const start = campaignTime(c.startsAt);
  const body = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//The Frame Shop//Collection//EN', 'BEGIN:VEVENT', `UID:collection-${stamp(start)}@theframeshop`, `DTSTAMP:${stamp(Date.now())}`, `DTSTART:${stamp(start)}`, `DTEND:${stamp(start + 3600000)}`, `SUMMARY:${escape(c.title)} launch`, `DESCRIPTION:${escape(c.description)}`, 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
  return new Response(body, { headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'attachment; filename="frame-shop-launch.ics"', 'Cache-Control': 'no-store' } });
}
