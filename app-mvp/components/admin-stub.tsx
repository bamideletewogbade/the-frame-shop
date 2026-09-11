'use client';

import { AdminShell } from '@/components/admin-shell';

/** An honest placeholder: says what the module will do rather than pretending. */
export function AdminStub({ current, title, lead, does }: {
  current: string; title: string; lead: string; does: string[];
}) {
  return (
    <AdminShell current={current} title={title} lead={lead}>
      <div className="stub">
        <h3>Coming with your full build</h3>
        <p>Shown here so the whole shape of the back office is visible.</p>
        <ul>{does.map((line) => <li key={line}>{line}</li>)}</ul>
      </div>
    </AdminShell>
  );
}

