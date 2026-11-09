'use client';
import { useEffect, useState } from 'react';

export function WallImage({ id, token, alt }: { id: string; token?: string; alt: string }) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState(false);
  useEffect(() => {
    let live = true; let objectUrl = '';
    setUrl(''); setError(false);
    if (!id) return;
    const abort = new AbortController();
    fetch(token ? '/api/quote' : `/api/admin/wall-images?id=${encodeURIComponent(id)}`, token ? {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token, action: 'image', imageId: id }), signal: abort.signal,
    } : { signal: abort.signal }).then(async (response) => {
      if (!response.ok) throw new Error('Image unavailable');
      const blob = await response.blob();
      if (live) { objectUrl = URL.createObjectURL(blob); setUrl(objectUrl); }
    }).catch(() => { if (live) setError(true); });
    return () => { live = false; abort.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [id, token]);
  if (!id) return null;
  return url ? <img className="wall-image" src={url} alt={alt} /> : <p role="status">{error ? 'Image unavailable. Please reload before approving.' : 'Loading image…'}</p>;
}

export async function uploadWallImage(file: File): Promise<string> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('Choose a JPEG, PNG or WebP image.');
  if (file.size > 20 * 1024 * 1024) throw new Error('Choose a photo under 20 MB.');
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext('2d');
  if (!context) { bitmap.close(); throw new Error('This browser could not prepare the image.'); }
  context.fillStyle = '#fff'; context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height); bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', .86));
  if (!blob) throw new Error('This image could not be prepared.');
  const response = await fetch('/api/admin/wall-images', { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: blob });
  const result = await response.json() as { id: string; error?: string };
  if (!response.ok) throw new Error(result.error || 'Upload failed.');
  return result.id;
}
