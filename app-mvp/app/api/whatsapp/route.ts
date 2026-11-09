import { AI_ENABLED } from '@/lib/features';
import { handleMessage } from '@/lib/agent';
import { fetchMedia, parseInbound, sendImage, sendText, signatureValid, verifyChallenge, whatsappConfigured } from '@/lib/whatsapp';

/**
 * Meta's webhook.
 *
 * GET is the one-time handshake. POST is every inbound message.
 *
 * ANSWER FAST, WORK AFTER. Meta redelivers anything it does not get a quick 200
 * for, and a model call plus a database write can exceed that on a bad day. So
 * this acknowledges immediately and does the thinking afterwards. The
 * idempotency in lib/conversations means a redelivery that slips through anyway
 * is dropped rather than answered twice.
 *
 * PUBLIC AND UNAUTHENTICATED BY NECESSITY, which is why the signature check is
 * not optional. Without it this is a URL that runs an AI agent, writes orders
 * and spends the shop's budget for anybody who finds it.
 */

export async function GET(request: Request) {
  const challenge = verifyChallenge(new URL(request.url));
  if (challenge === null) return new Response('Forbidden', { status: 403 });
  return new Response(challenge, { status: 200, headers: { 'content-type': 'text/plain' } });
}

export async function POST(request: Request) {
  // The RAW text, not a parsed and re-serialised copy. Meta signs the exact
  // bytes it sent, and re-serialising changes them.
  const raw = await request.text();

  if (!await signatureValid(raw, request.headers.get('x-hub-signature-256'))) {
    console.warn('[whatsapp] rejected a delivery with a bad signature');
    return new Response('Forbidden', { status: 403 });
  }

  // AI off: Meta still gets its 200 so it stops retrying, but no agent runs and
  // nothing is sent back automatically. Messages are answered by a person in
  // the WhatsApp app. See lib/features.ts.
  if (!AI_ENABLED) return new Response('OK', { status: 200 });

  let payload: unknown;
  try { payload = JSON.parse(raw); } catch { return new Response('OK', { status: 200 }); }

  const inbound = parseInbound(payload);

  // Meta gets its 200 immediately. Everything below runs after the response is
  // already on its way, which is what waitUntil is for on Workers.
  const work = (async () => {
    for (const message of inbound) {
      try {
        // Meta does not put the photograph in the webhook, only an id, and the
        // download needs the access token. Fetched before the agent runs so the
        // picture is available on the same turn the customer sent it.
        const image = message.mediaId ? await fetchMedia(message.mediaId) : undefined;

        const reply = await handleMessage({
          phone: message.from,
          text: message.text,
          channel: 'whatsapp',
          externalId: message.messageId,
          image: image ?? undefined,
        });
        // Null means a duplicate delivery or a conversation a person has taken
        // over. Both mean say nothing.
        if (reply && whatsappConfigured()) {
          await sendText(message.from, reply.text);
          // The picture follows the words. Meta fetches the link itself, so a
          // megabyte never passes through this Worker.
          if (reply.image) await sendImage(message.from, reply.image.url, reply.image.caption);
        }
      } catch (error) {
        console.error('[whatsapp handle]', error instanceof Error ? error.message : error);
      }
    }
  })();

  const context = (globalThis as { __cfCtx?: { waitUntil?: (promise: Promise<unknown>) => void } }).__cfCtx;
  if (context?.waitUntil) context.waitUntil(work); else await work;

  return new Response('OK', { status: 200 });
}
