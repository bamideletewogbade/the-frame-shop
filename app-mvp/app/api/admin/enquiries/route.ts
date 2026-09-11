import { setEnquiryStage } from '@/lib/repo';
import { dbError } from '@/lib/db';
import type { Enquiry } from '@/data/admin-store';

const STAGES = new Set<Enquiry['stage']>(['new', 'answered', 'quoted', 'ordered', 'lost']);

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
