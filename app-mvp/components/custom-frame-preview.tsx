'use client';

import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Upload } from '@/lib/icons';
import { artworkUrl, categories, money, type Product } from '@/data/catalogue';
import { blockSize } from '@/lib/stage';
import { AddToBag } from '@/components/cart';

export function CustomFramePreview({ width, height, photoUrl, color, finishName, mount = 'mat', onUpload, pieces = [], allowSpacePreview = true, canvas = false }: {
  width: number; height: number; photoUrl: string; color: string; finishName: string; mount?: 'mat' | 'none'; onUpload: () => void;
  /** Canvas print only: no frame or mat, drawn as a stretched canvas with a visible edge. */
  canvas?: boolean;
  pieces?: Product[]; allowSpacePreview?: boolean;
}) {
  const [view, setView] = useState<'studio' | 'space'>('studio');
  const [room, setRoom] = useState('');
  const [aspect, setAspect] = useState(1);
  const [error, setError] = useState('');
  const [selection, setSelection] = useState('');
  const [filter, setFilter] = useState('all');
  const [position, setPosition] = useState({ x: 50, y: 50 });
  const [scale, setScale] = useState(55);
  const stage = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const uploadVersion = useRef(0);
  const drag = useRef<{ mode: 'move' | 'resize'; x: number; y: number; left: number; top: number; scale: number } | null>(null);
  const inSpace = view === 'space' && allowSpacePreview;
  // With the space preview off this is a plain picture of the frame: nothing to drag, no tools.
  const plain = !allowSpacePreview;
  const product = inSpace ? pieces.find((p) => p.slug === selection) : undefined;
  const block = product ? blockSize(product.dims) : null;
  const w = product ? block?.blockWidth ?? 0 : width;
  const h = product ? block?.blockHeight ?? 0 : height;
  const sized = w > 0 && h > 0;
  const canvasAspect = inSpace && room ? aspect : plain ? 4 / 3 : 1;
  const frameW = sized ? Math.min(plain ? 70 : scale, 86 * w / (h * canvasAspect)) : 0;
  const frameH = sized ? frameW * h / w * canvasAspect : 0;
  const left = Math.max(2, Math.min(98 - frameW, position.x - frameW / 2));
  const top = Math.max(2, Math.min(98 - frameH, position.y - frameH / 2));
  useEffect(() => () => { if (room) URL.revokeObjectURL(room); }, [room]);
  useEffect(() => () => { uploadVersion.current++; }, []);
  function reset() { setPosition({ x: 50, y: 50 }); setScale(inSpace ? 30 : 55); }
  async function chooseRoom(file?: File) {
    if (!file) return;
    const version = ++uploadVersion.current;
    setError('');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 30 * 1024 * 1024) {
      setError('Choose a JPG, PNG or WebP photo under 30 MB.'); return;
    }
    try {
      const bitmap = await createImageBitmap(file);
      if (version !== uploadVersion.current) { bitmap.close(); return; }
      setAspect(bitmap.width / bitmap.height); bitmap.close();
      setRoom(URL.createObjectURL(file)); setPosition({ x: 50, y: 40 }); setScale(30);
    } catch { if (version === uploadVersion.current) setError('That photo could not be opened. Try another picture.'); }
  }
  function start(event: PointerEvent<HTMLDivElement>, mode: 'move' | 'resize') {
    if (event.button !== 0) return;
    event.preventDefault(); event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { mode, x: event.clientX, y: event.clientY, left: left + frameW / 2, top: top + frameH / 2, scale: frameW };
  }
  function move(event: PointerEvent<HTMLDivElement>) {
    const d = drag.current; const box = stage.current?.getBoundingClientRect();
    if (!d || !box) return;
    const dx = (event.clientX - d.x) / box.width * 100;
    const dy = (event.clientY - d.y) / box.height * 100;
    if (d.mode === 'resize') setScale(Math.max(8, Math.min(86, d.scale + dx * 2)));
    else setPosition({ x: Math.max(0, Math.min(100, d.left + dx)), y: Math.max(0, Math.min(100, d.top + dy)) });
  }
  const source = product ? artworkUrl(product.image) : photoUrl;
  const visiblePieces = pieces.filter((p) => filter === 'all' || categories.find((c) => c.id === p.categoryId)?.aisle === filter);
  return <section className="cf-preview" aria-label="Your frame preview">
    {plain ? null : <div className="cf-preview-heading"><div><span className="cf-eyebrow">MAKE ROOM FOR SOMETHING PERSONAL</span><h2>{inSpace ? 'Style your space' : 'See it before you order'}</h2></div></div>}
    {allowSpacePreview ? <div className="cf-views" role="group" aria-label="Preview view">
      <button type="button" aria-pressed={!inSpace} onClick={() => { setView('studio'); setScale(55); setPosition({ x: 50, y: 50 }); }}>Studio</button>
      {allowSpacePreview ? <button type="button" aria-pressed={inSpace} onClick={() => { setView('space'); setScale(30); }}>Your space</button> : null}
    </div> : null}
    {inSpace && !room ? <div className="cf-space-empty"><Upload size={28} /><h3>Start with your space</h3><p>Upload a photo, then try your custom frame or a piece from the store.</p><button className="btn btn-solid" type="button" onClick={() => input.current?.click()}>Upload your space</button><small>Your space photo stays in this browser.</small></div> : <>
      <div ref={stage} className={`cf-studio cf-interactive ${inSpace ? 'is-space' : ''} ${plain ? 'is-plain' : ''}`} style={{ aspectRatio: String(canvasAspect) }}>
        {inSpace ? <img className="cf-space-photo" src={room} alt="Your uploaded space" draggable={false} /> : <div className="cf-studio-light" />}
        {sized ? <div className={`cf-studio-frame cf-movable ${product ? 'is-store-piece' : ''} ${canvas && !product ? 'is-canvas' : ''}`} aria-label={product?.name ?? 'Custom frame'}
          onPointerDown={plain ? undefined : (e) => start(e, 'move')} onPointerMove={plain ? undefined : move} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }} onLostPointerCapture={() => { drag.current = null; }}
          style={{ left: `${left}%`, top: `${top}%`, width: `${frameW}%`, height: `${frameH}%`, borderColor: color, ...(product || mount === 'none' || canvas ? { padding: 0 } : {}) }}>
          {source ? <img src={source} alt={product?.name ?? 'Your selected artwork'} draggable={false} /> : <><img className="cf-sample-art" src="/artwork/sample-print.svg" alt="" draggable={false} /><span className="cf-sample-tag">Sample. Add your artwork</span></>}
          {plain ? null : <div className="cf-resize-handle" aria-hidden="true" onPointerDown={(e) => start(e, 'resize')} />}
        </div> : <p>Enter width and height to preview your frame.</p>}
      </div>
      {plain ? null : <div className="cf-preview-tools"><button type="button" onClick={reset}>Reset placement</button>{inSpace ? <button type="button" onClick={() => input.current?.click()}>Change space photo</button> : <button type="button" onClick={onUpload}>{photoUrl ? 'Change artwork' : 'Add your artwork'}</button>}</div>}
    </>}
    {inSpace && room ? <div className="cf-store-picker">
      <h3>What would you like to try?</h3>
      <label>Preview piece<select value={selection} onChange={(e) => { setSelection(e.target.value); reset(); }}><option value="">My custom frame</option>{pieces.map((p) => <option value={p.slug} key={p.slug}>{p.name} · {money(p.priceMinor)}</option>)}</select></label>
      <div className="cf-views" role="group" aria-label="Store category">{['all', 'frames', 'decor'].map((f) => <button type="button" key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>{f === 'all' ? 'All pieces' : f === 'frames' ? 'Wall art' : 'Decor'}</button>)}</div>
      <div className="cf-store-grid">{visiblePieces.map((p) => <button type="button" key={p.slug} aria-pressed={selection === p.slug} onClick={() => { setSelection(p.slug); reset(); }}><img src={artworkUrl(p.image)} alt="" loading="lazy" /><span>{p.name}<small>{money(p.priceMinor)}</small></span></button>)}</div>
      {!visiblePieces.length ? <p>No pieces in this category are ready for space preview yet. <a href="/shop">Browse the store</a>.</p> : null}
      {product ? <div className="cf-selected-product"><strong>{product.name}</strong><p>{product.sizeLabel} · {money(product.priceMinor)}</p><AddToBag slug={product.slug} label="Add store piece to bag" /><a href={`/shop/${product.slug}`}>View product details</a><small>This store piece is separate from the custom frame configured beside the preview.</small></div> : null}
      <p className="cf-preview-help">A visual arrangement only. Check product measurements against your space before ordering.</p>
    </div> : null}
    <input hidden type="file" ref={input} accept="image/jpeg,image/png,image/webp" onChange={(e) => { void chooseRoom(e.target.files?.[0]); e.target.value = ''; }} />
    {error ? <p role="alert" className="cf-err">{error}</p> : null}
    <div className="cf-preview-caption"><span>{product ? product.sizeLabel : sized ? `${width} × ${height} inches` : 'Custom size'}</span><span>{product ? product.finish : canvas ? 'Canvas print · Unframed' : `${finishName} · ${mount === 'mat' ? 'With white mat' : 'Edge to edge'}`}</span></div>
  </section>;
}
