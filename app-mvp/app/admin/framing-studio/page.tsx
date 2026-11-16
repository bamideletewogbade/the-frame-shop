'use client';

import { useEffect, useState } from 'react';
import { ExternalLink, Plus, Trash2, Truck } from '@/lib/icons';
import { AdminShell } from '@/components/admin-shell';
import { money } from '@/data/catalogue';
import type { Settings } from '@/data/settings';
import { fetchSettings, saveSettings } from '@/lib/admin-client';
import { CUSTOM_SPACE_PREVIEW_ENABLED } from '@/lib/features';
import { finishColor, priceCustom, shopPriceList, tableFromRates, offeredSizes, type CustomPricing } from '@/data/custom-frame';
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
      const table = value.mode === 'table';
      if (!value.finishes.length || value.finishes.some((f) => !f.name)) throw new Error('Add at least one finish, and give every finish a name.');
      if (!table && value.finishes.some((f) => f.rateMinor <= 0)) throw new Error('Pricing by area needs a rate per square inch for every finish.');
      if (table) {
        const problem = sizeProblem(custom!.sizes, value.finishes, custom!.samePrice);
        if (problem) throw new Error(problem);
      }
      const ownOff = custom!.ownOff.trim() ? Number(custom!.ownOff) : 0;
      if (!Number.isFinite(ownOff) || ownOff < 0 || ownOff > 90) throw new Error('The own-artwork discount must be between 0 and 90 percent.');
      if ([custom!.leadDays, ...(table ? [] : [custom!.print, custom!.minimum, ...custom!.finishes.map((f) => f.rate)])].some((v) => !v.trim() || !Number.isFinite(Number(v)) || Number(v) < 0)) throw new Error('Enter valid prices and a production time.');
      if (Number(custom!.leadDays) < 1 || Number(custom!.leadDays) > 90) throw new Error('Production time must be between 1 and 90 working days.');
      adopt(await saveSettings('custom', value)); setSaved('custom');
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save studio settings.'); }
    finally { setSaving(''); }
  }
  if (!settings || !custom) return <AdminShell current="/admin/framing-studio" title="Framing studio">{error ? <p role="alert">{error}</p> : 'Loading…'}</AdminShell>;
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
      mode: customDraft.mode,
      sizes: sizesFromDraft(customDraft.sizes, customDraft.finishes, customDraft.samePrice),
      ownArtworkOffPct: Math.round(Number(customDraft.ownOff) || 0),
    };
  }
  const setFinish = (id: string, patch: Partial<CustomDraft['finishes'][number]>) =>
    setCustom((current) => current && ({ ...current, finishes: current.finishes.map((finish) => finish.id === id ? { ...finish, ...patch } : finish) }));
  // A worked example, so a rate per square inch turns into a number she recognises.
  const example = (() => {
    const pricing = customPricing();
    const first = pricing.finishes.find((finish) => finish.name && finish.rateMinor > 0);
    if (!first) return null;
    const result = priceCustom({ ...pricing, mode: 'area', finishes: [first] }, { width: 24, height: 36, finishId: first.id, print: true, qty: 1 });
    return result.ok ? `24 x 36 in, printed, in ${first.name}: ${money(result.unitMinor)}` : null;
  })();
  const table = custom.mode === 'table';
  // What the customer sees on the size buttons, in the first finish, smallest first.
  const shelf = (() => {
    if (!table || sizeProblem(custom.sizes, custom.finishes, custom.samePrice)) return [];
    const pricing = customPricing();
    return offeredSizes(pricing).map(([width, height]) => {
      const priced = pricing.finishes.map((finish) => priceCustom(pricing, { width, height, finishId: finish.id, print: true, qty: 1 }))
        .filter((result) => result.ok).map((result) => (result.ok ? result.unitMinor : 0));
      const row = pricing.sizes.find((size) => size.width === width && size.height === height);
      return { label: `${width} × ${height}"`, from: priced.length ? Math.min(...priced) : 0, van: row?.carrier === 'van', canvas: row?.canvasMinor ?? 0 };
    });
  })();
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
  const startFromRates = () => {
    if (custom.sizes.length && !window.confirm('Replace the current price list with prices worked out from the per square inch rates?')) return;
    const { rows, samePrice } = draftSizes(tableFromRates({ ...customPricing(), mode: 'area' }));
    setCustom((current) => current && ({ ...current, sizes: rows, samePrice }));
  };

  return <AdminShell current="/admin/framing-studio" title="Framing studio" lead="Set up custom framing: page content, finishes, prices and production time.">
    <p><a className="st-preview-link" href="/custom" target="_blank" rel="noreferrer">Preview the customer studio <ExternalLink size={14} aria-hidden="true" /></a></p>
    {error ? <p className="ad-fail" role="alert">{error}</p> : null}
      <div className="ad-panel">
        <header>
          <h2>Studio setup</h2>
          <small>{custom.enabled ? 'Priced instantly on the website' : 'Off: customers are sent to WhatsApp'}</small>
        </header>
        <div className="row st-caps">
          <label className={custom.enabled ? 'st-cap is-on' : 'st-cap'}>
            <input type="checkbox" checked={custom.enabled} onChange={(e) => setCustom({ ...custom, enabled: e.target.checked })} />
            <span><b>Price custom frames on the website</b><small>{table ? 'From your price list, size by size.' : 'Size × finish rate, plus printing. Rounded up to the nearest ₦500.'}</small></span>
          </label>
        </div>
        <div className="row no-grid">
          <label>Studio heading<input className="ad-input" maxLength={80} value={custom.studioTitle} onChange={(e) => setCustom({ ...custom, studioTitle: e.target.value })} /></label>
          <label className="no-wide">Studio introduction<textarea className="ad-input" maxLength={300} value={custom.studioIntro} onChange={(e) => setCustom({ ...custom, studioIntro: e.target.value })} /></label>
          {CUSTOM_SPACE_PREVIEW_ENABLED ? <><label><input type="checkbox" checked={custom.allowSpacePreview} onChange={(e) => setCustom({ ...custom, allowSpacePreview: e.target.checked })} /> Allow customers to preview pieces in their own space</label>
          <p className="muted">Choose which store pieces appear using “Offer space preview” in the product editor. Use clean artwork or transparent decor cutouts. Only available, priced products appear.</p>
          <a href="/admin/products">Manage store pieces</a></> : null}
        </div>
      </div>
      <div className="ad-panel">
        <header><h2>Frame finishes</h2><small>{table ? 'Choose names and preview colours. Prices are set per size below.' : 'Choose names, preview colours and framing rates'}</small></header>
        {custom.finishes.map((finish) => (
          <div className={table ? 'row st-finish is-table' : 'row st-finish'} key={finish.id}>
            <label>Finish<input className="ad-input" value={finish.name} placeholder="Slim black" onChange={(e) => setFinish(finish.id, { name: e.target.value })} /></label>
            <label>Colour<input type="color" aria-label={`${finish.name || 'Frame'} preview colour`} value={finish.color} onChange={(e) => setFinish(finish.id, { color: e.target.value })} /></label>
            {table ? null : <label>₦ per square inch<input className="ad-input" value={finish.rate} inputMode="decimal" placeholder="32" onChange={(e) => setFinish(finish.id, { rate: e.target.value })} /></label>}
            <button type="button" className="ad-btn" aria-label={`Remove ${finish.name || 'this finish'}`}
              onClick={() => setCustom({ ...custom, finishes: custom.finishes.filter((entry) => entry.id !== finish.id) })}><Trash2 size={14} /></button>
          </div>
        ))}
        <div className="row">
          <button type="button" className="ad-btn" onClick={() => setCustom({ ...custom, finishes: [...custom.finishes, { id: `f${Date.now().toString(36)}`, name: '', color: '#1C1A17', rate: '' }] })}>
            <Plus size={14} style={{ verticalAlign: -2 }} /> Add a finish
          </button>
        </div>
      </div>
      <div className="ad-panel">
        <header>
          <h2>Sizes &amp; prices</h2>
          <small>{table ? `${custom.sizes.length} size${custom.sizes.length === 1 ? '' : 's'} on the price list` : 'Calculated from the rate per square inch'}</small>
        </header>
        <div className="row st-caps" role="radiogroup" aria-label="How custom frames are priced">
          <label className={table ? 'st-cap is-on' : 'st-cap'}>
            <input type="radio" name="price-mode" checked={table} onChange={() => setCustom({ ...custom, mode: 'table' })} />
            <span><b>Price list</b><small>A set price for each size, the way your price list reads. A size in between is priced as the next size up.</small></span>
          </label>
          <label className={!table ? 'st-cap is-on' : 'st-cap'}>
            <input type="radio" name="price-mode" checked={!table} onChange={() => setCustom({ ...custom, mode: 'area' })} />
            <span><b>By area</b><small>Width × height × the finish rate, plus printing. Any size, priced instantly.</small></span>
          </label>
        </div>
        {table ? (
          <>
            <SizeTable rows={custom.sizes} finishes={custom.finishes} samePrice={custom.samePrice}
              onRows={setSizes} onSamePrice={setSamePrice} onStartFromRates={startFromRates} onLoadShopList={loadShopList} />
            <div className="row no-grid">
              <label>Own artwork, % off<input className="ad-input" value={custom.ownOff} inputMode="numeric" placeholder="0"
                onChange={(e) => setCustom({ ...custom, ownOff: e.target.value.replace(/[^\d]/g, '') })} /></label>
              <p className="no-wide">List prices include printing. When a customer brings a print, canvas or certificate for us to frame, this much comes off. Leave it empty to charge the list price.</p>
            </div>
            {shelf.length ? (
              <div className="row sz-shelf" aria-label="What customers see">
                <small>What customers see{shelf.some((item) => item.canvas) ? ' · Canvas print only is offered at the sizes with a canvas price' : ''}</small>
                <ul>
                  {shelf.map((item) => (
                    <li key={item.label}>
                      <b>{item.label}</b>
                      <span>{item.from ? `from ${money(item.from)}` : 'not priced'}</span>
                      {item.canvas ? <span>Canvas {money(item.canvas)}</span> : null}
                      {item.van ? <em><Truck size={12} aria-hidden="true" /> Van</em> : null}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </>
        ) : null}
      </div>
      <div className="ad-panel">
        <header><h2>{table ? 'Production' : 'Pricing & production'}</h2><small>{table ? 'Workshop time shown to customers' : 'Printing costs, minimum order value and workshop time'}</small></header>
        <div className="row no-grid">
          {table ? null : <>
          <label>Printing, ₦ per square inch<input className="ad-input" value={custom.print} inputMode="decimal" onChange={(e) => setCustom({ ...custom, print: e.target.value })} /></label>
          <label>Smallest job, ₦<input className="ad-input" value={custom.minimum} inputMode="numeric" onChange={(e) => setCustom({ ...custom, minimum: e.target.value })} /></label>
          </>}
          <label>Working days to make<input className="ad-input" value={custom.leadDays} inputMode="numeric" onChange={(e) => setCustom({ ...custom, leadDays: e.target.value })} /></label>
        </div>
        {example && !table ? <p className="row muted st-note">Example: {example}</p> : null}
        <div className="row st-foot">

          <button type="button" className="ad-btn ad-btn-primary" onClick={() => save('custom')} disabled={Boolean(saving)}>
            {saving === 'custom' ? 'Saving...' : 'Save studio settings'}
          </button>
        </div>
        {saved === 'custom' ? <p className="row muted" role="status">Saved. The studio uses these settings now.</p> : null}
      </div>

  </AdminShell>;
}
