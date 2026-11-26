'use client';

import { useEffect, useState } from 'react';
import { ExternalLink, Plus, Trash2, Truck } from '@/lib/icons';
import { AdminShell } from '@/components/admin-shell';
import { AdminFramingNav } from '@/components/admin-framing-nav';
import { money } from '@/data/catalogue';
import type { Settings } from '@/data/settings';
import { fetchSettings, saveSettings } from '@/lib/admin-client';
import { framingDeliveryFee, framingDeliveryMethods, deliveryMethodsProblem, finishColor, priceCustom, shopPriceList, offeredSizes, type CustomPricing } from '@/data/custom-frame';
import { SizeTable, draftSizes, sizeProblem, sizesFromDraft, type SizeDraft } from '@/components/admin-size-table';

type CustomDraft = {
  deliveryMethods: Array<{ id: string; name: string; extra: string; useVanRates: boolean }>;
  finishes: Array<{ id: string; name: string; color: string; rate: string }>; print: string; minimum: string; leadDays: string;
  mode: 'table' | 'area'; sizes: SizeDraft[]; samePrice: boolean; ownOff: string;
};

const naira = (minor: number) => String(minor / 100);
const kobo = (typed: string) => Math.max(0, Math.round(Number(typed) * 100) || 0);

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
      deliveryMethods: framingDeliveryMethods(next.custom).map(method => ({ id: method.id, name: method.name, extra: naira(method.extraMinor), useVanRates: method.useVanRates === true })),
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
      if (custom!.deliveryMethods.some(method => !method.extra.trim() || !Number.isFinite(Number(method.extra)) || Number(method.extra) < 0 || Number(method.extra) > 1_000_000)) throw new Error('Enter an extra delivery charge between ₦0 and ₦1,000,000 for each method.');
      const value = customPricing();
      const deliveryProblem = deliveryMethodsProblem(value);
      if (deliveryProblem) throw new Error(deliveryProblem);
      const table = value.mode === 'table';
      if (!value.finishes.length || value.finishes.some((f) => !f.name)) throw new Error('Add at least one frame colour, and give every colour a name.');
      if (!table && value.finishes.some((f) => f.rateMinor <= 0)) throw new Error('Pricing by area needs a rate per square inch for every frame colour.');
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
  if (!settings || !custom) return <AdminShell current="/admin/framing-studio" title="Custom framing"><AdminFramingNav current="setup" />{error ? <p role="alert">{error}</p> : 'Loading…'}</AdminShell>;
  const selectedZone = settings.zones.find(zone => zone.id === deliveryArea) ?? settings.zones[0] ?? null;
  const customDraft = custom;
  function customPricing(): CustomPricing {
    return {
      ...settings!.custom,
      deliveryMethodsManaged: true,
      deliveryMethods: customDraft.deliveryMethods.map(method => ({ id: method.id, name: method.name.trim(), extraMinor: kobo(method.extra), useVanRates: method.useVanRates })),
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
      return { label: `${width} × ${height}"`, from: priced.length ? Math.min(...priced) : 0, deliveryMethod: framingDeliveryMethods(customPricing()).find(method => method.id === row?.carrier)?.name, canvas: row?.canvasMinor ?? 0 };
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

  return <AdminShell current="/admin/framing-studio" title="Custom framing" lead="Manage frame colours, sizes, prices and production time.">
    <AdminFramingNav current="setup" />
  <p><a className="st-preview-link" href="/custom" target="_blank" rel="noreferrer">See the custom framing page <ExternalLink size={14} aria-hidden="true" /></a></p>
    {error ? <p className="ad-fail" role="alert">{error}</p> : null}
      <div className="ad-panel">
        <header><h2>Frame colours</h2><small>{table ? 'The colours customers can choose. Prices are set per size below.' : 'The colours customers can choose, and the rate for each'}</small></header>
        {custom.finishes.map((finish) => (
          <div className={table ? 'row st-finish is-table' : 'row st-finish'} key={finish.id}>
            <label>Name<input className="ad-input" value={finish.name} placeholder="Black" onChange={(e) => setFinish(finish.id, { name: e.target.value })} /></label>
            <label>Colour<input type="color" aria-label={`${finish.name || 'Frame'} preview colour`} value={finish.color} onChange={(e) => setFinish(finish.id, { color: e.target.value })} /></label>
            {table ? null : <label>₦ per square inch<input className="ad-input" value={finish.rate} inputMode="decimal" placeholder="32" onChange={(e) => setFinish(finish.id, { rate: e.target.value })} /></label>}
            <button type="button" className="ad-btn" aria-label={`Remove ${finish.name || 'this colour'}`}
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
          <div><h2>Sizes, prices &amp; delivery</h2><small>Set each size once, then save your changes.</small></div>
          <button type="button" className="ad-btn ad-btn-primary" disabled={Boolean(saving)} onClick={() => save('custom')}>{saving ? 'Saving…' : 'Save changes'}</button>

        </header>
        {saved === 'custom' ? <p className="row muted">Saved. Customers see these settings now.</p> : null}
        <details className="sz-options" open={!table}>
          <summary>How custom frames are priced: {table ? 'price list' : 'by area'}</summary>
          <div className="row st-caps" role="radiogroup" aria-label="How custom frames are priced">
            <label className={table ? 'st-cap is-on' : 'st-cap'}>
              <input type="radio" name="price-mode" checked={table} onChange={() => setCustom({ ...custom, mode: 'table' })} />
              <span><b>Price list</b><small>A set price for each size, the way your price list reads. A size in between is priced as the next size up.</small></span>
            </label>
            <label className={!table ? 'st-cap is-on' : 'st-cap'}>
              <input type="radio" name="price-mode" checked={!table} onChange={() => setCustom({ ...custom, mode: 'area' })} />
              <span><b>By area</b><small>Width × height × the colour rate, plus printing. Any size, priced instantly.</small></span>
            </label>
          </div>
        </details>
        {table ? (
          <>
            <SizeTable rows={custom.sizes} finishes={custom.finishes} samePrice={custom.samePrice}
              methods={framingDeliveryMethods(customPricing())} onRows={setSizes} onSamePrice={setSamePrice} onLoadShopList={loadShopList} />
            <section className="sz-methods" aria-labelledby="delivery-methods-heading">
              <div className="sz-method-heading">
                <div><h3 id="delivery-methods-heading">Delivery methods</h3><p>See the delivery fee and sizes for each method.</p></div>
                <button type="button" className="ad-btn" disabled={custom.deliveryMethods.length >= 23}
                  onClick={() => {
                    const id = `delivery-${crypto.randomUUID().slice(0, 20)}`;
                    setCustom({ ...custom, deliveryMethods: [...custom.deliveryMethods, { id, name: '', extra: '0', useVanRates: false }] });
                    setEditingMethod(id);
                  }}>Add delivery method</button>
              </div>
              <div className="sz-area-picker">
                {settings.zones.length ? <label>Delivery area<select aria-label="Delivery area" className="ad-input" value={selectedZone?.id ?? ''} onChange={event => setDeliveryArea(event.target.value)}>
                  {settings.zones.map(zone => <option key={zone.id} value={zone.id}>{zone.name}</option>)}
                </select></label> : <p>No area fees set yet.</p>}
                <a href="/admin/settings">Edit area fees</a>
              </div>
              <div className="sz-method-cards">
                {framingDeliveryMethods(customPricing()).map(method => {
                  const assigned = custom.sizes.filter(size => size.carrier === method.id);
                  const draft = custom.deliveryMethods.find(entry => entry.id === method.id);
                  const editing = editingMethod === method.id && draft;
                  const extraValid = !draft || (draft.extra.trim() !== '' && Number.isFinite(Number(draft.extra)) && Number(draft.extra) >= 0 && Number(draft.extra) <= 1_000_000);
                  return <article className="sz-method-card" key={method.id} aria-label={`${method.name || 'New method'} delivery`}>
                    <header><h4>{method.name || 'New method'}</h4>{draft ? <button type="button" className="ad-btn" aria-expanded={!!editing}
                      onClick={() => setEditingMethod(editing ? null : method.id)}>{editing ? 'Done' : 'Edit'}</button> : null}</header>
                    <strong className="sz-method-fee">{!extraValid ? 'Enter a valid charge' : selectedZone ? money(framingDeliveryFee(selectedZone, method.id, customPricing())) : 'Fee not set'}</strong>
                    <p className="sz-method-fee-note">{selectedZone ? `Delivery to ${selectedZone.name}` : 'Add an area fee to calculate delivery'}</p>
                    {draft ? <p className="sz-method-fee-note">{extraValid ? `Area fee${method.useVanRates ? ' + area van extra' : ''} + ${money(method.extraMinor)} extra` : 'Check the extra charge below'}</p> : null}
                    <div className="sz-method-sizes"><span>{assigned.length} size{assigned.length === 1 ? '' : 's'}</span>
                      {assigned.length ? <ul>{assigned.slice(0, 4).map(size => <li key={size.id}>{size.w || '?'} × {size.h || '?'}″</li>)}</ul> : <p>No sizes assigned yet.</p>}
                      {assigned.length > 4 ? <details><summary>Show {assigned.length - 4} more sizes</summary><ul>{assigned.slice(4).map(size => <li key={size.id}>{size.w || '?'} × {size.h || '?'}″</li>)}</ul></details> : null}
                    </div>
                    {editing ? <div className="sz-method-row">
                      <label>Method name<input className="ad-input" maxLength={40} value={draft.name} placeholder="e.g. Car"
                        onChange={event => setCustom({ ...custom, deliveryMethods: custom.deliveryMethods.map(entry => entry.id === method.id ? { ...entry, name: event.target.value } : entry) })} /></label>
                      <label>Extra charge (₦)<input className="ad-input" inputMode="decimal" value={draft.extra} placeholder="0"
                        onChange={event => setCustom({ ...custom, deliveryMethods: custom.deliveryMethods.map(entry => entry.id === method.id ? { ...entry, extra: event.target.value } : entry) })} /></label>
                      <label className="sz-van-rate"><input type="checkbox" checked={draft.useVanRates} onChange={event => setCustom({ ...custom, deliveryMethods: custom.deliveryMethods.map(entry => entry.id === method.id ? { ...entry, useVanRates: event.target.checked } : entry) })} /> Include the area’s van extra</label>
                      <div><button type="button" className="ad-btn" disabled={assigned.length > 0 || custom.deliveryMethods.length === 1} aria-label={`Remove delivery method ${method.name || 'unnamed'}`}
                        onClick={() => { setCustom({ ...custom, deliveryMethods: custom.deliveryMethods.filter(entry => entry.id !== method.id) }); setEditingMethod(null); }}>Remove</button>
                        {assigned.length ? <small>Reassign its sizes before removing.</small> : custom.deliveryMethods.length === 1 ? <small>Keep at least one delivery method.</small> : null}</div>
                    </div> : null}
                  </article>;
                })}
              </div>
              <p className="sz-method-help">Choose a delivery method beside each size above. Pickup is free. Changes go live when you save.</p>
            </section>
            {shelf.length ? (
              <details className="sz-options"><summary>Preview customer prices</summary>
              <div className="row sz-shelf" aria-label="What customers see">
                <small>What customers see{shelf.some((item) => item.canvas) ? ' · Print only (no frame) is offered at the sizes with a canvas price' : ''}</small>
                <ul>
                  {shelf.map((item) => (
                    <li key={item.label}>
                      <b>{item.label}</b>
                      <span>{item.from ? `from ${money(item.from)}` : 'not priced'}</span>
                      {item.canvas ? <span>Canvas {money(item.canvas)}</span> : null}
                      {item.deliveryMethod ? <em><Truck size={12} aria-hidden="true" /> {item.deliveryMethod}</em> : null}
                    </li>
                  ))}
                </ul>
              </div>
              </details>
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
            {saving === 'custom' ? 'Saving…' : 'Save changes'}
          </button>
        </div>
        {saved === 'custom' ? <p className="row muted" role="status">Saved. Customers see these settings now.</p> : null}
      </div>

  </AdminShell>;
}
