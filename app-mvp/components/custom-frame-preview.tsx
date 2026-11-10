'use client';

import { useEffect, useRef, useState } from 'react';
import { Upload } from '@/lib/icons';
import { rooms } from '@/data/rooms';

const SCENES = rooms.filter((room) => ['living-room', 'bedroom'].includes(room.id));

export function CustomFramePreview({ width, height, photoUrl, color, finishName, mount = 'mat', onUpload }: {
  width: number; height: number; photoUrl: string; color: string; finishName: string; mount?: 'mat' | 'none'; onUpload: () => void;
}) {
  const [view, setView] = useState<'close' | 'wall'>('close');
  const [sceneId, setSceneId] = useState('living-room');
  const [ownRoom, setOwnRoom] = useState('');
  const [roomAspect, setRoomAspect] = useState(16 / 9);
  const [roomError, setRoomError] = useState('');
  const [position, setPosition] = useState({ x: 50, y: 30 });
  const [scale, setScale] = useState(30);
  const input = useRef<HTMLInputElement>(null);
  const room = SCENES.find((entry) => entry.id === sceneId) ?? SCENES[0];
  const customRoom = sceneId === 'own' && Boolean(ownRoom);
  const sized = width > 0 && height > 0;
  const aspect = customRoom ? roomAspect : 1376 / 768;
  const frameW = customRoom
    ? Math.min(scale, sized ? 90 * width / (height * aspect) : scale)
    : Math.min(90, width * room.placement.widthPerInch * 100);
  const frameH = sized ? frameW * height / width * aspect : 0;
  const x = customRoom ? position.x : room.placement.hang.x * 100;
  const y = customRoom ? position.y : room.placement.hang.y * 100 + frameH / 2;
  const left = Math.max(0, Math.min(100 - frameW, x - frameW / 2));
  const top = Math.max(0, Math.min(100 - frameH, y - frameH / 2));
  useEffect(() => () => { if (ownRoom) URL.revokeObjectURL(ownRoom); }, [ownRoom]);

  async function chooseRoom(file?: File) {
    if (!file) return;
    setRoomError('');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 30 * 1024 * 1024) {
      setRoomError('Choose a JPG, PNG or WebP room photo under 30 MB.'); return;
    }
    try {
      const image = await createImageBitmap(file);
      setRoomAspect(image.width / image.height); image.close();
      setOwnRoom(URL.createObjectURL(file)); setSceneId('own'); setView('wall');
      setPosition({ x: 50, y: 30 }); setScale(30);
    } catch { setRoomError('That room photo could not be opened. Try another picture.'); }
  }

  const picture = photoUrl ? <img src={photoUrl} alt="Your selected artwork" /> : (
    <div className="cf-art-placeholder"><span>YOUR<br />PICTURE<br />HERE</span><small>{sized ? `${width} × ${height}"` : 'Custom size'}</small></div>
  );
  const matStyle = mount === 'none' ? { padding: 0 } : undefined;

  return <section className="cf-preview" aria-label="Your frame preview">
    <div className="cf-preview-heading"><div><span className="cf-eyebrow">LIVE PREVIEW</span><h2>See your frame</h2></div>
      <div className="cf-views" role="group" aria-label="Preview view">
        <button type="button" aria-pressed={view === 'close'} onClick={() => setView('close')}>Studio</button>
        <button type="button" aria-pressed={view === 'wall'} onClick={() => setView('wall')}>In a room</button>
      </div>
    </div>
    {view === 'close' ? <div className="cf-studio">
      <div className="cf-studio-light" />
      {sized ? <div className="cf-studio-frame" style={{ aspectRatio: `${width}/${height}`, width: `${Math.min(70, 68 * width / height)}%`, borderColor: color, ...matStyle }}>{picture}</div> : <p>Enter width and height to preview your frame.</p>}
      {!photoUrl ? <button className="cf-preview-upload" type="button" onClick={onUpload}><Upload size={16} /> Add your picture</button> : null}
    </div> : <>
      <div className="cf-scene" style={{ aspectRatio: String(aspect) }}>
        <img className="cf-scene-photo" src={customRoom ? ownRoom : room.photo} alt={customRoom ? 'Your room' : `Sample ${room.name.toLowerCase()}`} />
        {sized ? <div className="cf-scene-frame" style={{ left: `${left}%`, top: `${top}%`, width: `${frameW}%`, aspectRatio: `${width}/${height}`, borderColor: color, ...matStyle }}>{picture}</div> : null}
        <span className="cf-scene-label">{customRoom ? 'Your space' : room.name}</span>
      </div>
      <div className="cf-room-options" role="group" aria-label="Choose a room">
        {SCENES.map((entry) => <button key={entry.id} type="button" aria-pressed={sceneId === entry.id} onClick={() => setSceneId(entry.id)}><img src={entry.photo} alt="" /><span>{entry.name}</span></button>)}
        {ownRoom ? <button type="button" aria-pressed={customRoom} onClick={() => setSceneId('own')}><img src={ownRoom} alt="" /><span>My room</span></button> : null}
        <button type="button" className="cf-own-room" onClick={() => input.current?.click()}><Upload size={18} /><span>{ownRoom ? 'Change room' : 'Use my room'}</span></button>
      </div>
      {customRoom ? <div className="cf-room-adjust">
        <label>Horizontal<input type="range" min="0" max="100" value={position.x} onChange={(event) => setPosition({ ...position, x: Number(event.target.value) })} /></label>
        <label>Vertical<input type="range" min="0" max="100" value={position.y} onChange={(event) => setPosition({ ...position, y: Number(event.target.value) })} /></label>
        <label>Preview scale<input type="range" min="8" max="70" value={scale} onChange={(event) => setScale(Number(event.target.value))} /></label>
      </div> : null}
    </>}
    <input hidden type="file" ref={input} accept="image/jpeg,image/png,image/webp" onChange={(event) => { void chooseRoom(event.target.files?.[0]); event.target.value = ''; }} />
    {roomError ? <p role="alert" className="cf-err">{roomError}</p> : null}
    <div className="cf-preview-caption">
      <span>{sized ? `${width} × ${height} inches` : 'Custom size'}</span>
      <span>{finishName} · {mount === 'mat' ? 'With white mat' : 'Edge to edge'}</span>
    </div>
  </section>;
}
