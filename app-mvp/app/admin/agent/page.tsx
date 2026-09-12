'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { MessageSquare, Send, Sparkles } from '@/lib/icons';
import { AdminShell } from '@/components/admin-shell';

/**
 * The agent: try it, watch it, take over from it.
 *
 * THREE JOBS ON ONE SCREEN, because they are the same object seen three ways.
 *
 *   Try it      Send a message as a customer and see what the agent does,
 *               including WHICH TOOLS it reached for. A wrong answer with the
 *               right tool call is a prompt problem; a wrong answer with no
 *               tool call is a routing problem. Without that line you are
 *               guessing.
 *
 *   Watch it    Every conversation, newest first, with the last thing said.
 *
 *   Take over   Flip a conversation to a person and the agent goes silent
 *               immediately. This is checked before the model is called at all,
 *               so a handed over conversation cannot be talked over and costs
 *               nothing.
 *
 * The composer is deliberately two different things depending on that flag, and
 * says which: while the agent has it you are playing the CUSTOMER to test it;
 * once a person has taken over you are the SHOP, replying for real.
 */

type Conversation = {
  id: string; channel: string; phoneKey: string; handledBy: string;
  lastAt: string; customerName: string | null; lastMessage: string; messages: number;
};

type Turn = { direction: 'in' | 'out'; body: string; createdAt: string };

const CHANNEL: Record<string, string> = {
  whatsapp: 'WhatsApp', instagram: 'Instagram', website: 'Website', console: 'Test',
};

/** 8099887766 reads badly. 0809 988 7766 is a phone number. */
function prettyPhone(key: string) {
  if (key.length !== 10) return key;
  return `0${key.slice(0, 3)} ${key.slice(3, 6)} ${key.slice(6)}`;
}

function when(iso: string) {
  const then = new Date(`${iso}Z`).getTime();
  const minutes = Math.round((Date.now() - then) / 60_000);
  if (!Number.isFinite(minutes)) return '';
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  return `${Math.round(hours / 24)} day${Math.round(hours / 24) === 1 ? '' : 's'} ago`;
}

export default function AdminAgent() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState('');
  const [phone, setPhone] = useState('08099887766');
  const [busy, setBusy] = useState(false);
  const [tools, setTools] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [image, setImage] = useState<{ url: string; caption: string } | null>(null);
  const [failed, setFailed] = useState('');
  const thread = useRef<HTMLDivElement>(null);
  const threadWrap = useRef<HTMLElement>(null);

  /**
   * On a phone the list sits above the thread, so tapping a conversation
   * selected something the reader could not see and looked like nothing had
   * happened. On a desktop the two are side by side and there is nothing to
   * scroll to, hence the width check.
   */
  const openConversation = useCallback((id: string) => {
    setOpenId(id);
    setTools([]);
    setNote('');
    if (window.innerWidth <= 900) {
      requestAnimationFrame(() => threadWrap.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    }
  }, []);

  const open = conversations.find((entry) => entry.id === openId) ?? null;

  const loadList = useCallback(async () => {
    try {
      const data = await (await fetch('/api/admin/agent-console')).json() as { conversations?: Conversation[]; error?: string };
      if (data.error) { setFailed(data.error); return; }
      setConversations(data.conversations ?? []);
    } catch { setFailed('The agent screen could not be loaded.'); }
  }, []);

  useEffect(() => { loadList(); }, [loadList]);

  const loadTurns = useCallback(async (id: string) => {
    const data = await (await fetch(`/api/admin/agent-console?id=${id}`)).json() as { turns?: Turn[] };
    setTurns(data.turns ?? []);
  }, []);

  useEffect(() => { if (openId) loadTurns(openId); }, [openId, loadTurns]);

  // Keeps the newest message in view as the thread grows.
  useEffect(() => {
    if (thread.current) thread.current.scrollTop = thread.current.scrollHeight;
  }, [turns]);

  async function send() {
    const text = draft.trim();
    if (!text || busy) return;
    setBusy(true); setFailed(''); setNote(''); setTools([]); setImage(null);

    // Shown immediately. A message that sits in the box for four seconds while
    // a model thinks reads as a broken button.
    const mine: Turn = {
      direction: open?.handledBy === 'human' ? 'out' : 'in',
      body: text,
      createdAt: new Date().toISOString().slice(0, 19),
    };
    setTurns((current) => [...current, mine]);
    setDraft('');

    try {
      const asStaff = open?.handledBy === 'human' && openId;
      const response = await fetch('/api/admin/agent-console', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(asStaff
          ? { conversationId: openId, staffText: text }
          : { phone: open ? open.phoneKey : phone, text }),
      });
      const data = await response.json() as {
        error?: string; reply?: string | null; note?: string;
        usedTools?: string[]; turns?: Turn[]; conversationId?: string;
        image?: { url: string; caption: string } | null;
      };

      if (data.error) { setFailed(data.error); return; }
      if (data.note) setNote(data.note);
      if (data.usedTools) setTools(data.usedTools);
      if (data.turns) setTurns(data.turns);
      // Shown as the customer would see it. A preview that is only a URL in a
      // log tells you nothing about whether the frame is the right size.
      setImage(data.image ?? null);
      if (data.conversationId && !openId) setOpenId(data.conversationId);
      loadList();
    } catch {
      setFailed('That did not send.');
    } finally { setBusy(false); }
  }

  async function setHandledBy(handledBy: 'agent' | 'human') {
    if (!openId) return;
    await fetch('/api/admin/agent-console', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: openId, handledBy }),
    });
    loadList();
  }

  return (
    <AdminShell
      current="/admin/agent"
      title="Agent"
      lead="Try the assistant, read what it has been saying, and take over when you want to."
    >
      {failed ? <p className="ad-fail" role="alert">{failed}</p> : null}

      <div className="ag-layout">
        <aside className="ag-list">
          <header>
            <h2>{conversations.length} conversation{conversations.length === 1 ? '' : 's'}</h2>
            <button type="button" className="ad-btn" onClick={() => { setOpenId(null); setTurns([]); setTools([]); }}>
              New test
            </button>
          </header>

          {conversations.length === 0 ? (
            <p className="ag-empty">Nobody has messaged yet. Start a test below.</p>
          ) : conversations.map((entry) => (
            <button
              type="button"
              key={entry.id}
              className={entry.id === openId ? 'ag-row on' : 'ag-row'}
              onClick={() => { openConversation(entry.id); setImage(null); }}
            >
              <span className="ag-who">
                <strong>{entry.customerName ?? prettyPhone(entry.phoneKey)}</strong>
                <em className={`ag-chan c-${entry.channel}`}>{CHANNEL[entry.channel] ?? entry.channel}</em>
                {entry.handledBy === 'human' ? <em className="ag-chan human">You</em> : null}
              </span>
              <small>{entry.lastMessage || 'No messages yet'}</small>
              <small className="ag-when">{when(entry.lastAt)} &middot; {entry.messages} messages</small>
            </button>
          ))}
        </aside>

        <section className="ag-thread-wrap" ref={threadWrap}>
          <header className="ag-thread-head">
            <div>
              <strong>{open ? (open.customerName ?? prettyPhone(open.phoneKey)) : 'New test conversation'}</strong>
              <small>
                {open
                  ? `${CHANNEL[open.channel] ?? open.channel} · ${prettyPhone(open.phoneKey)}`
                  : 'Pick a number to pretend to be'}
              </small>
            </div>

            {open ? (
              open.handledBy === 'human' ? (
                <button type="button" className="ad-btn" onClick={() => setHandledBy('agent')}>
                  Give it back to the agent
                </button>
              ) : (
                <button type="button" className="ad-btn ad-btn-primary" onClick={() => setHandledBy('human')}>
                  Take over
                </button>
              )
            ) : (
              <input
                className="ad-input ag-phone" value={phone} inputMode="tel" aria-label="Phone number to test as"
                onChange={(event) => setPhone(event.target.value)}
              />
            )}
          </header>

          <div className="ag-thread" ref={thread}>
            {turns.length === 0 ? (
              <p className="ag-empty">
                Send a message as a customer and see what the assistant does with it.
              </p>
            ) : turns.map((turn, index) => (
              <div className={turn.direction === 'in' ? 'ag-msg them' : 'ag-msg us'} key={`${turn.createdAt}-${index}`}>
                {turn.body}
              </div>
            ))}
            {image ? (
              <figure className="ag-preview">
                <img src={image.url} alt={image.caption} />
                <figcaption>{image.caption}</figcaption>
              </figure>
            ) : null}
            {busy ? <div className="ag-msg us ag-thinking"><span /><span /><span /></div> : null}
          </div>

          {/* The line that makes a wrong answer diagnosable. */}
          {tools.length > 0 ? (
            <p className="ag-tools">
              <Sparkles size={12} /> {tools.join(' → ')}
            </p>
          ) : null}
          {note ? <p className="ag-note">{note}</p> : null}

          <div className="ag-compose">
            <input
              className="ad-input"
              value={draft}
              placeholder={open?.handledBy === 'human' ? 'Reply as the shop' : 'Type as the customer'}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => { if (event.key === 'Enter') send(); }}
            />
            <button type="button" className="ad-btn ad-btn-primary" onClick={send} disabled={busy || !draft.trim()}>
              <Send size={14} /> {busy ? 'Thinking' : 'Send'}
            </button>
          </div>

          <p className="ag-hint">
            {open?.handledBy === 'human'
              ? 'You are replying as the shop. The assistant stays quiet until you give it back.'
              : 'You are typing as the customer, to test the assistant.'}
          </p>
        </section>
      </div>

      <p className="ov-caveat">
        <MessageSquare size={13} style={{ verticalAlign: -2 }} /> WhatsApp is not connected yet, so
        nothing here reaches a real phone. Everything else is real: the same assistant, the same
        catalogue, the same orders. An order placed here appears in <a href="/admin/orders">Orders</a>.
      </p>
    </AdminShell>
  );
}
