/**
 * A row for every model call, and the sums the back office shows from them.
 *
 * SERVER ONLY.
 *
 * WRITTEN BY THE CLIENT, NOT BY EACH ROUTE. lib/openrouter.ts logs every call
 * it makes, success or failure, for the same reason it meters spend there: a
 * route that forgets to report itself is a cost nobody can see. The image
 * render has its own fetch and logs itself.
 *
 * LOGGING NEVER BREAKS THE CALL. If the insert fails, the customer still gets
 * their answer and the failure goes to the console. A shop assistant that goes
 * silent because a statistics table was unreachable would be absurd.
 *
 * No prompt and no reply is stored, only which feature asked. Conversations
 * already live in conversation_messages, where they belong.
 */

import { db } from '@/lib/db';

type Row = Record<string, unknown>;
const str = (value: unknown, fallback = '') => (typeof value === 'string' ? value : fallback);
const num = (value: unknown) => (typeof value === 'number' ? value : Number(value ?? 0) || 0);

/** What asked. Kept short and fixed so the breakdown does not splinter. */
export type Feature = 'agent' | 'concierge' | 'assist' | 'overview' | 'describe' | 'stage' | 'fit' | 'render' | 'followup' | 'other';

export async function logCall(call: {
  feature: Feature;
  model: string;
  ok: boolean;
  costMicros?: number;
  latencyMs: number;
  error?: string;
}) {
  try {
    await db()`
      insert into ai_calls (feature, model, ok, cost_micros, latency_ms, error)
      values (${call.feature}, ${call.model.slice(0, 120)}, ${call.ok}, ${Math.max(0, Math.round(call.costMicros ?? 0))},
              ${Math.max(0, Math.round(call.latencyMs))}, ${(call.error ?? '').slice(0, 300)})
    `;
  } catch (error) {
    console.error('[ai-log] not recorded:', error instanceof Error ? error.message : error);
  }
}

export type AiUsage = Awaited<ReturnType<typeof aiUsage>>;

/**
 * This month and last, by feature, by model, and day by day.
 *
 * "Fell back" is a call served by a model other than the one asked for first.
 * Worth watching: the fallbacks cost more, and a rising count usually means the
 * primary model is having a bad week rather than that anything here changed.
 */
export async function aiUsage(primaryModel: string) {
  const sql = db();
  const [totals, byFeature, byModel, byDay, failures] = await Promise.all([
    sql`
      select
        count(*) filter (where at >= date_trunc('month', now()))                                as calls,
        coalesce(sum(cost_micros) filter (where at >= date_trunc('month', now())), 0)           as cost,
        count(*) filter (where at >= date_trunc('month', now()) and not ok)                     as failed,
        count(*) filter (where at >= date_trunc('month', now()) and ok and model <> ${primaryModel}
                          and feature not in ('render', 'followup'))                           as fell_back,
        coalesce(avg(latency_ms) filter (where at >= date_trunc('month', now()) and ok), 0)     as latency,
        coalesce(sum(cost_micros) filter (where at >= date_trunc('month', now()) - interval '1 month'
                                          and at < date_trunc('month', now())), 0)             as last_month_cost,
        coalesce(sum(cost_micros) filter (where at >= date_trunc('day', now())), 0)             as today_cost
      from ai_calls
    ` as Promise<Row[]>,
    sql`
      select feature, count(*) as calls, coalesce(sum(cost_micros), 0) as cost, count(*) filter (where not ok) as failed
      from ai_calls where at >= date_trunc('month', now())
      group by feature order by cost desc
    ` as Promise<Row[]>,
    sql`
      select model, count(*) as calls, coalesce(sum(cost_micros), 0) as cost
      from ai_calls where at >= date_trunc('month', now()) and ok
      group by model order by calls desc limit 8
    ` as Promise<Row[]>,
    sql`
      select to_char(d, 'YYYY-MM-DD') as day,
             coalesce(sum(c.cost_micros), 0) as cost, count(c.id) as calls
      from generate_series(date_trunc('day', now()) - interval '13 days', date_trunc('day', now()), interval '1 day') d
      left join ai_calls c on c.at >= d and c.at < d + interval '1 day'
      group by d order by d
    ` as Promise<Row[]>,
    sql`
      select to_char(at at time zone 'Africa/Lagos', 'YYYY-MM-DD HH24:MI') as at, feature, model, error
      from ai_calls where not ok order by at desc limit 8
    ` as Promise<Row[]>,
  ]);

  const t = totals[0] ?? {};
  return {
    month: {
      calls: num(t.calls),
      costMicros: num(t.cost),
      failed: num(t.failed),
      fellBack: num(t.fell_back),
      latencyMs: Math.round(num(t.latency)),
      lastMonthCostMicros: num(t.last_month_cost),
      todayCostMicros: num(t.today_cost),
    },
    byFeature: byFeature.map((row) => ({ feature: str(row.feature) as Feature, calls: num(row.calls), costMicros: num(row.cost), failed: num(row.failed) })),
    byModel: byModel.map((row) => ({ model: str(row.model), calls: num(row.calls), costMicros: num(row.cost) })),
    byDay: byDay.map((row) => ({ day: str(row.day), costMicros: num(row.cost), calls: num(row.calls) })),
    failures: failures.map((row) => ({ at: str(row.at), feature: str(row.feature) as Feature, model: str(row.model), error: str(row.error) })),
  };
}
