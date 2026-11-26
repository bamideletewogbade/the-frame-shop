'use client';

import { useEffect, useState } from 'react';
import { ExternalLink } from '@/lib/icons';
import { AdminShell } from '@/components/admin-shell';
import { FramingTabs } from '@/components/admin-framing-tabs';
import type { Settings } from '@/data/settings';
import { fetchSettings, saveSettings } from '@/lib/admin-client';
import { money } from '@/data/catalogue';
import { deliveryMethodsProblem, finishColor, framingDeliveryFee, framingDeliveryMethods, shopPriceList, type CustomPricing } from '@/data/custom-frame';
import { SizeTable, draftSizes, sizeProblem, sizesFromDraft, type SizeDraft } from '@/components/admin-size-table';

type MethodDraft = { id: string; name: string; extra: string; useVanRates: boolean };
type CustomDraft = {
  studioTitle: string; studioIntro: string; allowSpacePreview: boolean; enabled: boolean;
  deliveryMethods: MethodDraft[];
  finishes: Array<{ id: string; name: string; color: string; rate: string }>; print: string; minimum: string; leadDays: string;
  mode: 'table' | 'area'; sizes: SizeDraft[]; samePrice: boolean; ownOff: string;
};

const naira = (minor: number) => String(minor / 100);
const kobo = (typed: string) => Math.max(0, Math.round(Number(typed) * 100) || 0);
/** An extra delivery charge as typed: a number of naira from 0 to 1,000,000. */
const extraOk = (typed: string) => typed.trim() !== '' && Number.isFinite(Number(typed)) && Number(typed) >= 0 && Number(typed) <= 1_000_000;

export default function FramingStudio() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [custom, setCustom] = useState<CustomDraft | null>(null);
  const [saving, setSaving] = useState('');
  const [deliveryArea, setDeliveryArea] = useState('');
  const [editingMethod, setEditingMethod] = useState<string | null>(null);
  const [saved, setSaved] = useState('');
  const [error, setError] = useState('');
  function adopt(next: Settings) {
    setSettings(next);
    setCustom({
      studioTitle: next.custom.studioTitle ?? "The framing studio",
      studioIntro: next.custom.studioIntro ?? "",
      allowSpacePreview: next.custom.allowSpacePreview !== false,
      enabled: next.custom.enabled,
      deliveryMethods: framingDeliveryMethods(next.custom).map((method) => ({ id: method.id, name: method.name, extra: naira(method.extraMinor), useVanRates: method.useVanRates === true })),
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
      if (custom!.deliveryMethods.some((method) => !extraOk(method.extra))) throw new Error('Enter an extra delivery charge between ₦0 and ₦1,000,000 for each delivery method.');
      const value = customPricing();
      const problem = sizeProblem(custom!.sizes, value.finishes, custom!.samePrice);
      if (problem) throw new Error(problem);
      const deliveryProblem = deliveryMethodsProblem(value);
      if (deliveryProblem) throw new Error(deliveryProblem);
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
      deliveryMethodsManaged: true,
      deliveryMethods: customDraft.deliveryMethods.map((method) => ({ id: method.id, name: method.name.trim(), extraMinor: kobo(method.extra), useVanRates: method.useVanRates })),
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
  const methods = framingDeliveryMethods(customPricing());
  const selectedZone = settings.zones.find((zone) => zone.id === deliveryArea) ?? settings.zones[0] ?? null;
  const setMethod = (id: string, patch: Partial<MethodDraft>) =>
    setCustom({ ...custom, deliveryMethods: custom.deliveryMethods.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry)) });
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
        <SizeTable rows={custom.sizes} finishes={custom.finishes} samePrice={custom.samePrice} methods={methods}
          onRows={setSizes} onSamePrice={setSamePrice} onLoadShopList={loadShopList} />
      </div>
      <section className="ad-panel sz-methods" aria-labelledby="delivery-methods-heading">
        <header>
          <div><h2 id="delivery-methods-heading">Delivery methods</h2><small>Each size goes out by one of these. Pickup is free.</small></div>
          <button type="button" className="ad-btn" disabled={custom.deliveryMethods.length >= 23}
            onClick={() => {
              const id = `delivery-${crypto.randomUUID().slice(0, 20)}`;
              setCustom({ ...custom, deliveryMethods: [...custom.deliveryMethods, { id, name: '', extra: '0', useVanRates: false }] });
              setEditingMethod(id);
            }}>Add delivery method</button>
        </header>
        <div className="row sz-area-picker">
          {settings.zones.length ? <label>Show fees for
            <select className="ad-input" value={selectedZone?.id ?? ''} onChange={(event) => setDeliveryArea(event.target.value)}>
              {settings.zones.map((zone) => <option key={zone.id} value={zone.id}>{zone.name}</option>)}
            </select></label> : <p className="muted">No area fees set yet.</p>}
          <a href="/admin/settings">Edit area fees</a>
        </div>
        <div className="row sz-method-cards">
          {methods.map((method) => {
            const assigned = custom.sizes.filter((size) => size.carrier === method.id);
            const draft = custom.deliveryMethods.find((entry) => entry.id === method.id);
            const editing = Boolean(draft) && editingMethod === method.id;
            const valid = !draft || extraOk(draft.extra);
            const name = method.name || 'New method';
            return <article className="sz-method-card" key={method.id} aria-label={`${name} delivery`}>
              <header><h3>{name}</h3>{draft ? <button type="button" className="ad-btn" aria-expanded={editing}
                onClick={() => setEditingMethod(editing ? null : method.id)}>{editing ? 'Done' : 'Edit'}</button> : null}</header>
              <strong className="sz-method-fee">{!valid ? 'Enter a valid charge' : selectedZone ? money(framingDeliveryFee(selectedZone, method.id, customPricing())) : 'Fee not set'}</strong>
              <p className="sz-method-note">{selectedZone ? `To ${selectedZone.name}: area fee${method.useVanRates ? ' + van extra' : ''}${method.extraMinor ? ` + ${money(method.extraMinor)}` : ''}` : 'Add an area fee to see the delivery price'}</p>
              <p className="sz-method-note">{assigned.length} size{assigned.length === 1 ? '' : 's'}{assigned.length ? `: ${assigned.slice(0, 6).map((size) => `${size.w || '?'}×${size.h || '?'}`).join(', ')}${assigned.length > 6 ? ` and ${assigned.length - 6} more` : ''}` : ''}</p>
              {editing && draft ? <div className="sz-method-edit">
                <label>Method name<input className="ad-input" maxLength={40} value={draft.name} placeholder="e.g. Car" onChange={(event) => setMethod(method.id, { name: event.target.value })} /></label>
                <label>Extra charge ₦<input className="ad-input" inputMode="decimal" value={draft.extra} placeholder="0" onChange={(event) => setMethod(method.id, { extra: event.target.value })} /></label>
                <label className="sz-van-rate"><input type="checkbox" checked={draft.useVanRates} onChange={(event) => setMethod(method.id, { useVanRates: event.target.checked })} /> Add the area’s van extra</label>
                <div className="sz-method-remove">
                  <button type="button" className="ad-btn" disabled={assigned.length > 0 || custom.deliveryMethods.length === 1} aria-label={`Remove delivery method ${method.name || 'unnamed'}`}
                    onClick={() => { setCustom({ ...custom, deliveryMethods: custom.deliveryMethods.filter((entry) => entry.id !== method.id) }); setEditingMethod(null); }}>Remove</button>
                  {assigned.length ? <small>Move its sizes to another method first.</small> : custom.deliveryMethods.length === 1 ? <small>Keep at least one delivery method.</small> : null}
                </div>
              </div> : null}
            </article>;
          })}
        </div>
      </section>
      <div className="ad-panel">
        <header><h2>Production</h2><small>Workshop time shown to customers</small></header>
        <div className="row no-grid">
          <label>Working days to make<input className="ad-input" value={custom.leadDays} inputMode="numeric" onChange={(e) => setCustom({ ...custom, leadDays: e.target.value })} /></label>
        </div>
        <div className="row st-foot">

          <button type="button" className="ad-btn ad-btn-primary" onClick={() => save('custom')} disabled={Boolean(saving)}>
            {saving === 'custom' ? 'Saving…' : 'Save studio settings'}
          </button>
        </div>
        {saved === 'custom' ? <p className="row muted" role="status">Saved. The studio uses these settings now.</p> : null}
      </div>

  </AdminShell>;
}
