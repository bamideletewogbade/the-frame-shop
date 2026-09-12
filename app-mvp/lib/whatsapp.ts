/**
 * The Meta Cloud API, and only the parts this shop needs.
 *
 * SERVER ONLY.
 *
 * WHY DIRECT AND NOT A LIBRARY OR A BSP. See docs/whatsapp-stack.md. Briefly:
 * the unofficial libraries (Baileys and friends) reverse-engineer WhatsApp Web,
 * and reported figures put a ban inside twelve months at around 68%. Ope's
 * number IS the business, so that is not a risk to take for free. A BSP adds a
 * markup for an HTTP call. Meta's Cloud API is hosted by Meta, free at the BSP
 * layer, and billed directly: no middleman between us and the platform.
 *
 * This file is about a hundred lines because that is genuinely all it takes.
 */

const GRAPH = 'https://graph.facebook.com/v21.0';

export function whatsappConfigured() {
  return Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_ID);
}

/**
 * Verifies the webhook signature.
 *
 * Meta signs every delivery with HMAC-SHA256 over the RAW body using the app
 * secret. Without this, the endpoint is a public URL that will run the agent,
 * write orders and spend model budget for anybody who finds it.
 *
 * THE RAW BODY MATTERS. Parse it first and re-serialise and the bytes differ,
 * the signature fails, and the failure looks like a Meta problem. The caller
 * must pass the exact text it received.
 */
export async function signatureValid(rawBody: string, header: string | null): Promise<boolean> {
  const secret = process.env.WHATSAPP_APP_SECRET;
  if (!secret) return false;
  if (!header?.startsWith('sha256=')) return false;

  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  );
  const signed = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(rawBody));
  const expected = Array.from(new Uint8Array(signed)).map((b) => b.toString(16).padStart(2, '0')).join('');
  const actual = header.slice('sha256='.length);

  if (expected.length !== actual.length) return false;
  let differences = 0;
  for (let index = 0; index < expected.length; index += 1) {
    differences |= expected.charCodeAt(index) ^ actual.charCodeAt(index);
  }
  return differences === 0;
}

/** Meta's one-time webhook handshake. */
export function verifyChallenge(url: URL): string | null {
  const token = process.env.WHATSAPP_VERIFY_TOKEN;
  if (!token) return null;
  if (url.searchParams.get('hub.mode') !== 'subscribe') return null;
  if (url.searchParams.get('hub.verify_token') !== token) return null;
  return url.searchParams.get('hub.challenge');
}

export type Inbound = { from: string; text: string; messageId: string; mediaId?: string };

/**
 * Fetches a photograph somebody sent, as a data URL.
 *
 * TWO REQUESTS, because Meta does not put the image in the webhook. The webhook
 * carries a media id; that id is exchanged for a short lived URL, and that URL
 * is then downloaded WITH THE ACCESS TOKEN attached. Fetching it without the
 * token returns a 401, which is the part that catches people out: it looks like
 * an ordinary URL and is not.
 *
 * Returns null rather than throwing. A photograph that cannot be fetched should
 * degrade to asking the customer to send it again, not break the conversation.
 */
export async function fetchMedia(mediaId: string, maxBytes = 4 * 1024 * 1024): Promise<string | null> {
  if (!whatsappConfigured()) return null;
  const token = process.env.WHATSAPP_TOKEN;

  try {
    const lookup = await fetch(`${GRAPH}/${mediaId}`, { headers: { authorization: `Bearer ${token}` } });
    if (!lookup.ok) throw new Error(`media lookup ${lookup.status}`);

    const meta = await lookup.json() as { url?: string; mime_type?: string; file_size?: number };
    if (!meta.url) throw new Error('no media url');

    // Checked before downloading rather than after. A 30MB video is not
    // something to pull into a Worker's memory to then reject.
    if (meta.file_size && meta.file_size > maxBytes) throw new Error('media too large');

    const mime = (meta.mime_type || 'image/jpeg').split(';')[0].toLowerCase();
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(mime)) throw new Error(`unsupported ${mime}`);

    const download = await fetch(meta.url, { headers: { authorization: `Bearer ${token}` } });
    if (!download.ok) throw new Error(`media download ${download.status}`);

    const bytes = new Uint8Array(await download.arrayBuffer());
    if (bytes.length > maxBytes) throw new Error('media too large');

    // Chunked, because String.fromCharCode with a spread of a few hundred
    // thousand bytes overflows the call stack.
    let binary = '';
    for (let index = 0; index < bytes.length; index += 8192) {
      binary += String.fromCharCode(...bytes.subarray(index, index + 8192));
    }

    return `data:${mime};base64,${btoa(binary)}`;
  } catch (error) {
    console.error('[whatsapp media]', error instanceof Error ? error.message : error);
    return null;
  }
}

/**
 * Pulls the messages out of a webhook payload.
 *
 * Meta nests these four deep and puts several unrelated things in the same
 * envelope, including delivery receipts and read receipts. Only actual inbound
 * messages are returned; a status update is not something to answer.
 */
export function parseInbound(payload: unknown): Inbound[] {
  const out: Inbound[] = [];
  const body = (payload ?? {}) as Record<string, unknown>;

  for (const entry of (body.entry as Record<string, unknown>[] | undefined) ?? []) {
    for (const change of (entry.changes as Record<string, unknown>[] | undefined) ?? []) {
      const value = (change.value ?? {}) as Record<string, unknown>;
      for (const message of (value.messages as Record<string, unknown>[] | undefined) ?? []) {
        const from = typeof message.from === 'string' ? message.from : '';
        const id = typeof message.id === 'string' ? message.id : '';
        if (!from || !id) continue;

        // Text, or the payload behind a button tap. A tap is a structured
        // reply the server can trust, which is why confirmations use buttons
        // rather than asking somebody to type yes.
        let text = '';
        let mediaId: string | undefined;

        if (message.type === 'text') {
          text = String(((message.text ?? {}) as Record<string, unknown>).body ?? '');
        } else if (message.type === 'interactive') {
          const interactive = (message.interactive ?? {}) as Record<string, unknown>;
          const reply = (interactive.button_reply ?? interactive.list_reply ?? {}) as Record<string, unknown>;
          text = String(reply.title ?? reply.id ?? '');
        } else if (message.type === 'image') {
          const image = (message.image ?? {}) as Record<string, unknown>;
          mediaId = typeof image.id === 'string' ? image.id : undefined;
          // The caption is what they said ABOUT the wall, which is often the
          // useful half: "above this sofa", "the empty bit on the left".
          text = String(image.caption ?? '') || 'Here is my wall.';
        }

        if (text || mediaId) out.push({ from, text, messageId: id, mediaId });
      }
    }
  }

  return out;
}

/** Sends a plain text reply. Free inside the 24-hour window, for now. */
export async function sendText(to: string, text: string): Promise<boolean> {
  if (!whatsappConfigured()) return false;

  const response = await fetch(`${GRAPH}/${process.env.WHATSAPP_PHONE_ID}/messages`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to,
      type: 'text',
      text: { body: text.slice(0, 4096), preview_url: false },
    }),
  });

  if (!response.ok) {
    console.error('[whatsapp send]', response.status, (await response.text()).slice(0, 300));
    return false;
  }
  return true;
}

/**
 * Sends a picture, by URL, with a caption.
 *
 * BY LINK RATHER THAN BY UPLOAD. Meta will fetch a publicly reachable URL
 * itself, which saves downloading the image into the Worker only to post it
 * straight back out, and saves holding a megabyte in memory on a runtime that
 * bills CPU. /api/preview is public precisely so this can work.
 *
 * The caption matters as much as the picture: a preview with no words is a
 * photograph somebody has to interpret, and the whole point is the size.
 */
export async function sendImage(to: string, imageUrl: string, caption = ''): Promise<boolean> {
  if (!whatsappConfigured()) return false;

  const response = await fetch(`${GRAPH}/${process.env.WHATSAPP_PHONE_ID}/messages`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to,
      type: 'image',
      image: { link: imageUrl, caption: caption.slice(0, 1024) },
    }),
  });

  if (!response.ok) {
    console.error('[whatsapp image]', response.status, (await response.text()).slice(0, 300));
    return false;
  }
  return true;
}

/**
 * Up to three buttons under a message.
 *
 * Worth using wherever a confirmation matters. A tap is unambiguous where
 * "yeah go on then" is not, it arrives as a payload the server can verify
 * rather than prose a model interpreted, and it is one message instead of the
 * three a misunderstanding costs.
 */
export async function sendButtons(to: string, text: string, buttons: Array<{ id: string; title: string }>): Promise<boolean> {
  if (!whatsappConfigured()) return false;

  const response = await fetch(`${GRAPH}/${process.env.WHATSAPP_PHONE_ID}/messages`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to,
      type: 'interactive',
      interactive: {
        type: 'button',
        body: { text: text.slice(0, 1024) },
        action: {
          // Meta's cap. More than three choices needs a list, not buttons.
          buttons: buttons.slice(0, 3).map((button) => ({
            type: 'reply',
            reply: { id: button.id.slice(0, 256), title: button.title.slice(0, 20) },
          })),
        },
      },
    }),
  });

  if (!response.ok) {
    console.error('[whatsapp buttons]', response.status, (await response.text()).slice(0, 300));
    return false;
  }
  return true;
}
