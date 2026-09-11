'use client';

import { useEffect, useRef, useState } from 'react';
import { Camera, Check, MessageCircle, Send, X } from '@/lib/icons';
import { useCart } from '@/components/cart';

const WHATSAPP = '2348168572880';

type Suggestion = { slug: string; name: string; sizeLabel: string; finish: string; price: string };
type Turn = {
  role: 'user' | 'assistant';
  content: string;
  suggestions?: Suggestion[];
  handoff?: boolean;
  /** Set on the customer's turn so the thread shows what they sent. */
  photo?: string;
  /** What the model measured against, shown so the estimate can be judged. */
  reference?: string;
  wallEstimate?: string;
  /** Their details reached the shop on this turn, and the customer is told so. */
  captured?: boolean;
};

/** What the two routes send back. Narrowed here because `Response.json()` is
 *  typed `unknown` under the Workers types this project compiles against. */
type Answer = {
  reply?: string;
  error?: string;
  suggestions?: Suggestion[];
  handoff?: boolean;
  reference?: string;
  wallEstimate?: string;
  lead?: { name: string; phone: string; summary: string } | null;
  /** True only when the enquiry actually reached the database. */
  captured?: boolean;
};

/**
 * A phone photograph is three to eight megabytes and none of that resolution
 * helps judge how wide a wall is. Downscaling in the browser makes the upload
 * quick on a Lagos connection and cuts the image tokens the model is billed
 * for, which is the difference between this being free to run and not.
 *
 * JPEG at 0.82 rather than PNG, because a photograph of a room has no flat
 * colour for PNG to win on.
 */
const MAX_EDGE = 1280;

function shrink(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('read failed'));
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error('decode failed'));
      image.onload = () => {
        const scale = Math.min(1, MAX_EDGE / Math.max(image.width, image.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(image.width * scale);
        canvas.height = Math.round(image.height * scale);
        const context = canvas.getContext('2d');
        if (!context) { reject(new Error('no canvas')); return; }
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      image.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

const OPENERS = [
  'What size fits a 3 metre wall?',
  'What do you have under 50,000?',
  'Do you deliver to Abuja?',
  'I need frames for a hotel',
];

export function Concierge() {
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const { add } = useCart();
  const endRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [turns, busy]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) { if (event.key === 'Escape') setOpen(false); }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  async function ask(question: string) {
    if (!question.trim() || busy) return;
    const history = turns.map((turn) => ({ role: turn.role, content: turn.content }));
    setTurns((current) => [...current, { role: 'user', content: question }]);
    setText(''); setBusy(true);
    try {
      const response = await fetch('/api/concierge', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ question, history }),
      });
      const data = await response.json() as Answer;
      const next: Turn = {
        role: 'assistant',
        content: data.reply || 'Sorry, try that again.',
        suggestions: data.suggestions ?? [],
        handoff: data.handoff,
      };

      // The whole commercial point of the widget. The row itself is written by
      // /api/concierge, on the server, where the number has already been
      // validated and where the browser cannot reach the enquiries table
      // directly. All this does is show the customer it landed.
      next.captured = data.captured === true;

      setTurns((current) => [...current, next]);
    } catch {
      setTurns((current) => [...current, {
        role: 'assistant',
        content: 'I could not reach the shop just then. Message us on WhatsApp and someone will help.',
        handoff: true,
      }]);
    } finally { setBusy(false); }
  }

  /**
   * The photograph goes to /api/fit, not /api/concierge, and its answer is not
   * pushed into `history`. The chat history is text the model re-reads on every
   * following turn, and paying to re-send an image on each one would quietly
   * multiply the cost of a long conversation.
   */
  async function sendPhoto(file: File) {
    if (busy) return;
    setBusy(true);
    let preview = '';
    try {
      preview = await shrink(file);
      setTurns((current) => [...current, { role: 'user', content: 'Here is my wall.', photo: preview }]);

      const response = await fetch('/api/fit', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ image: preview, note: text.trim() }),
      });
      const data = await response.json() as Answer;

      if (!response.ok) {
        setTurns((current) => [...current, { role: 'assistant', content: data.error || 'That photograph did not work.', handoff: true }]);
        return;
      }

      setTurns((current) => [...current, {
        role: 'assistant',
        content: data.reply || 'I could not read that one. Try a wider shot.',
        suggestions: data.suggestions ?? [],
        handoff: data.handoff,
        reference: data.reference,
        wallEstimate: data.wallEstimate,
      }]);
      setText('');
    } catch {
      setTurns((current) => [...current, {
        role: 'assistant',
        content: 'I could not read that photograph. Send it on WhatsApp and a person will look at it.',
        handoff: true,
      }]);
    } finally { setBusy(false); }
  }

  if (!open) {
    return (
      // "Ask about a frame" undersold it. This is the shop's front desk: it
      // answers support questions, helps people choose and buy, and takes a
      // name and number so nothing walks away untracked.
      <button type="button" className="conc-open" onClick={() => setOpen(true)} aria-label="Chat with the shop">
        <MessageCircle size={18} /> <span>Chat with the shop</span>
      </button>
    );
  }

  return (
    <aside className="conc" role="dialog" aria-label="Chat with The Frame Shop">
      <header>
        <div>
          <strong>The Frame Shop</strong>
          <small>Sizes, prices, delivery and orders</small>
        </div>
        <button type="button" onClick={() => setOpen(false)} aria-label="Close"><X size={18} /></button>
      </header>

      <div className="conc-thread">
        {turns.length === 0 ? (
          <>
            <div className="conc-msg bot">
              Hello. Tell me about the wall, or what you are looking for, and I will point you at
              something that fits. If you are not sure of the size, send a photograph of the wall
              with a door or a sofa in the shot and I will work it out.
            </div>
            <div className="conc-openers">
              {OPENERS.map((opener) => (
                <button type="button" key={opener} onClick={() => ask(opener)}>{opener}</button>
              ))}
            </div>
          </>
        ) : null}

        {turns.map((turn, index) => (
          <div key={index}>
            {turn.photo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="conc-shot" src={turn.photo} alt="The wall you sent" />
            ) : null}

            <div className={turn.role === 'user' ? 'conc-msg me' : 'conc-msg bot'}>{turn.content}</div>

            {turn.reference || turn.wallEstimate ? (
              <p className="conc-scale">
                {turn.wallEstimate ? <strong>{turn.wallEstimate}</strong> : null}
                {turn.reference ? <span>measured against the {turn.reference}</span> : null}
              </p>
            ) : null}

            {turn.suggestions?.length ? (
              <div className="conc-suggests">
                {turn.suggestions.map((item) => (
                  <div className="conc-card" key={item.slug}>
                    <div>
                      <strong>{item.name}</strong>
                      <small>{item.sizeLabel} · {item.finish}</small>
                    </div>
                    <span className="conc-price">{item.price}</span>
                    <div className="conc-card-actions">
                      <a href={`/shop/${item.slug}`}>View</a>
                      {/* The chat can only describe a size. This is where the
                          customer goes to actually see it, and it carries the
                          piece across so they land on the right one. */}
                      <a href={`/try?piece=${item.slug}`}>On your wall</a>
                      <button type="button" onClick={() => add(item.slug)}>Add to cart</button>
                    </div>
                  </div>
                ))}
              </div>
            ) : null}

            {turn.captured ? (
              <p className="conc-captured">
                <Check size={13} /> Saved. The shop has your details and will come back to you.
              </p>
            ) : null}

            {turn.handoff ? (
              <a
                className="conc-handoff"
                href={`https://wa.me/${WHATSAPP}?text=${encodeURIComponent('Hello! I was on the website and would like to speak to someone. ')}`}
                target="_blank"
                rel="noreferrer"
              >
                Talk to a person on WhatsApp →
              </a>
            ) : null}
          </div>
        ))}

        {busy ? (
          <div className="conc-msg bot">
            <span className="conc-dots" role="status" aria-label="Thinking"><i /><i /><i /></span>
          </div>
        ) : null}
        <div ref={endRef} />
      </div>

      <form className="conc-compose" onSubmit={(event) => { event.preventDefault(); ask(text); }}>
        {/* capture="environment" opens the rear camera straight away on a
            phone, which is where she says most of these photographs come from. */}
        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          capture="environment"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) sendPhoto(file);
          }}
        />
        <button
          type="button"
          className="conc-cam"
          onClick={() => fileRef.current?.click()}
          disabled={busy}
          aria-label="Send a photograph of your wall"
          title="Send a photograph of your wall"
        >
          <Camera size={16} />
        </button>
        <input
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="Ask, or send a photo of the wall"
          aria-label="Your question"
        />
        <button type="submit" disabled={busy || !text.trim()} aria-label="Send"><Send size={16} /></button>
      </form>
      <p className="conc-foot">Sizes from a photograph are an estimate. Leave your number and the shop will come back to you. A person confirms stock and delivery before you pay.</p>
    </aside>
  );
}
