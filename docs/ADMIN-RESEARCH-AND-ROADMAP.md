# The Frame Shop: admin research and module roadmap

> Historical research snapshot. The implementation has advanced since this audit. See `WALL-DESIGN-WORKFLOW.md` and `app-mvp/README.md` for the current workflow and verification. The unbuilt/stub descriptions below describe the earlier audit date.

Research and code review: 28 September 2026. This is a proposed product direction, not a claim that the modules below are delivered. The current local preview contains records; their presence does not establish that they are real trading history.

## Recommendation

Build a connected workflow: **enquiry → approved quote and frame specification → order and deposit → workshop → quality check → collection/delivery → aftercare**. Keep the overview focused on the next action and the cash position. Build quotes/specifications next, then production, with materials purchasing and handover following the same order record.

This shop combines retail pieces, made-to-order products, and room/project work. Confirm the actual mix with Ope before investing in sophisticated cutting, conservation-framing, or wholesale tools. The software should support a simple catalogue sale without forcing it through a custom design process.

## What comparable products actually do

These are vendor-documented capabilities, not independently tested performance claims or recommendations to buy their software. Their supplier networks and payment integrations should not be assumed to serve this business in Nigeria.

| Reference | Relevant evidence | Implication for this product |
| --- | --- | --- |
| [LifeSaver features](https://www.lifesaversoftware.com/features) | Custom component pricing, team tasks/due dates, quotes/work orders, supplier integrations, previews and reporting | The quote, physical specification, and workshop job should stay connected. A generic order total cannot represent all the work. |
| [SpecialtySoft wholesale](https://www.specialtysoft.com/wholesale_sw.php) | Materials inventory, purchasing, multiple jobs on an order, cut lists, standard costing and audit trails | A hotel order may contain many jobs and deliveries. Finished pieces and raw materials need different inventory records. |
| [SimpleFrame](https://simpleframe.app/) | Work order design, invoices, purchase orders, receiving and inventory in one application | Receiving purchased material should update stock; it should not require an unrelated manual edit. |
| [Shopify Home](https://help.shopify.com/en/manual/shopify-admin/shopify-home) | Selected business metrics alongside grouped open order tasks; date/channel controls | Overview should expose actionable exceptions and link to the work. Detailed reporting can live deeper. |

Older FrameReady documentation appeared in search results, but the [current vendor announcement](https://www.lifesaversoftware.com/frameready) says FrameReady was discontinued effective 1 August 2026. Treat those help pages as historical workflow references, not evidence of a currently supported competitor. Several old help links now redirect to that announcement.

The proposed workflow and priorities below are our synthesis of these references and the repository, not claims that every framing shop operates identically.

## Current product audit

| Area | Evidence in this repository | Status and missing basics |
| --- | --- | --- |
| Overview | `app-mvp/app/admin/page.tsx`, `lib/metrics.ts`, overview API | Database-derived sales, receipts, expenses, balances, overdue orders, enquiries, product/channel charts. Further operational metrics need additional source records. |
| Orders | Orders page, manual order form, orders API | Catalogue order entry and status/payment fields exist. Custom specifications, revision approvals and item-level workshop records are not established. |
| Enquiries | Enquiries page and API; assist API | Enquiry stages and conversation-to-draft workflow exist. Do not treat draft extraction as a confirmed sale or an outbound channel connection. |
| Customers | Customers page, customer/account tables | Contact and account operations exist. A unified history of quotes, artwork, approvals and aftercare remains a design goal. |
| Products & stock | Products page, stock API/table, `data/catalogue.ts` | Catalogue is code-backed; finished-product counts can be edited. This is not yet a material ledger, purchasing system or full product editor. |
| Money | Money page, payments/expenses tables and APIs | Receipts, expenses and balances exist. Payment due dates, refunds, reconciled gateway payments and job costing require separate work. |
| Quotes & projects | `app/admin/projects/page.tsx` uses `AdminStub` | Planned. Existing concept covers hotel/room counts and installation. |
| Production | `app/admin/production/page.tsx` uses `AdminStub` | Planned. Order status alone cannot show which piece is blocked or which material is missing. |
| Deliveries | `app/admin/deliveries/page.tsx` uses `AdminStub` | Planned. Collection, packing checks, delivery attempts and proof of handover need records. |
| Settings & team | Settings page uses `AdminStub`; admin session uses passcode | Planned. Shared access is not named staff permissions or attributable change history. |
| Agent & assistant | Admin routes and AI integration code exist | Existing functionality, with deployment/channel reliability outside this audit. Do not present channel connectivity or automation as verified. |

## First dashboard pass implemented locally

- Desktop icon rail expands on pointer hover or keyboard focus. The TF button pins it open for the current page. Expansion now resizes its own layout column, moving and reflowing the workspace without covering it. Dashboard grids respond to the available workspace width.
- Mobile menu remains a tap-operated block in the page. Escape closes it and returns focus to its button. Links identify the current page; a skip link reaches main content; reduced-motion preferences are respected.
- Unfinished navigation destinations say **planned**.
- Work counts for overdue orders, new enquiries and orders due today/within three days lead to the corresponding filtered queue, including zero-result states.
- Shortcuts lead to existing orders, enquiries and money screens.
- Refresh, last-loaded time in Lagos, retry, timeout and stale-data messaging are explicit.
- Cash is labelled **net cash movement**, not profit. Sales comparison identifies the full previous month. Balance ageing identifies its current proxy: promised order date, not separate payment terms.
- AI brief is requested explicitly, identified as AI, and isolated from dashboard loading. It fetches current records separately, so it can be newer than the displayed tiles until the dashboard is refreshed.

Existing chart and metrics work was present before this pass and was preserved. No new module is represented as implemented, and no database migration or production deployment was made.

The earlier `docs/modules.md` is now explicitly marked historical: its localStorage-only, missing manual orders and Money-stub claims no longer match the code. Aksen Labs' current admin CSS also informed the rail: keyboard-visible focus expands it, while a mouse click on the pin button does not keep an unpinned rail stuck open after the pointer leaves.

## Module plan: cover the essentials first

| Priority / module | Minimum useful workflow | Completion test |
| --- | --- | --- |
| P1 — Quotes & specifications | Single custom piece or multi-room project; dimensions and units; frame/moulding, print/artwork, glazing, mount/backing, finish, quantities, labour, delivery; validity date, deposit requirement, approval and revisions | An accepted version converts once to an order, retaining agreed price/specification. Later catalogue edits cannot rewrite it. |
| P1 — Orders & customer history | One customer history; searchable reference; attachments; independent payment, production and fulfilment states; promised date; cancellations and reasons | A partially paid order with some completed pieces remains understandable and cannot be marked wholly fulfilled by accident. |
| P1 — Workshop & quality | Job per piece/batch; owner; due date; stage; blocked reason; material requirements; printable job card; final checks | Staff can find today's jobs, record a missing material, and complete one piece without completing every piece on the order. |
| P1 — Collections & deliveries | Ready queue; collection versus courier; recipient/address; packaging check; booked date; fees; attempts; handover evidence; installation appointment when sold | A finished frame can be collected, partly dispatched, or returned to the shop with a traceable record. |
| P1 — Money & payment records | Deposits and balances; explicit payment due date; receipt/reference; expenses; supplier bills; reversals/refunds and reconciliation | Order balance agrees with its payment history. Duplicate notifications or repeat submissions cannot count money twice. |
| P1 — Settings, access & recovery | Business identity; units; delivery areas; working days; named owner/sales/workshop roles; audit history; exports and tested restore process | Workshop staff can progress jobs without changing prices/refunds; owner can identify who changed a due date. |
| P2 — Materials & suppliers | Moulding by length, boards/glass by sheet/area, hardware by unit; on-hand/reserved/available; adjustments with reasons; reorder points; supplier prices; purchase orders and receiving | Reserving a job reduces availability; partial receipt updates only what arrived; cancellations release reservations. |
| P2 — Product management | Product variants, sizes/finishes, images, availability, made-to-order lead times, price history | Owner can maintain the catalogue; existing orders retain their sold description and price. |
| P2 — Aftercare & rework | Damage/return report, photos, repair/remake/refund choice, responsibility and cost | A remake is tied to its original job and cost, rather than silently counted as another successful sale. |
| P2 — Reports | Sales versus collections, payment ageing, job margin, material waste, on-time completion, channel conversion, repeat customers | Every report declares its date basis, exclusions and source records. Missing cost data is shown as missing, not zero. |

P1 describes operational priority, not a commitment to implement all six modules in this session. Build in vertical slices: first one complete quote-to-order journey, then its job card, then its handover. Team permissions and audit records should accompany write-heavy modules rather than being postponed until after automation.

Do not add an empty sidebar item for every proposed feature. Supplier purchasing belongs under Workshop; refunds and expenses under Money; staff and integrations under Settings. Revisit whether Agent and Assistant need separate top-level destinations after their real staff usage is clear.

## Backend shape and reliability

Keep the existing application and Postgres rather than introducing services prematurely. Give the growing workflow clear domain records:

- `quote` and immutable accepted `quote_version`, with line specifications and approval evidence.
- `order` and `order_item`, linked to the accepted quote version where relevant.
- `production_job`, stage events, assigned staff and blockers, tied to specific order items.
- `material`, stock movements/reservations, suppliers, purchase orders and receipt lines.
- `payment`, reversal/refund and allocation records; explicit due dates distinct from promised completion.
- `fulfilment` and item quantities, collection/delivery events, installation records and handover evidence.
- Attachment metadata, activity events, user roles and reviewed AI drafts linked to the relevant records.

These are proposed contracts, not migrations. Keep monetary values in integer minor units. Quantities need explicit units and controlled conversions. Save price, description and specification snapshots at agreement time. Use transactions for acceptance/conversion, reservations and payment posting; enforce idempotency and permitted state transitions server-side. Add concurrency checks where two people can edit the same order or stock count.

Database records should remain authoritative for totals and state. External notifications need a queue/outbox with attempt state and duplicate protection. An unavailable messaging provider must not undo a saved order. Photos need controlled access and retention; they should not become public assets by default.

## Creative opportunities after the records are dependable

| Idea | Value | Dependency / boundary |
| --- | --- | --- |
| Room packs for hotels and short-lets | One approved design, quantities per room type, repeat installations and replacements | Versioned specifications and project/item fulfilment; useful even without AI. |
| QR job traveller | Scan a frame's job card to see dimensions, stage, approved reference and next task | Job records and role-limited mobile views; public QR must not expose customer records. |
| Promise planner | Show whether a requested date fits workload and incoming materials | Capacity, supplier lead times and working-day rules; offer an explanation, not an invented delivery promise. |
| Offcut library | Reuse suitable leftover moulding/board and reduce waste | Accurate dimensions/condition and compatibility rules; deterministic allocation before AI suggestions. |
| Wall-to-order handoff | Carry a chosen visual preview and its confirmed dimensions directly into the quote | Human-confirmed measurements; never manufacture from guessed photo scale. |
| Replacement passport | Repeat the exact finish/size for a damaged hotel piece months later | Saved specification versions, supplier substitutions and customer access controls. |

AI should first reduce transcription and preparation:

1. **Enquiry assistant:** extract a proposed specification from a chat; display missing measurements and contradictions; staff confirms before saving an order.
2. **Quote assistant:** offer catalogue-backed alternatives and a draft explanation; prices and margin rules come from deterministic calculations.
3. **Daily operations brief:** summarize genuine blockers and link each assertion to an order/job; missing evidence stays missing.
4. **Follow-up drafting:** prepare ready-for-collection, quote reminder or balance reminder text; staff reviews and sends.
5. **Material suggestions:** propose substitutions from recorded stock; never silently change a customer-approved finish or place a supplier order.

Evaluate drafts against real examples, track corrections and cost, limit available actions, and keep an activity trail. Automatic refunds, discount changes, purchasing and delivery promises should not be the first AI features.

## Questions for the next design discussion

- What share of business is ready-made, made-to-order catalogue pieces, fully bespoke framing, and hotel/interior projects?
- Is cutting/printing/framing in-house, outsourced, or mixed? Who needs to use the workshop screen?
- What deposit and balance rules are actually used? Are balances due before production, collection or delivery?
- Which material shortages delay work most often, and how are suppliers ordered from today?
- Is installation sold as a separate service? Are partial room/project deliveries common?

## Verification record

- Existing authenticated local dashboard was inspected before edits.
- Project TypeScript check (`app-mvp/node_modules/.bin/tsc --noEmit`): passed.
- Production compilation (`npm run build` from `app-mvp`): passed, with build plugin timing warnings.
- Diff whitespace check passed. Local unauthenticated HTTP checks returned a 307 redirect to `/admin/login` for the page and 401 for the overview API.
- Browser connection was lost during post-change verification; reconnect attempts timed out / failed to initialize. Hover, keyboard, phone layout, overflow and refresh/error interactions therefore remain unverified in a live browser.
- Before accepting this pass visually: check 320px, 390px, 900px and 1440px; hover in/out; tab into/out of navigation; pin/unpin; Escape; mobile open/close; queue filters including zero rows; refresh success/failure; and AI failure without hiding metrics.
- No production deployment, payment transaction, message sending or database mutation was performed for this pass.
