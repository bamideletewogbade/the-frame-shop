import { recordExpense, deleteExpense } from '@/lib/repo';
import { EXPENSE_CATEGORIES } from '@/lib/metrics';
import { dbError } from '@/lib/db';
import { lagosToday } from '@/data/admin-store';

/** Money out: record one, or remove one that was typed wrong. */

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const CATEGORIES = new Set(EXPENSE_CATEGORIES.map((entry) => entry.id as string));

export async function POST(request: Request) {
  let input: unknown;
  try { input = await request.json(); } catch { return Response.json({ error: 'Send an expense.' }, { status: 400 }); }
  const body = (input ?? {}) as Record<string, unknown>;

  const description = typeof body.description === 'string' ? body.description.trim().slice(0, 200) : '';
  if (!description) return Response.json({ error: 'What was it for?' }, { status: 400 });

  const amountMinor = Math.round(Number(body.amountMinor) || 0);
  if (amountMinor <= 0) return Response.json({ error: 'Enter an amount.' }, { status: 400 });

  // Ten million naira in one expense is not a frame shop, it is a typo. The
  // ceiling is far above anything real and exists only to catch a stray zero,
  // which on this screen would quietly turn a good month into a loss.
  if (amountMinor > 10_000_000_00) {
    return Response.json({ error: 'That amount looks wrong. Check it and try again.' }, { status: 400 });
  }

  const category = String(body.category ?? 'other');
  if (!CATEGORIES.has(category)) return Response.json({ error: `Unknown category: ${category}` }, { status: 400 });

  const spentAt = typeof body.spentAt === 'string' ? body.spentAt.slice(0, 10) : undefined;
  if (spentAt !== undefined && !DATE.test(spentAt)) {
    return Response.json({ error: 'The date should be YYYY-MM-DD.' }, { status: 400 });
  }
  if (spentAt && spentAt > lagosToday()) {
    return Response.json({ error: 'That date is in the future.' }, { status: 400 });
  }

  try {
    const created = await recordExpense({
      description,
      category,
      amountMinor,
      spentAt,
      supplier: typeof body.supplier === 'string' ? body.supplier.trim().slice(0, 120) : '',
    });
    return Response.json(created, { status: 201, headers: { 'cache-control': 'no-store' } });
  } catch (error) {
    console.error('[admin/expenses POST]', error instanceof Error ? error.message : error);
    const { status, message } = dbError(error);
    return Response.json({ error: message }, { status });
  }
}

export async function DELETE(request: Request) {
  const id = Number(new URL(request.url).searchParams.get('id'));
  if (!id) return Response.json({ error: 'Which expense?' }, { status: 400 });

  try {
    const gone = await deleteExpense(id);
    if (!gone) return Response.json({ error: 'That expense is not here any more.' }, { status: 404 });
    return Response.json({ ok: true }, { headers: { 'cache-control': 'no-store' } });
  } catch (error) {
    console.error('[admin/expenses DELETE]', error instanceof Error ? error.message : error);
    const { status, message } = dbError(error);
    return Response.json({ error: message }, { status });
  }
}
