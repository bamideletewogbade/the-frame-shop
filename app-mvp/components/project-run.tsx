'use client';

import { useState } from 'react';

/**
 * How a project runs, as frames hanging from a picture rail.
 *
 * The site visit is the reason this is interactive. Some jobs need one and
 * most do not: a hotel floor or a double height stairwell has to be measured
 * in the room, a bedroom wall can be quoted from a photograph. Writing both
 * paths out as prose made the section long and conditional ("if your project
 * is large, then..."). A switch says it in one move: pick the size of the job
 * and the visit either hangs on the rail or tips off its hook.
 *
 * Defaults to the building, because that is who this page is for, and it
 * means the step most specific to them is the first thing on the rail.
 *
 * The skipped step stays in the DOM and only changes state. Nothing is
 * unmounted, so there is no exit animation to deadlock.
 */

type Scope = 'walls' | 'building';

const steps = [
  {
    id: 'send',
    title: 'Send the space',
    detail: 'Photographs, a floor plan, or just the room count.',
  },
  {
    id: 'visit',
    title: 'We visit and measure',
    detail: 'For a full floor, a double height wall, or anywhere a photograph cannot give us the numbers.',
    buildingOnly: true,
  },
  {
    id: 'quote',
    title: 'We specify and quote',
    detail: 'One specification per room type, priced per room, so the total is obvious.',
  },
  {
    id: 'sample',
    title: 'You approve a sample',
    detail: 'One piece is made first. The rest follows once you sign it off.',
  },
  {
    id: 'install',
    title: 'Installed',
    detail: 'Hung straight and level, on a date that suits your handover.',
  },
];

const WORDS = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five'];

export function ProjectRun() {
  const [scope, setScope] = useState<Scope>('building');

  let number = 0;
  const shown = steps.map((step) => {
    const skipped = Boolean(step.buildingOnly) && scope === 'walls';
    return { ...step, skipped, number: skipped ? null : ++number };
  });

  return (
    <section className="shell section run">
      <div className="section-head">
        <div>
          <p className="eyebrow">How a project runs</p>
          <h2>
            {/* Keyed on the count so the word re-enters when it changes. */}
            <span className="run-count" key={number}>{WORDS[number]}</span> steps, no surprises.
          </h2>
          <p>A few walls start from a photograph. A whole building starts with us in the room.</p>
        </div>
        <div className="run-switch" role="group" aria-label="Size of project">
          <button type="button" aria-pressed={scope === 'walls'} onClick={() => setScope('walls')}>
            A few walls
          </button>
          <button type="button" aria-pressed={scope === 'building'} onClick={() => setScope('building')}>
            A whole building
          </button>
        </div>
      </div>

      <ol className="run-rail">
        {shown.map((step) => (
          <li className="run-step" key={step.id} data-skipped={step.skipped || undefined}>
            <div className="run-frame">
              <p className="eyebrow">{step.number ? String(step.number).padStart(2, '0') : 'Skipped'}</p>
              <h3>{step.title}</h3>
              <p>{step.skipped ? 'Your photographs are enough.' : step.detail}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
