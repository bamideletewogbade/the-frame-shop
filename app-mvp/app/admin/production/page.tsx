'use client';

import { useEffect, useState } from 'react';
import { WallImage } from '@/components/wall-image';
import { AdminShell } from '@/components/admin-shell';
import { JOB_STAGES, daysUntil, type Job, type JobStage } from '@/data/admin-store';
import { fetchBoard, patchJob, sendToWorkshop, type Board } from '@/lib/admin-client';

/**
 * Production: what the workshop is making, and by when.
 *
 * ONE LIST, ORDERED BY THE DATE PROMISED TO THE CUSTOMER, rather than a board
 * with a column per stage. Columns need a wide screen, and this is read on a
 * phone in a workshop. What the framer needs first is "what is due soonest",
 * and a list sorted by due date says that before anything else.
 *
 * Every card belongs to a line on a confirmed order. Cards appear on their own
 * when an order is confirmed, and the order moves to Being made and then Ready
 * as the cards move, so nobody has to update two screens.
 */

const stageIndex = (stage: JobStage) => JOB_STAGES.findIndex((entry) => entry.id === stage);
const labelOf = (stage: JobStage) => JOB_STAGES[stageIndex(stage)]?.label ?? stage;

function dueText(job: Job) {
  if (!job.dueDate) return { text: 'Date to confirm', tone: 'pill-soft' };
  const days = daysUntil(job.dueDate);
  if (job.stage === 'done') return { text: 'Done', tone: 'pill-paid' };
  if (days < 0) return { text: `${-days} day${days === -1 ? '' : 's'} late`, tone: 'pill-warn' };
  if (days === 0) return { text: 'Due today', tone: 'pill-warn' };
  if (days === 1) return { text: 'Due tomorrow', tone: 'pill-part_paid' };
  return { text: `Due in ${days} days`, tone: 'pill-soft' };
}

export default function AdminProduction() {
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    fetchBoard().then(setBoard).catch((failure: unknown) => {
      setBoard({ jobs: [], unscheduled: [] });
      setError(failure instanceof Error ? failure.message : 'The workshop board could not be loaded.');
    });
  }, []);

  if (!board) return <AdminShell current="/admin/production" title="Workshop">Loading...</AdminShell>;

  /** Same shape as the orders screen: move it on screen now, put it back if the save fails. */
  function move(job: Job, patch: Partial<Pick<Job, 'stage' | 'assignee' | 'note'>>) {
    setError(''); setNotice('');
    setBoard((current) => current && ({ ...current, jobs: current.jobs.map((entry) => entry.id === job.id ? { ...entry, ...patch } : entry) }));

    patchJob(job.id, patch)
      .then(({ orderStatus }) => {
        setBoard((current) => current && ({
          ...current,
          jobs: current.jobs.map((entry) => entry.orderId === job.orderId ? { ...entry, orderStatus } : entry),
        }));
        if (orderStatus === 'ready' && job.orderStatus !== 'ready') {
          setNotice(`Everything on ${job.orderReference} is done. It is marked Ready and waiting on the Deliveries screen.`);
        }
      })
      .catch((failure: unknown) => {
        setBoard((current) => current && ({ ...current, jobs: current.jobs.map((entry) => entry.id === job.id ? job : entry) }));
        setError(failure instanceof Error ? failure.message : 'That change did not save.');
      });
  }

  async function workshop(itemId: number) {
    setError('');
    try { setBoard(await sendToWorkshop(itemId)); } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'That did not save.');
    }
  }

  const active = board.jobs.filter((job) => job.stage !== 'done');
  const late = active.filter((job) => daysUntil(job.dueDate) < 0);
  const soon = active.filter((job) => daysUntil(job.dueDate) >= 0 && daysUntil(job.dueDate) <= 1);
  const done = board.jobs.filter((job) => job.stage === 'done');

  // Grouped by order, because a customer's three frames go out together and the
  // workshop should see them as one job with three parts.
  const orders = [...new Set(board.jobs.map((job) => job.orderId))].map((orderId) => board.jobs.filter((job) => job.orderId === orderId));

  return (
    <AdminShell current="/admin/production" title="Workshop" lead="What is being made, by whom, and what is going to be late.">
      {error ? <p className="ad-fail" role="alert">{error}</p> : null}
      {notice ? <p className="qt-notice" role="status">{notice}</p> : null}

      <div className="ad-tiles">
        <div className="tile"><span>In the workshop</span><strong>{active.length}</strong><small>{active.filter((job) => job.stage === 'waiting').length} not started</small></div>
        <div className={late.length ? 'tile alert' : 'tile'}><span>Late</span><strong>{late.length}</strong><small>Past the date the customer was promised</small></div>
        <div className="tile"><span>Due today or tomorrow</span><strong>{soon.length}</strong><small>Finish these first</small></div>
        <div className="tile"><span>Finished lately</span><strong>{done.length}</strong><small>Last three days</small></div>
      </div>

      <div className="ad-panel">
        <header><h2>Job cards</h2><small>Soonest due first</small></header>
        {orders.length === 0 ? (
          <p className="row muted">Nothing to make. A card appears here when an order with a made to order or custom piece is confirmed.</p>
        ) : null}
        {orders.map((jobs) => {
          const first = jobs[0];
          return (
            <div key={first.orderId} className="pj-order">
              <div className="pj-head">
                <strong>{first.orderReference} · {first.customerName}</strong>
                <small className="muted">{first.dueDate ? `promised for ${new Date(`${first.dueDate.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}` : 'Production date to confirm'}</small>
              </div>
              {jobs.map((job) => {
                const due = dueText(job);
                const index = stageIndex(job.stage);
                const next = JOB_STAGES[index + 1];
                return (
                  <div className="row pj-job" key={job.id}>
                    <div>
                      <strong>{job.name}{job.qty > 1 ? ` x${job.qty}` : ''}</strong>
                      <small className="muted">{[job.sizeLabel, job.finish].filter(Boolean).join(' · ')}</small>
                      {job.approvedDesign ? <details className="wall-job"><summary>Approved design / revision {job.approvedDesign.revision}</summary>
                        <WallImage id={job.approvedDesign.design.options.find((option) => option.id === job.approvedDesign?.design.selectedOptionId)?.imageId || ''} alt="Approved arrangement for this job" />
                        <p className="wall-spec">{job.approvedDesign.design.options.find((option) => option.id === job.approvedDesign?.design.selectedOptionId)?.specification}</p>
                        <p className="wall-spec">{job.approvedDesign.design.measurements}</p>
                      </details> : null}
                    </div>
                    <span className={`pill ${due.tone}`}>{due.text}</span>
                    <select className="ad-select" value={job.stage} aria-label={`Stage for ${job.name}`}
                      onChange={(e) => move(job, { stage: e.target.value as JobStage })}>
                      {JOB_STAGES.map((stage) => <option key={stage.id} value={stage.id}>{stage.label}</option>)}
                    </select>
                    <input className="ad-input" defaultValue={job.assignee} placeholder="Who" aria-label={`Who is making ${job.name}`}
                      onBlur={(e) => { if (e.target.value.trim() !== job.assignee) move(job, { assignee: e.target.value.trim() }); }} />
                    {next ? (
                      <button type="button" className="ad-btn ad-btn-primary" onClick={() => move(job, { stage: next.id })}>
                        {next.id === 'done' ? 'Mark done' : `To ${labelOf(next.id).toLowerCase()}`}
                      </button>
                    ) : <span />}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>

      {board.unscheduled.length ? (
        <div className="ad-panel">
          <header><h2>Not in the workshop</h2><small>Ready made pieces on confirmed orders</small></header>
          {board.unscheduled.map((line) => (
            <div className="row row-enq" key={line.itemId}>
              <div>
                <strong>{line.name}{line.qty > 1 ? ` x${line.qty}` : ''}</strong>
                <small className="muted">{line.orderReference} · {line.customerName}{line.sizeLabel ? ` · ${line.sizeLabel}` : ''}</small>
              </div>
              <button type="button" className="ad-btn" onClick={() => workshop(line.itemId)}>Needs work: send to the workshop</button>
            </div>
          ))}
        </div>
      ) : null}
    </AdminShell>
  );
}
