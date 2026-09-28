import { dbError } from '@/lib/db';
import { addJob, loadProduction, updateJob } from '@/lib/production';
import { JOB_STAGES, type JobStage } from '@/data/admin-store';

/**
 * The workshop board. Behind the passcode, like everything under /api/admin.
 *
 *   GET    the board (and gives new confirmed lines their cards)
 *   POST   { itemId } sends a ready made line to the workshop
 *   PATCH  { id, stage?, assignee?, note? } moves or annotates a card
 */

const STAGES = new Set<string>(JOB_STAGES.map((stage) => stage.id));
const noStore = { 'cache-control': 'no-store' };
const record = (input: unknown) => (input ?? {}) as Record<string, unknown>;
const text = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : undefined);

function failed(where: string, error: unknown) {
  console.error(`[admin/production ${where}]`, error instanceof Error ? error.message : error);
  const { status, message } = dbError(error);
  return Response.json({ error: message }, { status });
}

export async function GET() {
  try {
    return Response.json(await loadProduction(), { headers: noStore });
  } catch (error) { return failed('GET', error); }
}

export async function POST(request: Request) {
  let input: unknown;
  try { input = await request.json(); } catch { return Response.json({ error: 'Which line?' }, { status: 400 }); }
  const itemId = Math.round(Number(record(input).itemId));
  if (!Number.isFinite(itemId) || itemId <= 0) return Response.json({ error: 'Which line?' }, { status: 400 });
  try {
    await addJob(itemId);
    return Response.json(await loadProduction(), { headers: noStore });
  } catch (error) { return failed('POST', error); }
}

export async function PATCH(request: Request) {
  let input: unknown;
  try { input = await request.json(); } catch { return Response.json({ error: 'Send a change.' }, { status: 400 }); }
  const body = record(input);

  const id = Math.round(Number(body.id));
  if (!Number.isFinite(id) || id <= 0) return Response.json({ error: 'Which job?' }, { status: 400 });

  const stage = text(body.stage, 16);
  if (stage !== undefined && !STAGES.has(stage)) {
    return Response.json({ error: `Unknown stage: ${stage}` }, { status: 400 });
  }

  try {
    const result = await updateJob(id, {
      stage: stage as JobStage | undefined,
      assignee: text(body.assignee, 60),
      note: text(body.note, 300),
    });
    if (!result) return Response.json({ error: 'That job is not here any more.' }, { status: 404 });
    return Response.json(result, { headers: noStore });
  } catch (error) { return failed('PATCH', error); }
}
