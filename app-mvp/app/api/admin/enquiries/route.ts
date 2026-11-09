import { captureLead, setEnquiryStage } from '@/lib/repo';
import { dbError } from '@/lib/db';
import type { Enquiry } from '@/data/admin-store';

const STAGES = new Set<Enquiry['stage']>(['new', 'answered', 'quoted', 'ordered', 'lost']);

const CHANNELS = new Set<Enquiry['channel']>(['whatsapp', 'instagram', 'website']);

/**
 * Logging a message by hand: somebody asked on WhatsApp or Instagram and the
 * shop wants it on the list so it is not forgotten. A second message from the
 * same number updates that person's row rather than adding another.
 */
export async function POST(request: Request) {
  let input: Record<string, unknown>;
  try { input = (await request.json()) as Record<string, unknown>; } catch { return Response.json({ error: 'Send the message.' }, { status: 400 }); }
  const text = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
  const name = text(input.name, 80);
  const message = text(input.message, 1000);
  if (!name && !text(input.phone, 24)) return Response.json({ error: 'Add a name or a phone number.' }, { status: 400 });
  if (!message) return Response.json({ error: 'What did they ask about?' }, { status: 400 });
  const channel = CHANNELS.has(input.channel as Enquiry['channel']) ? input.channel as Enquiry['channel'] : 'whatsapp';
  try {
    const enquiry = await captureLead({ name, phone: text(input.phone, 24), channel, message });
    return Response.json({ enquiry }, { status: 201, headers: { 'cache-control': 'no-store' } });
  } catch (error) {
    console.error('[admin/enquiries POST]', error instanceof Error ? error.message : error);
    const { status, message: said } = dbError(error);
    return Response.json({ error: said }, { status });
  }
}

/** Moving an enquiry along: new, answered, quoted, ordered, lost. */
export async function PATCH(request: Request) {
  let input: unknown;
  try { input = await request.json(); } catch { return Response.json({ error: 'Send a change.' }, { status: 400 }); }
  const patch = (input ?? {}) as Record<string, unknown>;

  const id = typeof patch.id === 'string' ? patch.id.slice(0, 64) : '';
  if (!id) return Response.json({ error: 'Which enquiry?' }, { status: 400 });

  const stage = String(patch.stage ?? '') as Enquiry['stage'];
  if (!STAGES.has(stage)) return Response.json({ error: `Unknown stage: ${stage}` }, { status: 400 });

  try {
    const enquiry = await setEnquiryStage(id, stage);
    if (!enquiry) return Response.json({ error: 'That enquiry is not here any more.' }, { status: 404 });
    return Response.json({ enquiry }, { headers: { 'cache-control': 'no-store' } });
  } catch (error) {
    console.error('[admin/enquiries PATCH]', error instanceof Error ? error.message : error);
    const { status, message } = dbError(error);
    return Response.json({ error: message }, { status });
  }
}
