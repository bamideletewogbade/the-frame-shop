'use client';

import { useCallback, useEffect, useState } from 'react';
import { AdminShell } from '@/components/admin-shell';
import { CampaignBanner, CampaignFeature } from '@/components/campaign';
import { ProductEditor } from '@/components/admin-product-editor';
import { Artwork } from '@/components/artwork';
import { DEFAULT_CAMPAIGN, campaignError, campaignPhase, campaignTime, type Campaign } from '@/data/campaign';
import { money, type Product } from '@/data/catalogue';

async function request(url: string, init?: RequestInit) {
  const response = await fetch(url, { cache: 'no-store', ...init });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Could not load the campaign. Please try again.');
  return data;
}

export default function CampaignAdmin() {
  const [draft, setDraft] = useState<Campaign>(DEFAULT_CAMPAIGN);
  const [saved, setSaved] = useState<Campaign | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [facts, setFacts] = useState<{ costs: Record<string, number | null>; history: Record<string, { priceMinor: number; changedAt: string }[]>; soldBySlug: Record<string, number> }>({ costs: {}, history: {}, soldBySlug: {} });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Product | 'new' | null>(null);
  const [preview, setPreview] = useState<'teaser' | 'live'>('teaser');
  const loadProducts = useCallback(async () => {
    const data = await request('/api/admin/products');
    setProducts(data.products); setFacts({ costs: data.costs, history: data.history, soldBySlug: data.soldBySlug });
  }, []);
  const load = useCallback(async () => {
    setError('');
    try {
      const [data] = await Promise.all([request('/api/admin/settings?usage=0'), loadProducts()]);
      setDraft(data.settings.campaign); setSaved(data.settings.campaign);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not load.'); }
  }, [loadProducts]);
  useEffect(() => { void load(); }, [load]);
  const dirty = saved && JSON.stringify(draft) !== JSON.stringify(saved);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  function change<K extends keyof Campaign>(key: K, value: Campaign[K]) { setNotice(''); setDraft(d => ({ ...d, [key]: value })); }
  async function save() {
    const invalid = campaignError(draft);
    if (invalid) { setError(invalid); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      const data = await request('/api/admin/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: 'campaign', value: draft }) });
      setSaved(data.settings.campaign); setDraft(data.settings.campaign);
      setNotice('Campaign saved. The storefront updates within about 45 seconds.');
    } catch (e) { setError(e instanceof Error ? e.message : 'The campaign did not save.'); }
    finally { setBusy(false); }
  }
  async function upload(file?: File) {
    if (!file) return;
    setUploading(true); setError('');
    try {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('Choose a JPG, PNG or WebP image.');
      const bitmap = await createImageBitmap(file);
      const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas'); canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
      const context = canvas.getContext('2d'); if (!context) throw new Error('Could not prepare this picture.');
      context.fillStyle = '#fff'; context.fillRect(0, 0, canvas.width, canvas.height); context.drawImage(bitmap, 0, 0, canvas.width, canvas.height); bitmap.close();
      const data = await request('/api/admin/products/image', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dataUrl: canvas.toDataURL('image/jpeg', .85), width: canvas.width, height: canvas.height }) });
      change('image', data.url);
    } catch (e) { setError(e instanceof Error ? e.message : 'Image upload failed.'); }
    finally { setUploading(false); }
  }
  const previewNow = campaignTime(draft.startsAt) + (preview === 'teaser' ? -1 : 1);
  const previewCampaign = { ...draft, enabled: true, announceAt: draft.startsAt, endsAt: '' };
  const selected = products.filter(p => draft.productIds.includes(p.id));
  const ready = selected.filter(p => p.status === 'live' && p.image);
  return <AdminShell current="/admin/campaigns" title="Campaigns" lead="A new collection, a seasonal sale, a reason to come back. Prepare it here, then choose when the shop sees it.">
    {error && <p role="alert" className="campaign-error">{error}</p>}
    {!saved ? <div><p>{error ? 'The campaign is not ready to edit.' : 'Loading your campaign…'}</p>{error && <button onClick={load}>Try again</button>}</div> : <>
      <div className="campaign-admin-status"><span>Saved status: <strong>{({ off: 'Switched off', scheduled: 'Scheduled', teaser: 'Announcement live', live: 'Collection live', ended: 'Finished' })[campaignPhase(saved)]}</strong></span><a href="/collection" target="_blank" rel="noreferrer">Open storefront ↗</a></div>
      <form onSubmit={e => { e.preventDefault(); void save(); }} className="campaign-admin-form">
        <fieldset disabled={busy || uploading} className="campaign-fields">
          <section className="campaign-panel"><h2>1. Make the announcement</h2>
            <label className="campaign-toggle"><input type="checkbox" checked={draft.enabled} onChange={e => change('enabled', e.target.checked)} /><span><b>Enable this campaign</b><small>When off, the announcement and collection are hidden.</small></span></label>
            <label className="campaign-toggle"><input type="checkbox" checked={draft.bannerEnabled} onChange={e => change('bannerEnabled', e.target.checked)} /><span><b>Show the announcement banner</b><small>A compact strip across the shop. Turn it off while keeping the collection available.</small></span></label>
            <label>Collection title<input maxLength={100} required value={draft.title} onChange={e => change('title', e.target.value)} /></label>
            <label>Small heading<input maxLength={80} value={draft.eyebrow} onChange={e => change('eyebrow', e.target.value)} /></label>
            <label>Announcement banner text<input maxLength={120} required value={draft.bannerText} onChange={e => change('bannerText', e.target.value)} /></label>
            <label>Collection introduction<textarea maxLength={600} rows={4} value={draft.description} onChange={e => change('description', e.target.value)} /></label>
            <label>Poster (optional)<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => { void upload(e.target.files?.[0]); e.target.value = ''; }} /><small>{uploading ? 'Preparing and uploading…' : 'Upload from your phone. Without a poster, we use a typographic collection card.'}</small></label>
            {draft.image && <><div className="campaign-upload-preview"><Artwork src={draft.image} alt={draft.imageAlt || 'Uploaded campaign poster'} fit="whole" /></div><label>Describe the poster<input required maxLength={200} value={draft.imageAlt} onChange={e => change('imageAlt', e.target.value)} /></label><button type="button" onClick={() => change('image', '')}>Remove poster</button></>}
          </section>
          <section className="campaign-panel"><h2>2. Set the dates</h2><p>All times are Lagos time (WAT, UTC+1), including when you edit from abroad.</p>
            <label>Start showing the announcement<input type="datetime-local" required value={draft.announceAt} onChange={e => change('announceAt', e.target.value)} /></label>
            <label>Launch the collection<input type="datetime-local" required value={draft.startsAt} onChange={e => change('startsAt', e.target.value)} /></label>
            <label>End the campaign (optional)<input type="datetime-local" value={draft.endsAt} onChange={e => change('endsAt', e.target.value)} /><small>Leave blank to keep it open until you switch it off.</small></label>
            <p className="campaign-note">Before launch, customers see the announcement and can add the launch to their calendar. At launch, the selected published products appear. At the end, the promotion hides automatically.</p>
          </section>
          <section className="campaign-panel"><h2>3. Curate the collection</h2><p>{selected.length} selected · {ready.length} ready to show</p><p className="campaign-note">These dates schedule the collection, not product prices. Set prices and discounts in each product. Published products remain available in the regular shop; keep unreleased pieces as drafts until they are ready.</p>
            <button type="button" onClick={() => setEditing('new')}>+ Add a new product</button>
            <label>Find a product<input type="search" placeholder="Search by name or size" value={query} onChange={e => setQuery(e.target.value)} /></label>
            <div className="campaign-product-list">{products.filter(p => `${p.name} ${p.sizeLabel}`.toLowerCase().includes(query.toLowerCase())).map(p => <div key={p.id} className="campaign-product-row"><label><input type="checkbox" checked={draft.productIds.includes(p.id)} onChange={e => change('productIds', e.target.checked ? [...draft.productIds, p.id] : draft.productIds.filter(id => id !== p.id))} /><span><b>{p.name}</b><small>{p.sizeLabel} · {money(p.priceMinor)}</small><small>{p.status !== 'live' ? 'Draft or hidden — not visible to customers' : !p.image ? 'Add an image to show this piece' : p.stock === 0 ? 'Published · sold out' : 'Published'}</small></span></label><button type="button" onClick={() => setEditing(p)}>Edit</button></div>)}</div>
            {draft.productIds.some(id => !products.some(p => p.id === id)) && <p>Some selected products have been removed from the catalogue and will not appear.</p>}
            {!ready.length && <p>No published products selected yet. Customers will see an enquiry link at launch until you add some.</p>}
          </section>
        </fieldset>
        <section className="campaign-panel campaign-preview"><h2>Customer preview</h2><p>Preview your unsaved design. It does not publish the campaign.</p><div className="campaign-preview-tabs"><button type="button" aria-pressed={preview === 'teaser'} onClick={() => setPreview('teaser')}>Before launch</button><button type="button" aria-pressed={preview === 'live'} onClick={() => setPreview('live')}>At launch</button></div>
          <CampaignBanner campaign={{ ...previewCampaign, announceAt: '2000-01-01T00:00' }} now={previewNow} />
          <CampaignFeature campaign={previewCampaign} now={previewNow} preview />
        </section>
        <div className="campaign-save"><div role="status">{notice || (dirty ? 'Unsaved changes' : 'All changes saved')}</div><button type="submit" disabled={busy || uploading || !dirty}>{busy ? 'Saving…' : 'Save campaign'}</button></div>
      </form>
    </>}
    {editing && <ProductEditor product={editing === 'new' ? null : editing} history={editing === 'new' ? [] : facts.history[editing.id] ?? []} sold={editing === 'new' ? 0 : facts.soldBySlug[editing.slug] ?? 0} cost={editing === 'new' ? null : facts.costs[editing.id] ?? null} onClose={() => setEditing(null)} onSaved={message => { setEditing(null); setNotice(`${message} Select it in the collection list and save the campaign.`); void loadProducts().catch(e => setError(e.message)); }} />}
  </AdminShell>;
}
