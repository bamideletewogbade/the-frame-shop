'use client';

import { useEffect, useState } from 'react';
import { Plus, Trash2 } from '@/lib/icons';
import { AdminShell } from '@/components/admin-shell';
import { money } from '@/data/catalogue';
import { CAPABILITIES, type Assistant, type Business, type Settings, type Zone } from '@/data/settings';
import { fetchSettings, saveSettings, type PaystackStatus } from '@/lib/admin-client';
import { AI_ENABLED } from '@/lib/features';
import { priceCustom, type CustomPricing } from '@/data/custom-frame';
import type { AiUsage, Feature } from '@/lib/ai-log';

/**
 * Settings: the things that used to be written into the code.
 *
 * FOUR PARTS, EACH SAVED ON ITS OWN. Changing the delivery fee for Ajah should
 * not resend the bank details, and a failed save in one part should not throw
 * away what was typed in another.
 *
 * The AI cost section is read only. It is here because it is set-up
 * knowledge: what the assistant is allowed to do, and what that costs, belong
 * on the same screen.
 */

type Section = 'business' | 'zones' | 'assistant' | 'custom' | 'payments';

type CustomDraft = { enabled: boolean; finishes: Array<{ id: string; name: string; rate: string }>; print: string; minimum: string; leadDays: string };

// Labels are repeated here rather than imported from lib/ai-log, which is
// server code; only its types may cross into the browser.
const FEATURE: Record<Feature, string> = {
  agent: 'WhatsApp assistant', concierge: 'Website assistant', assist: 'Chat to order', overview: 'Overview summary',
  describe: 'Product descriptions', stage: 'Wall placement', fit: 'Sizing from a photo', render: 'Photo previews',
  followup: 'Quote follow-ups (Jev)', other: 'Other',
};

const naira = (minor: number) => String(Math.round(minor / 100));
const kobo = (typed: string) => Math.max(0, Math.round(Number(typed.replace(/[^\d.]/g, '')) || 0) * 100);
// Four places below a cent: a month of light use is fractions of a cent, and
// "$0.00" reads as "free", which it is not.
const dollars = (micros: number) => `$${(micros / 1_000_000).toFixed(micros === 0 ? 2 : micros < 10_000 ? 4 : micros < 10_000_000 ? 2 : 0)}`;

export default function AdminSettings() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [usage, setUsage] = useState<AiUsage | null>(null);
  const [paystack, setPaystack] = useState<PaystackStatus | null>(null);
  const [deposit, setDeposit] = useState('');
  const [business, setBusiness] = useState<Business | null>(null);
  const [zones, setZones] = useState<Array<Zone & { fee: string }>>([]);
  const [assistant, setAssistant] = useState<Assistant | null>(null);
  const [custom, setCustom] = useState<CustomDraft | null>(null);
  const [saving, setSaving] = useState<Section | ''>('');
  const [saved, setSaved] = useState<Section | ''>('');
  const [error, setError] = useState('');

  function adopt(next: Settings) {
    setSettings(next);
    setBusiness(next.business);
    setZones(next.zones.map((zone) => ({ ...zone, fee: naira(zone.feeMinor) })));
    setAssistant(next.assistant);
    setDeposit(String(next.payments.depositPct));
    setCustom({
      enabled: next.custom.enabled,
      finishes: next.custom.finishes.map((finish) => ({ id: finish.id, name: finish.name, rate: naira(finish.rateMinor) })),
      print: naira(next.custom.printRateMinor),
      minimum: naira(next.custom.minimumMinor),
      leadDays: String(next.custom.leadDays),
    });
  }

  useEffect(() => {
    fetchSettings(AI_ENABLED).then((result) => { adopt(result.settings); setUsage(result.usage); setPaystack(result.paystack ?? null); })
      .catch((failure: unknown) => setError(failure instanceof Error ? failure.message : 'Settings could not be loaded.'));
  }, []);

  if (!settings || !business || !assistant || !custom) {
    return <AdminShell current="/admin/settings" title="Settings">{error ? <p className="ad-fail" role="alert">{error}</p> : 'Loading...'}</AdminShell>;
  }

  async function save(section: Section) {
    if (saving) return;
    setSaving(section); setSaved(''); setError('');
    try {
      const next = section === 'business'
        ? await saveSettings('business', business!)
        : section === 'zones'
          ? await saveSettings('zones', zones.map(({ fee, ...zone }) => ({ ...zone, feeMinor: kobo(fee) })))
          : section === 'custom'
            ? await saveSettings('custom', customPricing())
          : section === 'payments'
            ? await saveSettings('payments', { depositPct: Math.min(100, Math.max(0, Math.round(Number(deposit)) || 0)) })
            : await saveSettings('assistant', assistant!);
      adopt(next);
      setSaved(section);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'That did not save.');
    } finally {
      setSaving('');
    }
  }

  const setB = <K extends keyof Business>(key: K, value: Business[K]) => setBusiness((current) => current && ({ ...current, [key]: value }));
  const setZone = (id: string, patch: Partial<Zone & { fee: string }>) =>
    setZones((current) => current.map((zone) => zone.id === id ? { ...zone, ...patch } : zone));

  const customDraft = custom;
  function customPricing(): CustomPricing {
    return {
      ...settings!.custom,
      enabled: customDraft.enabled,
      finishes: customDraft.finishes.map((finish) => ({ id: finish.id, name: finish.name.trim(), rateMinor: kobo(finish.rate) })),
      printRateMinor: kobo(customDraft.print),
      minimumMinor: kobo(customDraft.minimum),
      leadDays: Math.max(1, Math.round(Number(customDraft.leadDays) || settings!.custom.leadDays)),
    };
  }
  const setFinish = (id: string, patch: Partial<CustomDraft['finishes'][number]>) =>
    setCustom((current) => current && ({ ...current, finishes: current.finishes.map((finish) => finish.id === id ? { ...finish, ...patch } : finish) }));
  // A worked example, so a rate per square inch turns into a number she recognises.
  const example = (() => {
    const pricing = customPricing();
    const first = pricing.finishes.find((finish) => finish.name && finish.rateMinor > 0);
    if (!first) return null;
    const result = priceCustom({ ...pricing, finishes: [first] }, { width: 24, height: 36, finishId: first.id, print: true, qty: 1 });
    return result.ok ? `24 x 36 in, printed, in ${first.name}: ${money(result.unitMinor)}` : null;
  })();

  const foot = (section: Section, label: string) => (
    <div className="row st-foot">
      {saved === section ? <span className="muted" role="status">Saved.</span> : <span />}
      <button type="button" className="ad-btn ad-btn-primary" onClick={() => save(section)} disabled={Boolean(saving)}>
        {saving === section ? 'Saving...' : label}
      </button>
    </div>
  );

  const rate = settings.business.nairaPerDollar;
  const inNaira = (micros: number) => money(Math.round((micros / 1_000_000) * rate * 100));
  const peak = Math.max(1, ...(usage?.byDay.map((day) => day.costMicros) ?? [1]));

  return (
    <AdminShell current="/admin/settings" title="Settings" lead="Your shop's details, where you deliver, payments and custom frame prices.">
      {error ? <p className="ad-fail" role="alert">{error}</p> : null}

      <div className="ad-panel">
        <header><h2>Your shop</h2><small>Used on quotes and by the assistant</small></header>
        <div className="row no-grid">
          <label>Shop name<input className="ad-input" value={business.name} onChange={(e) => setB('name', e.target.value)} /></label>
          <label>WhatsApp number<input className="ad-input" value={business.whatsapp} inputMode="tel" placeholder="08168572880" onChange={(e) => setB('whatsapp', e.target.value)} /></label>
          <label className="no-wide">Address<input className="ad-input" value={business.address} onChange={(e) => setB('address', e.target.value)} /></label>
          <label className="no-wide">Opening hours<input className="ad-input" value={business.hours} placeholder="Monday to Saturday, 9am to 6pm" onChange={(e) => setB('hours', e.target.value)} /></label>
        </div>
        <div className="row no-grid">
          <p className="no-wide muted st-note">
            Where customers pay a deposit. Shown on a quote only after the customer accepts it, never before.
          </p>
          <label>Bank<input className="ad-input" value={business.bankName} placeholder="GTBank" onChange={(e) => setB('bankName', e.target.value)} /></label>
          <label>Account name<input className="ad-input" value={business.accountName} placeholder="The Frame Shop Ltd" onChange={(e) => setB('accountName', e.target.value)} /></label>
          <label>Account number<input className="ad-input" value={business.accountNumber} inputMode="numeric" placeholder="0123456789" onChange={(e) => setB('accountNumber', e.target.value)} /></label>
        </div>
        {foot('business', 'Save shop details')}
      </div>

      <div className="ad-panel">
        <header>
          <h2>Delivery zones</h2>
          <small>{zones.length ? 'The first zone that lists an area wins' : 'None yet, so delivery is quoted by hand'}</small>
        </header>
        {zones.map((zone) => (
          <div className="row st-zone" key={zone.id}>
            <label>Zone<input className="ad-input" value={zone.name} placeholder="Island" onChange={(e) => setZone(zone.id, { name: e.target.value })} /></label>
            <label>Places in it, with commas<input className="ad-input" value={zone.places} placeholder="Lekki, Ikoyi, Victoria Island, VI, Ajah" onChange={(e) => setZone(zone.id, { places: e.target.value })} /></label>
            <label>Fee, naira<input className="ad-input" value={zone.fee} inputMode="numeric" placeholder="8000" onChange={(e) => setZone(zone.id, { fee: e.target.value })} /></label>
            <label>How long<input className="ad-input" value={zone.days} placeholder="2 to 3 days" onChange={(e) => setZone(zone.id, { days: e.target.value })} /></label>
            <button type="button" className="ad-btn" aria-label={`Remove ${zone.name || 'this zone'}`}
              onClick={() => setZones((current) => current.filter((entry) => entry.id !== zone.id))}><Trash2 size={14} /></button>
          </div>
        ))}
        <div className="row st-foot">
          <button type="button" className="ad-btn" onClick={() => setZones((current) => [...current, {
            id: `z${Date.now().toString(36)}`, name: '', places: '', feeMinor: 0, fee: '', days: '',
          }])}>
            <Plus size={14} style={{ verticalAlign: -2 }} /> Add a zone
          </button>
          <button type="button" className="ad-btn ad-btn-primary" onClick={() => save('zones')} disabled={Boolean(saving)}>
            {saving === 'zones' ? 'Saving...' : 'Save zones'}
          </button>
        </div>
        {saved === 'zones' ? <p className="row muted" role="status">Saved. The assistant and new quotes use these now.</p> : null}
      </div>

      <div className="ad-panel">
        <header>
          <h2>Online payments</h2>
          <small>
            {!paystack?.configured ? 'Paystack not connected yet: customers pay by transfer, as now'
              : paystack.mode === 'test' ? 'Paystack connected in TEST mode: no real money moves'
                : 'Paystack connected: customers can pay online'}
          </small>
        </header>
        <div className="row no-grid">
          <label>Down payment, % of the order
            <input className="ad-input" value={deposit} inputMode="numeric" placeholder="50" onChange={(e) => setDeposit(e.target.value.replace(/\D/g, ''))} />
          </label>
          <p className="no-wide muted st-note">
            Customers choose between this down payment and paying in full. Set 0 or 100 to ask for the full amount only.
            Orders from a quote use the quote's own deposit. Payments are recorded on the order by themselves, and
            Paystack's fee is logged under Money as a bank and payment fee.
          </p>
        </div>
        {foot('payments', 'Save payments')}
      </div>

      <div className="ad-panel">
        <header>
          <h2>Custom frame prices</h2>
          <small>{custom.enabled ? 'Customers see a price straight away on the website' : 'Off: the custom page sends people to WhatsApp'}</small>
        </header>
        <div className="row st-caps">
          <label className={custom.enabled ? 'st-cap is-on' : 'st-cap'}>
            <input type="checkbox" checked={custom.enabled} onChange={(e) => setCustom({ ...custom, enabled: e.target.checked })} />
            <span><b>Price custom frames on the website</b><small>Price = size in square inches x (finish rate + print rate if you print it). Never below the minimum, rounded up to the nearest ₦500.</small></span>
          </label>
        </div>
        {custom.finishes.map((finish) => (
          <div className="row st-finish" key={finish.id}>
            <label>Finish<input className="ad-input" value={finish.name} placeholder="Slim black" onChange={(e) => setFinish(finish.id, { name: e.target.value })} /></label>
            <label>₦ per square inch<input className="ad-input" value={finish.rate} inputMode="decimal" placeholder="32" onChange={(e) => setFinish(finish.id, { rate: e.target.value })} /></label>
            <button type="button" className="ad-btn" aria-label={`Remove ${finish.name || 'this finish'}`}
              onClick={() => setCustom({ ...custom, finishes: custom.finishes.filter((entry) => entry.id !== finish.id) })}><Trash2 size={14} /></button>
          </div>
        ))}
        <div className="row no-grid">
          <label>Printing, ₦ per square inch<input className="ad-input" value={custom.print} inputMode="decimal" onChange={(e) => setCustom({ ...custom, print: e.target.value })} /></label>
          <label>Smallest job, ₦<input className="ad-input" value={custom.minimum} inputMode="numeric" onChange={(e) => setCustom({ ...custom, minimum: e.target.value })} /></label>
          <label>Working days to make<input className="ad-input" value={custom.leadDays} inputMode="numeric" onChange={(e) => setCustom({ ...custom, leadDays: e.target.value })} /></label>
        </div>
        {example ? <p className="row muted st-note">Example: {example}</p> : null}
        <div className="row st-foot">
          <button type="button" className="ad-btn" onClick={() => setCustom({ ...custom, finishes: [...custom.finishes, { id: `f${Date.now().toString(36)}`, name: '', rate: '' }] })}>
            <Plus size={14} style={{ verticalAlign: -2 }} /> Add a finish
          </button>
          <button type="button" className="ad-btn ad-btn-primary" onClick={() => save('custom')} disabled={Boolean(saving)}>
            {saving === 'custom' ? 'Saving...' : 'Save custom prices'}
          </button>
        </div>
        {saved === 'custom' ? <p className="row muted" role="status">Saved. The website prices with these now.</p> : null}
      </div>

      {/* AI is off for now (lib/features.ts): the assistant and its costs come back with it. */}
      {AI_ENABLED ? (<>
      <div className="ad-panel">
        <header>
          <h2>The assistant</h2>
          <small>{assistant.enabled ? 'Answering customers' : 'Switched off: every message waits for a person'}</small>
        </header>
        <div className="row st-caps">
          <label className={assistant.enabled ? 'st-cap is-on' : 'st-cap'}>
            <input type="checkbox" checked={assistant.enabled} onChange={(e) => setAssistant({ ...assistant, enabled: e.target.checked })} />
            <span><b>Answer customers</b><small>Off means nothing is sent automatically. Messages are still kept for you to answer.</small></span>
          </label>
          {CAPABILITIES.map((capability) => (
            <label key={capability.id} className={assistant.can[capability.id] ? 'st-cap is-on' : 'st-cap'}>
              <input type="checkbox" checked={assistant.can[capability.id]} disabled={!assistant.enabled}
                onChange={(e) => setAssistant({ ...assistant, can: { ...assistant.can, [capability.id]: e.target.checked } })} />
              <span><b>{capability.label}</b><small>{capability.hint}</small></span>
            </label>
          ))}
          <p className="muted st-note">It always answers questions from your catalogue and shop details, takes names and numbers, and fetches a person. It can never give a discount, a refund or a price that is not in the catalogue.</p>
        </div>
        <div className="row">
          <label className="st-block">Your notes to the assistant
            <textarea className="ad-area" value={assistant.instructions} maxLength={1500}
              placeholder={'Always suggest a matching mount for portraits.\nWe are closed on Sundays, so say orders on Sunday are confirmed on Monday.\nFor anything over five pieces, fetch a person.'}
              onChange={(e) => setAssistant({ ...assistant, instructions: e.target.value })} />
            <small className="muted">Followed where they fit. They never override its rules, so a note cannot make it invent a price or promise a date.</small>
          </label>
        </div>
        {foot('assistant', 'Save the assistant')}
      </div>

      <div className="ad-panel">
        <header>
          <h2>What the AI costs</h2>
          <label className="st-rate">
            ₦ per $1
            <input className="ad-input" value={business.nairaPerDollar} inputMode="numeric"
              onChange={(e) => setB('nairaPerDollar', Number(e.target.value.replace(/\D/g, '')) || 0)}
              onBlur={() => { if (business.nairaPerDollar !== settings.business.nairaPerDollar) void save('business'); }} />
          </label>
        </header>
        {!usage || usage.month.calls === 0 ? (
          <p className="row muted">No AI calls recorded this month yet. Every call is logged from now on.</p>
        ) : (
          <>
            <div className="ad-tiles st-tiles">
              <div className="tile"><span>This month</span><strong>{inNaira(usage.month.costMicros)}</strong><small>{dollars(usage.month.costMicros)} · last month {inNaira(usage.month.lastMonthCostMicros)}</small></div>
              <div className="tile"><span>Calls</span><strong>{usage.month.calls}</strong><small>{inNaira(Math.round(usage.month.costMicros / Math.max(1, usage.month.calls)))} each on average</small></div>
              <div className={usage.month.failed ? 'tile alert' : 'tile'}><span>Failed</span><strong>{usage.month.failed}</strong><small>{Math.round((usage.month.failed / usage.month.calls) * 100)}% of calls</small></div>
              <div className="tile"><span>Used the backup model</span><strong>{usage.month.fellBack}</strong><small>Replies in {(usage.month.latencyMs / 1000).toFixed(1)}s on average</small></div>
            </div>

            <div className="st-bars" aria-label="Cost per day, last 14 days">
              {usage.byDay.map((day) => (
                <div key={day.day} title={`${day.day}: ${inNaira(day.costMicros)}, ${day.calls} calls`}>
                  <i style={{ height: `${Math.max(2, (day.costMicros / peak) * 100)}%` }} />
                  <small>{day.day.slice(8)}</small>
                </div>
              ))}
            </div>

            {usage.byFeature.map((row) => (
              <div className="row row-cust" key={row.feature}>
                <div><strong>{FEATURE[row.feature] ?? row.feature}</strong><small className="muted">{row.calls} call{row.calls === 1 ? '' : 's'}{row.failed ? `, ${row.failed} failed` : ''}</small></div>
                <span className="money">{inNaira(row.costMicros)}</span>
                <span className="muted">{dollars(row.costMicros)}</span>
              </div>
            ))}

            <details className="row st-details">
              <summary>Which models answered</summary>
              {usage.byModel.map((row) => (
                <div key={row.model} className="st-kv"><span>{row.model}</span><span>{row.calls} calls · {dollars(row.costMicros)}</span></div>
              ))}
            </details>
            {usage.failures.length ? (
              <details className="row st-details">
                <summary>Recent failures</summary>
                {usage.failures.map((row, index) => (
                  <div key={index} className="st-kv"><span>{row.at} · {FEATURE[row.feature] ?? row.feature}</span><span>{row.error.slice(0, 90)}</span></div>
                ))}
              </details>
            ) : null}
          </>
        )}
      </div>
      </>) : null}
    </AdminShell>
  );
}
