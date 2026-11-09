'use client';
import { useState } from 'react';
import type { Quote } from '@/data/admin-store';
import { quoteTotals } from '@/data/admin-store';
import { money } from '@/data/catalogue';
import { WallDesignReview } from './wall-design-review';

export function QuoteHistory({ id, revision }: { id: string; revision: number }) {
  const [history, setHistory] = useState<Quote[] | null>(null);
  const [error, setError] = useState('');
  if (revision < 2) return null;
  async function load() {
    if (history) return;
    try {
      const response = await fetch(`/api/admin/quotes?history=${encodeURIComponent(id)}`);
      const data = await response.json() as { history: Quote[]; error?: string };
      if (!response.ok) throw new Error(data.error || 'History could not be loaded.');
      setHistory(data.history);
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'History could not be loaded.'); }
  }
  return <details className="wall-original" onToggle={(event) => { if (event.currentTarget.open) void load(); }}>
    <summary>Previous revisions</summary>
    {error ? <p role="alert">{error}</p> : !history ? <p>Loading history…</p> : history.map((quote) => <details key={quote.revision}>
      <summary>Revision {quote.revision} · {money(quoteTotals(quote).total)}{quote.design ? ' · design options' : ''}</summary>
      {quote.design ? <WallDesignReview design={quote.design} selected="" rooms={quote.rooms} deliveryMinor={quote.deliveryMinor} depositPct={quote.depositPct} /> : <p>{quote.items.map((item) => `${item.name} ${item.sizeLabel} ×${item.qty}`).join(', ')}</p>}
      <p>{quote.note}</p>
    </details>)}
  </details>;
}
