'use client';

import { AdminShell } from '@/components/admin-shell';
import { Check, X } from '@/lib/icons';

const worth = [
  ['Turn a chat into an order', 'Paste a WhatsApp conversation and get a draft order with the pieces, sizes, prices and delivery area already filled in. Built and working in Enquiries.'],
  ['Draft the reply', 'A first answer to an enquiry, written from your real catalogue and prices, for you to send or change.'],
  ['What size fits this wall', 'A customer sends a photograph of the wall and gets a sensible size back. This is the question you answer most often.'],
  ['Write the product copy', 'Name, size and finish in, a description for the shop out. Listing a new piece stops being a writing job.'],
  ['Price a hotel project', 'Room count and specification in, a per room quote out, for you to check before it goes anywhere.'],
];

const notWorth = [
  ['Counting stock', 'A number in a database, not a language problem. AI guessing at stock is how you sell something twice.'],
  ['Matching payments to orders', 'Reconciliation has to be exactly right. This is arithmetic against Paystack, not judgement.'],
  ['Deciding your prices', 'Yours to set. The assistant only ever quotes what is already in the catalogue.'],
  ['Sending anything on its own', 'Every message and every order waits for you. The assistant prepares, a person decides.'],
];

export default function AdminAssistant() {
  return (
    <AdminShell
      current="/admin/assistant"
      title="Assistant"
      lead="Where the AI genuinely saves you time, and where it would only get in the way."
    >
      <div className="ad-panel">
        <header><h2>Worth using it for</h2></header>
        {worth.map(([title, detail]) => (
          <div className="row row-enq" key={title}>
            <div>
              <strong><Check size={14} style={{ verticalAlign: -2, color: '#34613A' }} /> {title}</strong>
              <small>{detail}</small>
            </div>
          </div>
        ))}
      </div>

      <div className="ad-panel">
        <header><h2>Deliberately not using it for</h2></header>
        {notWorth.map(([title, detail]) => (
          <div className="row row-enq" key={title}>
            <div>
              <strong><X size={14} style={{ verticalAlign: -2, color: '#8E3320' }} /> {title}</strong>
              <small>{detail}</small>
            </div>
          </div>
        ))}
      </div>

      <p style={{ color: 'var(--warm)', fontSize: '.875rem', maxWidth: '62ch' }}>
        The assistant can only choose pieces that exist in your catalogue. It cannot invent a product,
        a size or a price, and anything it is unsure about comes back as a question for you rather than
        a guess. Every draft it writes waits for you to approve it.
      </p>
    </AdminShell>
  );
}

