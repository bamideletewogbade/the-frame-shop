'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { campaignDate, campaignPhase, campaignTime, type Campaign } from '@/data/campaign';
import { Artwork } from '@/components/artwork';

/** Refresh open pages at schedule boundaries and after admin edits. */
export function CampaignSync({ revision }: { revision: string }) {
  const router = useRouter();
  useEffect(() => {
    let checking = false;
    const refresh = async () => {
      if (document.visibilityState !== 'visible' || checking) return;
      checking = true;
      try {
        const response = await fetch('/api/campaign/state', { cache: 'no-store' });
        if (response.ok && (await response.json()).revision !== revision) router.refresh();
      } catch { /* A connection interruption should not interrupt shopping. */ }
      finally { checking = false; }
    };
    const timer = window.setInterval(refresh, 30_000);
    document.addEventListener('visibilitychange', refresh);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', refresh); };
  }, [router, revision]);
  return null;
}

export function CampaignBanner({ campaign: c, now }: { campaign: Campaign; now: number }) {
  const [dismissed, dismiss] = useState('');
  const phase = campaignPhase(c, now);
  const key = `${c.title}-${c.startsAt}-${phase}`;
  if (!c.bannerEnabled || !['teaser', 'live'].includes(phase) || dismissed === key) return null;
  return <aside className="campaign-banner" aria-label="Collection announcement">
    <a href="/collection"><span>{c.bannerText}</span><strong>{phase === 'teaser' ? `Launching ${new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'Africa/Lagos' }).format(new Date(campaignTime(c.startsAt)))}` : 'Explore the collection'} <span aria-hidden="true">↗</span></strong></a>
    <button type="button" aria-label="Dismiss announcement" onClick={() => dismiss(key)}>×</button>
  </aside>;
}

export function CampaignFeature({ campaign: c, now, full = false, preview = false }: { campaign: Campaign; now: number; full?: boolean; preview?: boolean }) {
  const phase = campaignPhase({ ...c, enabled: preview || c.enabled }, now);
  if (!preview && !['teaser', 'live'].includes(phase)) return null;
  const teaser = phase !== 'live';
  const date = validDate(c.startsAt) ? campaignDate(c.startsAt) : 'Choose a launch date';
  return <section className={`campaign-feature ${c.image ? 'has-poster' : ''}`} aria-label={c.title}>
    <div className="campaign-copy">
      <span className="campaign-kicker">{c.eyebrow}</span>
      {full ? <h1>{c.title}</h1> : <h2>{c.title}</h2>}
      <p>{c.description}</p>
      <div className="campaign-date"><span>{teaser ? 'Save the date' : 'The collection is open'}</span><strong>{teaser ? `${date} WAT` : c.endsAt ? `Until ${campaignDate(c.endsAt)} WAT` : 'Find your next favourite piece'}</strong></div>
      {!preview && <a className="campaign-cta" href={full ? '#collection-pieces' : '/collection'}>{teaser ? 'Discover what’s coming' : 'Explore the collection'} <span aria-hidden="true">↗</span></a>}
      {!preview && teaser && full && <a className="campaign-secondary" href="/api/campaign/calendar">Add launch to calendar</a>}
    </div>
    {c.image ? <div className="campaign-poster"><Artwork src={c.image} alt={c.imageAlt} fit="whole" /></div> : <div className="campaign-art" aria-hidden="true"><span>THE FRAME SHOP</span><i>Make room<br />for beautiful.</i><span>ART · HOME · EVERYDAY JOY</span></div>}
  </section>;
}
function validDate(s: string) { return Number.isFinite(campaignTime(s)); }
