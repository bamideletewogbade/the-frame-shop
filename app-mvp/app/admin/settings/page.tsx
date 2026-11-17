'use client';

import { useEffect, useState } from 'react';
import { Plus, Trash2 } from '@/lib/icons';
import { AdminShell } from '@/components/admin-shell';
import { deliveryLine, type Business, type Delivery, type Zone } from '@/data/settings';
import { fetchSettings, saveSettings, type PaymentsStatus } from '@/lib/admin-client';

type Section = 'business' | 'zones' | 'delivery';
type DeliveryDraft = Record<keyof Delivery, string>;
const DELIVERY_FIELDS: Array<[keyof Delivery, string]> = [
  ['lagosMin', 'Lagos, from'], ['lagosMax', 'Lagos, up to'],
  ['nationwideMin', 'Nationwide, from'], ['nationwideMax', 'Nationwide, up to'],
];
const toDraft = (d: Delivery): DeliveryDraft => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, String(v)])) as DeliveryDraft;
const kobo = (value: string) => Math.round(Number(value) * 100);
export default function AdminSettings() {
  const [business, setBusiness] = useState<Business | null>(null);
  const [zones, setZones] = useState<Array<Zone & { fee: string; van: string }>>([]);
  const zoneDraft = (z: Zone) => ({ ...z, fee: String(z.feeMinor / 100), van: z.vanExtraMinor ? String(z.vanExtraMinor / 100) : '' });
  const [delivery, setDelivery] = useState<DeliveryDraft | null>(null);
  const [payments, setPayments] = useState<PaymentsStatus | null>(null);
  const [saving, setSaving] = useState<Section | ''>('');
  const [saved, setSaved] = useState<Section | ''>('');
  const [error, setError] = useState('');
  useEffect(() => {
    fetchSettings(false).then(({settings, payments}) => {
      setBusiness(settings.business);
      setZones(settings.zones.map(zoneDraft));
      setDelivery(toDraft(settings.delivery));
      setPayments(payments ?? null);
    }).catch((e: Error) => setError(e.message));
  }, []);
  const setB = <K extends keyof Business>(key: K, value: Business[K]) => setBusiness((b) => b && ({ ...b, [key]: value }));
  const setZone = (id: string, patch: Partial<Zone & { fee: string; van: string }>) => setZones((zs) => zs.map((z) => z.id === id ? { ...z, ...patch } : z));
  async function save(section: Section) {
    if (saving || !business) return;
    setSaving(section); setSaved(''); setError('');
    try {
      if (section === 'zones' && zones.some((z) => !z.name.trim() || !z.fee.trim() || !Number.isFinite(Number(z.fee)) || Number(z.fee) < 0 || !Number.isFinite(Number(z.van || 0)) || Number(z.van || 0) < 0)) throw new Error('Give each delivery zone a name and a valid delivery fee.');
      if (section === 'delivery') {
        if (!delivery) return;
        const bad = Object.entries(delivery).find(([key, value]) => {
          const n = Number(value);
          return !Number.isInteger(n) || n < 1 || n > (key === 'madeToOrderDays' ? 180 : 60);
        });
        if (bad) throw new Error('Delivery times are whole working days: 1 to 60, or up to 180 for made to order.');
        const next = await saveSettings('delivery', Object.fromEntries(Object.entries(delivery).map(([k, v]) => [k, Number(v)])) as Delivery);
        setDelivery(toDraft(next.delivery));
        setSaved(section);
        return;
      }
      const next = section === 'business' ? await saveSettings('business', business) : await saveSettings('zones', zones.map(({fee, van, ...z}) => ({...z, feeMinor:kobo(fee), vanExtraMinor:kobo(van || '0')})));
      if (section === 'business') setBusiness(next.business);
      else setZones(next.zones.map(zoneDraft));
      setSaved(section);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save settings.'); }
    finally { setSaving(''); }
  }
  const foot = (section: Section, label: string) => <div className="row st-foot">
    <span role="status">{saved === section ? 'Saved.' : ''}</span>
    <button type="button" className="ad-btn ad-btn-primary" disabled={Boolean(saving)} onClick={() => save(section)}>{saving === section ? 'Saving…' : label}</button>
  </div>;
  if (!business) return <AdminShell current="/admin/settings" title="Settings">{error ? <p role="alert">{error}</p> : 'Loading…'}</AdminShell>;
  return <AdminShell current="/admin/settings" title="Settings" lead="Business details, delivery times and zones, and payment status.">
    {error ? <p className="ad-fail" role="alert">{error}</p> : null}
      <div className="ad-panel">
        <header><h2>Your shop</h2><small>Shown to customers on the website and payment page</small></header>
        <div className="row no-grid">
          <label>Shop name<input className="ad-input" value={business.name} onChange={(e) => setB('name', e.target.value)} /></label>
          <label>WhatsApp number<input className="ad-input" value={business.whatsapp} inputMode="tel" placeholder="08168572880" onChange={(e) => setB('whatsapp', e.target.value)} /></label>
          <label className="no-wide">Address<input className="ad-input" value={business.address} onChange={(e) => setB('address', e.target.value)} /></label>
          <label className="no-wide">Opening hours<input className="ad-input" value={business.hours} placeholder="Monday to Saturday, 9am to 6pm" onChange={(e) => setB('hours', e.target.value)} /></label>
        </div>
        {foot('business', 'Save shop details')}
      </div>

      {delivery ? (
        <div className="ad-panel">
          <header>
            <h2>Delivery times</h2>
            <small>Working days. Shown on the home page, product pages, checkout, custom framing and by the assistant</small>
          </header>
          <div className="row no-grid">
            {DELIVERY_FIELDS.map(([key, label]) => (
              <label key={key}>{label}<input className="ad-input" value={delivery[key]} inputMode="numeric" placeholder="2"
                onChange={(e) => setDelivery({ ...delivery, [key]: e.target.value.replace(/\D/g, '') })} /></label>
            ))}
            <label className="no-wide">Made to order pieces with no time of their own<input className="ad-input" value={delivery.madeToOrderDays} inputMode="numeric" placeholder="14"
              onChange={(e) => setDelivery({ ...delivery, madeToOrderDays: e.target.value.replace(/\D/g, '') })} /></label>
            <p className="muted no-wide">
              Customers will read: “{deliveryLine({
                lagosMin: Number(delivery.lagosMin) || 0, lagosMax: Number(delivery.lagosMax) || 0,
                nationwideMin: Number(delivery.nationwideMin) || 0, nationwideMax: Number(delivery.nationwideMax) || 0, madeToOrderDays: 0,
              })}.” A zone below with its own “How long” is used instead for addresses in that zone.
            </p>
          </div>
          {foot('delivery', 'Save delivery times')}
        </div>
      ) : null}

      <div className="ad-panel">
        <header>
          <h2>Delivery zones</h2>
          <small>{zones.length ? 'Customers pick their area from these places at checkout. First matching zone wins.' : 'None yet: customers type their area and delivery is quoted on WhatsApp'}</small>
        </header>
        {zones.map((zone) => (
          <div className="row st-zone" key={zone.id}>
            <label>Zone<input className="ad-input" value={zone.name} placeholder="Island" onChange={(e) => setZone(zone.id, { name: e.target.value })} /></label>
            <label>Places in it, with commas<input className="ad-input" value={zone.places} placeholder="Lekki, Ikoyi, Victoria Island, VI, Ajah" onChange={(e) => setZone(zone.id, { places: e.target.value })} /></label>
            <label>Fee, naira<input className="ad-input" value={zone.fee} inputMode="numeric" placeholder="8000" onChange={(e) => setZone(zone.id, { fee: e.target.value })} /></label>
            <label title="Added when the order has a piece 40 inches or more on its longest side">Extra for van, naira<input className="ad-input" value={zone.van} inputMode="numeric" placeholder="0" onChange={(e) => setZone(zone.id, { van: e.target.value })} /></label>
            <label>How long<input className="ad-input" value={zone.days} placeholder="2 to 3 days" onChange={(e) => setZone(zone.id, { days: e.target.value })} /></label>
            <button type="button" className="ad-btn" aria-label={`Remove ${zone.name || 'this zone'}`}
              onClick={() => setZones((current) => current.filter((entry) => entry.id !== zone.id))}><Trash2 size={14} /></button>
          </div>
        ))}
        <div className="row st-foot">
          <button type="button" className="ad-btn" onClick={() => setZones((current) => [...current, {
            id: `z${Date.now().toString(36)}`, name: '', places: '', feeMinor: 0, vanExtraMinor: 0, fee: '', van: '', days: '',
          }])}>
            <Plus size={14} style={{ verticalAlign: -2 }} /> Add a zone
          </button>
          <button type="button" className="ad-btn ad-btn-primary" onClick={() => save('zones')} disabled={Boolean(saving)}>
            {saving === 'zones' ? 'Saving...' : 'Save zones'}
          </button>
        </div>
        {saved === 'zones' ? <p className="row muted" role="status">Saved.</p> : null}
      </div>

    <div className="ad-panel">
      <header><h2>Payments through Bachs</h2><small>{!payments?.configured ? 'Not connected' : payments.mode === 'test' ? 'Sandbox — no real charges' : 'Connected'}</small></header>
      <div className="row no-grid"><p>Orders are paid in full through Bachs, by card or bank transfer. Successful payments are recorded on the order automatically.</p>
      {!payments?.configured ? <p className="muted">Online payment is unavailable until Bachs is connected.</p>
        : !payments.webhook ? <p className="muted">The Bachs webhook is not set up yet. Card payments still record when the customer returns to the site, but bank transfers that finish later will need confirming by hand.</p> : null}</div>
    </div>
    <div className="ad-panel"><header><h2>Framing studio</h2><small>Custom framing has its own workspace</small></header>
      <div className="row"><p>Manage finishes, pricing, production time and studio content.</p><a className="ad-btn" href="/admin/framing-studio">Open framing studio</a></div>
    </div>
  </AdminShell>;
}
