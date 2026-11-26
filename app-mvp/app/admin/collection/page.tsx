'use client';

/**
 * Image collection: the pictures customers can pick in custom framing and
 * have printed, framed or on canvas.
 *
 * Uploading a picture is three steps, all from this page:
 *   1. read its pixel size and make a web copy (at most 1,600 px) in the browser,
 *   2. send the original straight to the private Blob store, with progress,
 *   3. save the record, with the web copy, to the database.
 * The original never passes through our server on the way in, so a 60 MB
 * file is fine; the web copy is what the shop page shows.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { upload } from '@vercel/blob/client';
import { AdminShell } from '@/components/admin-shell';
import { AdminFramingNav } from '@/components/admin-framing-nav';
import { ChevronLeft, ChevronRight, Download, ExternalLink, Eye, EyeOff, ImagePlus, Trash2 } from '@/lib/icons';
import { galleryPreviewUrl, sharpLimit, titleFromFile, type GalleryAdminImage } from '@/data/gallery';

type Job = { key: string; name: string; status: 'waiting' | 'reading' | 'uploading' | 'saving' | 'done' | 'failed'; percent: number; error?: string };

const ACCEPT = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_BYTES = 100 * 1024 * 1024;
const PREVIEW_SIDE = 1600;

/** Pixel size and a JPEG web copy under 2 MB, made without sending the file anywhere. */
async function readPicture(file: File): Promise<{ width: number; height: number; preview: Blob }> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.decoding = 'async';
    image.src = url;
    await image.decode();
    const width = image.naturalWidth;
    const height = image.naturalHeight;
    if (!width || !height) throw new Error('The picture could not be read.');
    const scale = Math.min(1, PREVIEW_SIDE / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('The picture could not be read.');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.86, 0.76, 0.64]) {
      const preview = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
      if (preview && preview.size <= 1_900_000) return { width, height, preview };
    }
    throw new Error('The web copy came out too large.');
  } catch (error) {
    throw new Error(error instanceof Error && error.message.startsWith('The ') ? error.message : 'This picture could not be opened. Save it as a JPG or PNG and try again.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

const megabytes = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
const safeName = (name: string) => name.toLowerCase().replace(/[^a-z0-9.]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '') || 'picture.jpg';

export default function Collection() {
  const [images, setImages] = useState<GalleryAdminImage[] | null>(null);
  const [storage, setStorage] = useState(true);
  const [error, setError] = useState('');
  const [jobs, setJobs] = useState<Job[]>([]);
  const [category, setCategory] = useState('');
  const [filter, setFilter] = useState<'all' | 'hidden' | string>('all');
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const running = useRef(false);
  const queue = useRef<Array<{ key: string; file: File; category: string }>>([]);

  useEffect(() => {
    fetch('/api/admin/gallery', { cache: 'no-store' })
      .then(async (response) => {
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(body.error || 'The collection could not load.');
        setImages(body.images); setStorage(Boolean(body.storage));
      })
      .catch((reason: Error) => { setImages([]); setError(reason.message); });
  }, []);

  const categories = useMemo(() => [...new Set((images ?? []).map((image) => image.category).filter(Boolean))].sort(), [images]);
  const shown = (images ?? []).filter((image) => filter === 'all' || (filter === 'hidden' ? !image.published : image.category === filter));
  const setJob = (key: string, patch: Partial<Job>) => setJobs((list) => list.map((job) => (job.key === key ? { ...job, ...patch } : job)));

  function add(files: FileList | File[] | null | undefined) {
    if (!files?.length) return;
    const fresh: Job[] = [];
    for (const file of Array.from(files)) {
      const key = `${file.name}-${file.size}-${Math.random().toString(36).slice(2, 7)}`;
      if (!ACCEPT.includes(file.type)) { fresh.push({ key, name: file.name, status: 'failed', percent: 0, error: 'Use a JPG, PNG or WebP file.' }); continue; }
      if (file.size > MAX_BYTES) { fresh.push({ key, name: file.name, status: 'failed', percent: 0, error: 'Files over 100 MB cannot be uploaded here.' }); continue; }
      fresh.push({ key, name: file.name, status: 'waiting', percent: 0 });
      queue.current.push({ key, file, category: category.trim() });
    }
    setJobs((list) => [...fresh, ...list.filter((job) => job.status !== 'done')]);
    void drain();
  }

  // One file at a time: a phone on mobile data copes, and progress stays honest.
  async function drain() {
    if (running.current) return;
    running.current = true;
    while (queue.current.length) {
      const { key, file, category: group } = queue.current.shift()!;
      try {
        setJob(key, { status: 'reading' });
        const picture = await readPicture(file);
        setJob(key, { status: 'uploading' });
        const blob = await upload(`collection/${safeName(file.name)}`, file, {
          access: 'private',
          handleUploadUrl: '/api/admin/gallery/upload',
          multipart: file.size > 20 * 1024 * 1024,
          onUploadProgress: ({ percentage }) => setJob(key, { percent: Math.round(percentage) }),
        });
        setJob(key, { status: 'saving', percent: 100 });
        const query = new URLSearchParams({
          url: blob.url, w: String(picture.width), h: String(picture.height), bytes: String(file.size),
          title: titleFromFile(file.name), category: group,
        });
        const response = await fetch(`/api/admin/gallery?${query}`, { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: picture.preview });
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(body.error || 'The picture could not be saved.');
        setImages((list) => [...(list ?? []), body.image]);
        setJob(key, { status: 'done' });
      } catch (reason) {
        const message = reason instanceof Error ? reason.message : 'The upload failed.';
        setJob(key, { status: 'failed', error: /storage is not connected/i.test(message) ? 'Image storage is not connected yet.' : message });
      }
    }
    running.current = false;
  }

  async function patch(image: GalleryAdminImage, change: Partial<Pick<GalleryAdminImage, 'title' | 'category' | 'published' | 'sort'>>) {
    const before = images;
    setImages((list) => (list ?? []).map((entry) => (entry.id === image.id ? { ...entry, ...change } : entry)));
    const response = await fetch('/api/admin/gallery', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: image.id, ...change }) });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) { setImages(before); setError(body.error || 'That change was not saved.'); return; }
    setError('');
    setImages((list) => (list ?? []).map((entry) => (entry.id === image.id ? body.image : entry)));
  }

  /** Swaps places with the neighbour in the full list, so the shop order follows. */
  async function move(image: GalleryAdminImage, step: -1 | 1) {
    const list = images ?? [];
    const index = list.findIndex((entry) => entry.id === image.id);
    const other = list[index + step];
    if (!other) return;
    // Swap the two sort numbers; if they were equal, nudge so the order really changes.
    const imageSort = other.sort === image.sort ? other.sort + step : other.sort;
    const otherSort = image.sort;
    const next = [...list];
    next[index] = { ...other, sort: otherSort };
    next[index + step] = { ...image, sort: imageSort };
    setImages(next);
    await Promise.all([
      fetch('/api/admin/gallery', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: other.id, sort: otherSort }) }),
      fetch('/api/admin/gallery', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: image.id, sort: imageSort }) }),
    ]).catch(() => setError('The new order was not saved. Refresh and try again.'));
  }

  async function remove(image: GalleryAdminImage) {
    if (!window.confirm(`Delete "${image.title}" from the collection? The original file is deleted too. Orders already placed keep their notes.`)) return;
    const response = await fetch(`/api/admin/gallery?id=${encodeURIComponent(image.id)}`, { method: 'DELETE' });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) { setError(body.error || 'The picture was not deleted.'); return; }
    setImages((list) => (list ?? []).filter((entry) => entry.id !== image.id));
  }

  const live = (images ?? []).filter((image) => image.published).length;
  return (
    <AdminShell current="/admin/framing-studio" title="Custom framing" lead="Pictures customers can choose in custom framing, printed and framed or on canvas.">
      <AdminFramingNav current="collection" />
      {error ? <p className="ad-fail" role="alert">{error}</p> : null}

      {!storage ? (
        <div className="ad-panel gc-setup">
          <header><h2>Connect image storage</h2><small>Needed once, before the first upload</small></header>
          <div className="row">
            <p>Print-quality originals are too large for the database, so they go to a private Vercel Blob store. In the Vercel project: <b>Storage</b>, <b>Create</b>, <b>Blob</b>, choose <b>Private</b>, then connect it to this project. Redeploy, and uploads switch on here.</p>
          </div>
        </div>
      ) : null}

      <div className="ad-panel">
        <header><h2>Add pictures</h2></header>
        <div className="row gc-add">
          <div className={dragging ? 'gc-drop is-over' : 'gc-drop'} aria-disabled={!storage}
            onDragOver={(e) => { e.preventDefault(); if (storage) setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => { e.preventDefault(); setDragging(false); if (storage) add(e.dataTransfer.files); }}>
            <button type="button" className="ad-btn ad-btn-primary gc-pick" disabled={!storage} onClick={() => input.current?.click()}>
              <ImagePlus size={20} aria-hidden="true" /> Add pictures
            </button>
            <span className="gc-drop-hint">or drop them here</span>
            <input ref={input} type="file" hidden multiple accept={ACCEPT.join(',')} onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
          </div>
          <label className="gc-category">
            <span>Group for these pictures <small>(optional)</small></span>
            <input className="ad-input" list="gc-categories" value={category} maxLength={40} placeholder="Abstract, Lagos, Faith…"
              onChange={(e) => setCategory(e.target.value)} />
            <datalist id="gc-categories">{categories.map((name) => <option key={name} value={name} />)}</datalist>
          </label>
        </div>
        {jobs.length ? (
          <ul className="gc-jobs" aria-live="polite">
            {jobs.map((job) => (
              <li key={job.key} className={`is-${job.status}`}>
                <span className="gc-job-name">{job.name}</span>
                <span className="gc-job-state">
                  {job.status === 'waiting' ? 'Waiting' : job.status === 'reading' ? 'Reading picture' : job.status === 'uploading' ? `Uploading ${job.percent}%`
                    : job.status === 'saving' ? 'Saving' : job.status === 'done' ? 'Added' : job.error}
                </span>
                <span className="gc-bar" aria-hidden="true"><i style={{ width: `${job.status === 'done' ? 100 : job.status === 'failed' ? 0 : job.percent}%` }} /></span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <div className="ad-panel">
        <header>
          <h2>The collection</h2>
          <small>
            {images ? `${live} on the website${images.length > live ? `, ${images.length - live} hidden` : ''}` : 'Loading…'}
            {images?.length ? <> · <a href="/custom" target="_blank" rel="noreferrer">See it as a customer <ExternalLink size={12} aria-hidden="true" /></a></> : null}
          </small>
        </header>
        {images?.length ? (
          <div className="row gc-filters" role="group" aria-label="Show">
            {['all', ...categories, ...(images.some((image) => !image.published) ? ['hidden'] : [])].map((name) => (
              <button type="button" key={name} aria-pressed={filter === name} onClick={() => setFilter(name)}>
                {name === 'all' ? 'All' : name === 'hidden' ? 'Hidden' : name}
              </button>
            ))}
          </div>
        ) : null}
        {images && !images.length && !error ? <p className="row muted">No pictures yet. Add the first ones above and they appear in custom framing straight away.</p> : null}
        <ul className="gc-grid">
          {shown.map((image) => {
            const limit = sharpLimit(image);
            const index = (images ?? []).findIndex((entry) => entry.id === image.id);
            return (
              <li key={image.id} className={image.published ? 'gc-card' : 'gc-card is-hidden'}>
                <div className="gc-thumb">
                  <img src={galleryPreviewUrl(image.id)} alt="" loading="lazy" />
                  {!image.published ? <span className="gc-flag">Hidden</span> : null}
                </div>
                <div className="gc-body">
                  <label><span className="sr-only">Title</span>
                    <input className="ad-input gc-title" defaultValue={image.title} maxLength={80} aria-label="Title"
                      onBlur={(e) => { const value = e.target.value.trim(); if (value && value !== image.title) void patch(image, { title: value }); }} />
                  </label>
                  <p className="gc-meta">
                    <span className={limit.width >= 8 ? 'gc-sharp' : 'gc-sharp is-low'}>
                      {limit.width >= 4 ? `Prints sharp up to ${limit.width} × ${limit.height}"` : 'Too small to print well'}
                    </span>
                  </p>
                  <button type="button" className="ad-btn gc-show" aria-pressed={image.published} onClick={() => void patch(image, { published: !image.published })}>
                    {image.published ? <><Eye size={16} aria-hidden="true" /> On the website</> : <><EyeOff size={16} aria-hidden="true" /> Hidden. Tap to show</>}
                  </button>
                  <details className="gc-more">
                    <summary>More</summary>
                    <label className="gc-category">Group
                      <input className="ad-input" list="gc-categories" defaultValue={image.category} maxLength={40} placeholder="None"
                        onBlur={(e) => { const value = e.target.value.trim(); if (value !== image.category) void patch(image, { category: value }); }} />
                    </label>
                    <div className="gc-actions">
                      <button type="button" className="ad-btn" aria-label={`Move ${image.title} earlier`} disabled={index <= 0} onClick={() => void move(image, -1)}><ChevronLeft size={16} aria-hidden="true" /> Earlier</button>
                      <button type="button" className="ad-btn" aria-label={`Move ${image.title} later`} disabled={index >= (images ?? []).length - 1} onClick={() => void move(image, 1)}>Later <ChevronRight size={16} aria-hidden="true" /></button>
                      <a className="ad-btn" href={`/api/admin/gallery/${image.id}/original`} aria-label={`Download the original of ${image.title}`}><Download size={16} aria-hidden="true" /> Original ({megabytes(image.originalBytes)})</a>
                      <button type="button" className="ad-btn gc-delete" aria-label={`Delete ${image.title}`} onClick={() => void remove(image)}><Trash2 size={16} aria-hidden="true" /> Delete</button>
                    </div>
                  </details>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </AdminShell>
  );
}
