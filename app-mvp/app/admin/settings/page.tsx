'use client';

import { useEffect, useState } from 'react';
import { Plus, Trash2 } from '@/lib/icons';
import { AdminShell } from '@/components/admin-shell';
import type { Business, Zone } from '@/data/settings';
import { fetchSettings, saveSettings, type PaymentsStatus } from '@/lib/admin-client';

type Section = 'business' | 'zones';
const kobo = (value: string) => Math.round(Number(value) * 100);
export default function AdminSettings() {
  const [business, setBusiness] = useState<Business | null>(null);
  const [zones, setZones] = useState<Array<Zone & { fee: string }>>([]);
  const [payments, setPayments] = useState<PaymentsStatus | null>(null);
  const [saving, setSaving] = useState<Section | ''>('');
  const [saved, setSaved] = useState<Section | ''>('');
  const [error, setError] = useState('');
  useEffect(() => {
    fetchSettings(false).then(({settings, payments}) => {
      setBusiness(settings.business);
      setZones(settings.zones.map((z) => ({ ...z, fee: String(z.feeMinor / 100) })));
      setPayments(payments ?? null);
    }).catch((e: Error) => setError(e.message));
  }, []);
  const setB = <K extends keyof Business>(key: K, value: Business[K]) => setBusiness((b) => b && ({ ...b, [key]: value }));
  const setZone = (id: string, patch: Partial<Zone & { fee: string }>) => setZones((zs) => zs.map((z) => z.id === id ? { ...z, ...patch } : z));
  async function save(section: Section) {
    if (saving || !business) return;
    setSaving(section); setSaved(''); setError('');
    try {
      if (section === 'zones' && zones.some((z) => !z.name.trim() || !z.fee.trim() || !Number.isFinite(Number(z.fee)) || Number(z.fee) < 0)) throw new Error('Give each delivery zone a name and a valid delivery fee.');
      const next = section === 'business' ? await saveSettings('business', business) : await saveSettings('zones', zones.map(({fee, ...z}) => ({...z, feeMinor:kobo(fee)})));
      if (section === 'business') setBusiness(next.business);
      else setZones(next.zones.map((z) => ({ ...z, fee: String(z.feeMinor / 100) })));
      setSaved(section);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save settings.'); }
    finally { setSaving(''); }
  }
  const foot = (section: Section, label: string) => <div className="row st-foot">
    <span role="status">{saved === section ? 'Saved.' : ''}</span>
    <button type="button" className="ad-btn ad-btn-primary" disabled={Boolean(saving)} onClick={() => save(section)}>{saving === section ? 'Saving…' : label}</button>
  </div>;
  if (!business) return <AdminShell current="/admin/settings" title="Settings">{error ? <p role="alert">{error}</p> : 'Loading…'}</AdminShell>;
  return <AdminShell current="/admin/settings" title="Settings" lead="Business details, delivery zones and payment status.">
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

      <div className="ad-panel">
        <header>
          <h2>Delivery zones</h2>
          <small>{zones.length ? 'First matching zone wins' : 'None yet: delivery is quoted by hand'}</small>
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
