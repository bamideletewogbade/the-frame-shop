'use client';
import { useState } from 'react';
import type { WallDesign, WallOption } from '@/data/wall-design';
import { WallImage, uploadWallImage } from './wall-image';

export function WallDesignEditor({ design, active, onChange, onSelect, onAdd, onRemove, onBusy }: {
  design: WallDesign; active: number; onChange: (design: WallDesign) => void;
  onSelect: (index: number) => void; onAdd: () => void; onRemove: () => void; onBusy: (busy: boolean) => void;
}) {
  const [uploading, setUploading] = useState('');
  const [error, setError] = useState('');
  const option = design.options[active];
  const patch = (value: Partial<WallOption>) => onChange({ ...design, options: design.options.map((entry, i) => i === active ? { ...entry, ...value } : entry) });
  async function upload(file: File | undefined, target: 'wall' | 'option') {
    if (!file || uploading) return;
    setError(''); setUploading(target); onBusy(true);
    try {
      const id = await uploadWallImage(file);
      if (target === 'wall') onChange({ ...design, wallImageId: id, measurementsConfirmed: false });
      else patch({ imageId: id });
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Upload failed.'); }
    finally { setUploading(''); onBusy(false); }
  }
  return <section className="wall-editor row" aria-label="Wall design">
    <div className="wall-heading"><div><p className="eyebrow">Start with their space</p><h3>A wall they can picture</h3></div><span className="pill">Private client project</span></div>
    <p className="muted">Keep the room, design and agreed sizes together. Upload your own mockup, including one made outside this shop.</p>
    {design.changeRequest ? <p className="ad-fail">Client requested: {design.changeRequest}. Saving a revision clears this request and asks them to review again.</p> : null}
    <fieldset disabled={Boolean(uploading)} className="wall-brief">
      <legend>1. Their wall and brief</legend>
      <div><WallImage id={design.wallImageId} alt="Client's original wall" /><label>Room photo<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => { void upload(e.target.files?.[0], 'wall'); e.target.value = ''; }} /></label></div>
      <div className="wall-fields">
        <label>Budget or brief <small>Staff only</small><input className="ad-input" value={design.budget} maxLength={160} placeholder="Around ₦150,000; calm colours, above the sofa" onChange={(e) => onChange({ ...design, budget: e.target.value })} /></label>
        <label>Measurements and who checked them<textarea className="ad-input" value={design.measurements} maxLength={1000} placeholder="Wall width 280 cm, sofa 210 cm. Client measured with a tape on 30 September." onChange={(e) => onChange({ ...design, measurements: e.target.value, measurementsConfirmed: false })} /></label>
        <label className="wall-check"><input type="checkbox" checked={design.measurementsConfirmed} disabled={!design.measurements.trim()} onChange={(e) => onChange({ ...design, measurementsConfirmed: e.target.checked })} /> Measurements checked with the client or installer</label>
        <small>Photo estimates help with composition. Confirm the measurements before accepting a design for production.</small>
      </div>
    </fieldset>
    <fieldset disabled={Boolean(uploading)}>
      <legend>2. Design options</legend>
      <div className="wall-tabs">
        {design.options.map((entry, i) => <button key={entry.id} type="button" className={i === active ? 'ad-btn ad-btn-primary' : 'ad-btn'} aria-pressed={i === active} onClick={() => onSelect(i)}>{entry.label || `Option ${i + 1}`}</button>)}
        {design.options.length < 3 ? <button type="button" className="ad-btn" onClick={onAdd}>+ Another option</button> : null}
      </div>
      <div className="wall-brief">
        <div><WallImage id={option.imageId} alt={`${option.label} mockup`} /><label>Upload this option's mockup<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => { void upload(e.target.files?.[0], 'option'); e.target.value = ''; }} /></label>
          {design.wallImageId ? <a className="ad-btn" href={`/try?wall=${encodeURIComponent(design.wallImageId)}`} target="_blank" rel="noreferrer">Create with the wall preview ↗</a> : null}
          <small>In the preview, download the image and upload it here. Existing mockups work too.</small>
        </div>
        <div className="wall-fields">
          <label>Option name<input className="ad-input" value={option.label} maxLength={80} onChange={(e) => patch({ label: e.target.value })} placeholder="Warm walnut trio" /></label>
          <label>What will be made and installed<textarea className="ad-input" maxLength={1500} value={option.specification} onChange={(e) => patch({ specification: e.target.value })} placeholder="Three 40 × 60 cm prints, walnut finish, 6 cm gaps. Bottom edge 25 cm above sofa. Installation included below." /></label>
          <p className="muted">The lines below price <strong>{option.label}</strong>. Each option keeps its own pieces and price.</p>
          {design.options.length > 1 ? <button type="button" className="ad-btn" onClick={onRemove}>Remove this option</button> : null}
        </div>
      </div>
    </fieldset>
    {uploading ? <p role="status">Preparing and saving the image…</p> : null}
    {error ? <p className="ad-fail" role="alert">{error}</p> : null}
  </section>;
}
