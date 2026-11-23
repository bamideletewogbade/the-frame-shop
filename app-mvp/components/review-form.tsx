'use client';

import { useId, useState } from 'react';
import { Camera, Star } from '@/lib/icons';
import { ASPECTS, REVIEW_TEXT_MAX, type Review } from '@/data/reviews';

const WORDS = ['', 'Poor', 'Not great', 'Good', 'Very good', 'Excellent'];
const MAX_PHOTO = 2 * 1024 * 1024;

/** Five stars that work as radio buttons, so a keyboard and a screen reader can use them too. */
function StarPicker({ label, value, onChange, required }: { label: string; value: number; onChange: (n: number) => void; required?: boolean }) {
  const name = useId();
  return (
    <fieldset className="rv-stars">
      <legend>{label}{required ? null : <small> (optional)</small>}</legend>
      <div className="rv-star-row">
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className={n <= value ? 'on' : ''}>
            <input type="radio" name={name} value={n} checked={value === n} required={required && n === 1}
              onChange={() => onChange(n)} />
            <Star size={30} aria-hidden="true" />
            <span className="sr-only">{n} star{n === 1 ? '' : 's'}, {WORDS[n]}</span>
          </label>
        ))}
        <span className="rv-star-word" aria-hidden="true">{WORDS[value]}</span>
      </div>
    </fieldset>
  );
}

/**
 * Shrinks a big phone photo to fit under 2 MB before it is sent, so a picture
 * straight off the camera still goes through on a slow connection.
 */
async function shrink(file: File): Promise<Blob> {
  if (file.size <= MAX_PHOTO && /^image\/(jpeg|png)$/.test(file.type)) return file;
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('photo'))), 'image/jpeg', 0.85));
}

export function ReviewForm({ token, suggestedName, existing, googleUrl }: { token: string; suggestedName: string; existing: Review | null; googleUrl?: string }) {
  const [rating, setRating] = useState(existing?.rating ?? 0);
  const [aspects, setAspects] = useState<Record<string, number>>({
    productRating: existing?.productRating ?? 0,
    deliveryRating: existing?.deliveryRating ?? 0,
    serviceRating: existing?.serviceRating ?? 0,
  });
  const [body, setBody] = useState(existing?.body ?? '');
  const [name, setName] = useState(existing?.name ?? suggestedName);
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [preview, setPreview] = useState('');
  const [keepPhoto, setKeepPhoto] = useState(Boolean(existing?.hasPhoto));
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState('');

  async function choosePhoto(file: File | undefined) {
    setError('');
    if (!file) return;
    try {
      const small = await shrink(file);
      if (small.size > MAX_PHOTO) throw new Error('size');
      setPhoto(small);
      setPreview(URL.createObjectURL(small));
      setKeepPhoto(false);
    } catch {
      setError('That photo could not be used. Try a JPEG or PNG under 2 MB.');
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    if (!rating) { setError('Choose a star rating for your order.'); return; }
    if (!name.trim()) { setError('Add the name to show with your review.'); return; }
    setState('sending');
    const form = new FormData();
    form.set('token', token);
    form.set('rating', String(rating));
    for (const [key, value] of Object.entries(aspects)) if (value) form.set(key, String(value));
    form.set('body', body.trim());
    form.set('name', name.trim());
    form.set('keepPhoto', keepPhoto ? 'yes' : 'no');
    if (photo) form.set('photo', photo, 'photo.jpg');
    try {
      const response = await fetch('/api/reviews', { method: 'POST', body: form });
      const data = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(data.error || 'That did not send. Try again.');
      setState('sent');
    } catch (failure) {
      setState('idle');
      setError(failure instanceof Error ? failure.message : 'That did not send. Try again.');
    }
  }

  if (state === 'sent') {
    return (
      <div className="rv-done" role="status">
        <h2>Thank you{name.trim() ? `, ${name.trim().split(/[\s,]+/)[0]}` : ''}.</h2>
        <p>We have your review. It will appear on the website once we have read it.</p>
        {/* Offered to everyone, whatever they rated: Google does not allow asking only happy customers. */}
        {googleUrl ? (
          <p className="rv-google">Would you also share it on Google? It helps other people in Lagos find us.
            <a className="btn btn-solid" href={googleUrl} target="_blank" rel="noreferrer">Review us on Google</a>
          </p>
        ) : null}
        <a className="btn btn-line" href="/shop">Back to the shop</a>
      </div>
    );
  }

  return (
    <form className="rv-form" onSubmit={submit} noValidate>
      {existing ? <p className="rv-note">You reviewed this order before. Sending again replaces that review.</p> : null}

      <StarPicker label="Your order overall" value={rating} onChange={setRating} required />

      <div className="rv-aspects">
        {ASPECTS.map((aspect) => (
          <StarPicker key={aspect.key} label={aspect.label} value={aspects[aspect.key]}
            onChange={(n) => setAspects((current) => ({ ...current, [aspect.key]: n }))} />
        ))}
      </div>

      <label className="rv-field">
        <span>Tell us more <small>(optional)</small></span>
        <textarea className="acc-input" rows={5} maxLength={REVIEW_TEXT_MAX} value={body}
          placeholder="How does it look on your wall? How was the delivery?"
          onChange={(e) => setBody(e.target.value)} />
        <small className="rv-count">{body.length} / {REVIEW_TEXT_MAX}</small>
      </label>

      <div className="rv-field">
        <span>A photo of it on your wall <small>(optional)</small></span>
        {preview || keepPhoto ? (
          <div className="rv-photo">
            {preview ? <img src={preview} alt="Your photo" /> : <p className="rv-note">Your earlier photo is kept.</p>}
            <button type="button" className="btn btn-line" onClick={() => { setPhoto(null); setPreview(''); setKeepPhoto(false); }}>Remove photo</button>
          </div>
        ) : (
          <label className="btn btn-line rv-photo-pick">
            <Camera size={16} aria-hidden="true" /> Add a photo
            <input type="file" className="sr-only" accept="image/jpeg,image/png,image/*" onChange={(e) => choosePhoto(e.target.files?.[0])} />
          </label>
        )}
      </div>

      <label className="rv-field">
        <span>Your name as it will show</span>
        <input className="acc-input" value={name} maxLength={60} required autoComplete="off" onChange={(e) => setName(e.target.value)} />
        <small>First name and area is plenty, for example &ldquo;{suggestedName}&rdquo;.</small>
      </label>

      {error ? <p className="rv-error" role="alert">{error}</p> : null}
      <button type="submit" className="btn btn-solid" disabled={state === 'sending'}>
        {state === 'sending' ? 'Sending…' : 'Send my review'}
      </button>
    </form>
  );
}
