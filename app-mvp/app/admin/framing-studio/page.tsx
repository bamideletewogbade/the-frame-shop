'use client';

import { useEffect, useState } from 'react';
import { ExternalLink } from '@/lib/icons';
import { AdminShell } from '@/components/admin-shell';
import { FramingTabs } from '@/components/admin-framing-tabs';
import type { Settings } from '@/data/settings';
import { fetchSettings, saveSettings } from '@/lib/admin-client';
import { finishColor, shopPriceList, type CustomPricing } from '@/data/custom-frame';
import { SizeTable, draftSizes, sizeProblem, sizesFromDraft, type SizeDraft } from '@/components/admin-size-table';

type CustomDraft = {
  studioTitle: string; studioIntro: string; allowSpacePreview: boolean; enabled: boolean;
  finishes: Array<{ id: string; name: string; color: string; rate: string }>; print: string; minimum: string; leadDays: string;
  mode: 'table' | 'area'; sizes: SizeDraft[]; samePrice: boolean; ownOff: string;
};

const naira = (minor: number) => String(minor / 100);
const kobo = (typed: string) => Math.max(0, Math.round(Number(typed) * 100) || 0);

export default function FramingStudio() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [custom, setCustom] = useState<CustomDraft | null>(null);
  const [saving, setSaving] = useState('');
  const [saved, setSaved] = useState('');
  const [error, setError] = useState('');
  function adopt(next: Settings) {
    setSettings(next);
    setCustom({
      studioTitle: next.custom.studioTitle ?? "The framing studio",
      studioIntro: next.custom.studioIntro ?? "",
      allowSpacePreview: next.custom.allowSpacePreview !== false,
      enabled: next.custom.enabled,
      finishes: next.custom.finishes.map((finish) => ({ id: finish.id, name: finish.name, color: finishColor(finish), rate: naira(finish.rateMinor) })),
      print: naira(next.custom.printRateMinor),
      minimum: naira(next.custom.minimumMinor),
      leadDays: String(next.custom.leadDays),
      mode: next.custom.mode,
      ...(({ rows, samePrice }) => ({ sizes: rows, samePrice }))(draftSizes(next.custom.sizes)),
      ownOff: String(next.custom.ownArtworkOffPct || ''),
    });
  }
  useEffect(() => {
    fetchSettings(false).then(({ settings }) => adopt(settings)).catch((e: Error) => setError(e.message));
  }, []);
  async function save(_section: string) {
    if (saving) return;
    setSaving('custom'); setSaved(''); setError('');
    try {
      const value = customPricing();
      const problem = sizeProblem(custom!.sizes, value.finishes, custom!.samePrice);
      if (problem) throw new Error(problem);
      const ownOff = custom!.ownOff.trim() ? Number(custom!.ownOff) : 0;
      if (!Number.isFinite(ownOff) || ownOff < 0 || ownOff > 90) throw new Error('The own-artwork discount must be between 0 and 90 percent.');
      if (!custom!.leadDays.trim() || !Number.isFinite(Number(custom!.leadDays))) throw new Error('Enter a production time in working days.');
      if (Number(custom!.leadDays) < 1 || Number(custom!.leadDays) > 90) throw new Error('Production time must be between 1 and 90 working days.');
      adopt(await saveSettings('custom', value)); setSaved('custom');
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save studio settings.'); }
    finally { setSaving(''); }
  }
  if (!settings || !custom) return <AdminShell current="/admin/framing-studio" title="Custom framing"><FramingTabs current="prices" />{error ? <p role="alert">{error}</p> : 'Loading…'}</AdminShell>;
  const customDraft = custom;
  function customPricing(): CustomPricing {
    return {
      ...settings!.custom,
      studioTitle: customDraft.studioTitle,
      studioIntro: customDraft.studioIntro,
      allowSpacePreview: customDraft.allowSpacePreview,
      enabled: customDraft.enabled,
      finishes: customDraft.finishes.map((finish) => ({ id: finish.id, name: finish.name.trim(), color: finish.color, rateMinor: kobo(finish.rate) })),
      printRateMinor: kobo(customDraft.print),
      minimumMinor: kobo(customDraft.minimum),
      leadDays: Math.max(1, Math.round(Number(customDraft.leadDays) || settings!.custom.leadDays)),
      // Always the price list: the colour rates that pricing by area needs are not edited here.
      mode: 'table',
      sizes: sizesFromDraft(customDraft.sizes, customDraft.finishes, customDraft.samePrice),
      ownArtworkOffPct: Math.round(Number(customDraft.ownOff) || 0),
    };
  }
  const setSizes = (sizes: SizeDraft[]) => setCustom((current) => current && ({ ...current, sizes }));
  const setSamePrice = (same: boolean) => setCustom((current) => {
    if (!current) return current;
    // Switching keeps every price: one price spreads to every finish, and
    // back the other way the dearest finish becomes the single price.
    const sizes = current.sizes.map((row) => {
      if (same) {
        const typed = current.finishes.map((finish) => row.prices[finish.id]).filter(Boolean);
        return { ...row, prices: { ...row.prices, all: row.prices.all || typed[typed.length - 1] || '' } };
      }
      return { ...row, prices: { ...Object.fromEntries(current.finishes.map((finish) => [finish.id, row.prices[finish.id] || row.prices.all || ''])), all: row.prices.all } };
    });
    return { ...current, samePrice: same, sizes };
  });
  const loadShopList = () => {
    if (custom.sizes.length && !window.confirm('Replace the sizes and prices below with the shop price list? Nothing changes on the website until you save.')) return;
    const { rows, samePrice } = draftSizes(shopPriceList(custom.finishes.map((finish) => finish.id)));
    setCustom((current) => current && ({ ...current, mode: 'table', sizes: rows, samePrice }));
  };

  return <AdminShell current="/admin/framing-studio" title="Custom framing" lead="The price of every frame size, and the pictures customers can choose to frame.">
    <FramingTabs current="prices" />
    <p><a className="st-preview-link" href="/custom" target="_blank" rel="noreferrer">See the custom framing page <ExternalLink size={14} aria-hidden="true" /></a></p>
    {error ? <p className="ad-fail" role="alert">{error}</p> : null}
      {/*
        The page heading, introduction, on/off switch and frame colours are not
        edited here for now: they keep their saved values (the defaults), so the
        screen is only the price list and the workshop time. The pricing mode
        is fixed to the price list for the same reason; pricing by area needs
        per-colour rates, which lived in the colours section.
      */}
      <div className="ad-panel">
        <header>
          <h2>Sizes &amp; prices</h2>
          <small>{custom.sizes.length} size{custom.sizes.length === 1 ? '' : 's'} · tap one to change it</small>
        </header>
        <SizeTable rows={custom.sizes} finishes={custom.finishes} samePrice={custom.samePrice}
          onRows={setSizes} onSamePrice={setSamePrice} onLoadShopList={loadShopList} />
      </div>
      <div className="ad-panel">
        <header><h2>Production</h2><small>Workshop time shown to customers</small></header>
        <div className="row no-grid">
          <label>Working days to make<input className="ad-input" value={custom.leadDays} inputMode="numeric" onChange={(e) => setCustom({ ...custom, leadDays: e.target.value })} /></label>
        </div>
        <div className="row st-foot">

          <button type="button" className="ad-btn ad-btn-primary" onClick={() => save('custom')} disabled={Boolean(saving)}>
            {saving === 'custom' ? 'Saving...' : 'Save studio settings'}
          </button>
        </div>
        {saved === 'custom' ? <p className="row muted" role="status">Saved. The studio uses these settings now.</p> : null}
      </div>

  </AdminShell>;
}
