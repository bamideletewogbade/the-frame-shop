# The Frame Shop: local build

Next.js / React application, with Neon Postgres and a Vercel deployment target. Existing catalogue entries and operational records must be checked with Ope before being treated as real products, prices or trading history.

## Run and verify

- Install dependencies with `npm install` (Node 22.13 or newer).
- Configure `.env` from `.env.example`. Keep credentials out of source control.
- For a new database, `npm run db:setup` applies the schema and may seed demo records. It is not a production migration command.
- For the wall-design upgrade on an existing database, use `node --env-file=.env scripts/migrate-wall-design.mjs`. This is additive and does not seed or reset records.
- Run `npm run dev -- --port 3000`, reusing an existing server if already running.
- Validate with `npm run typecheck` and `npm run build`.
- `node --env-file=.env scripts/check-wall-design.mjs` runs local API/database regression checks and cleans up its own labelled fixtures. Use only against the intended test database. It does not send messages, run AI models or move money.

## Current implementation

| Surface | What is implemented |
| --- | --- |
| Shop and projects | Catalogue-backed shop, project pages, cart, customer account/order flow and WhatsApp handoff. Card checkout remains outstanding. |
| Wall preview | Own-room photo or sample room, catalogue artwork placement, resize, image download and optional AI lighting render. Photo scale is an estimate, not a manufacturing measurement. |
| Enquiries and customers | Enquiry stages, transcripts, contact/account records and AI chat-to-order drafting. |
| Quotes and wall designs | Custom/catalogue/service lines, deposits, room quantities, private room photos, up to three independently priced mockups, confirmed measurements, client requests for changes, revision history and guarded acceptance. |
| Orders and workshop | Order records, job stages/assignees, immutable approved visual/specification snapshot, and deposit-based scheduling for accepted quotes. |
| Deliveries | Ready/outgoing queues, collection, area grouping, addresses, drivers, dates and printable sheets. |
| Money | Recorded payments, expenses, balances and reporting. Manual payment records are not gateway reconciliation. |
| Products and stock | Database-backed product editing, images, prices, availability, stock counts and cost/history support. |
| Settings and agent | Business/delivery/assistant configuration, AI usage, local agent console and channel integration code. Live WhatsApp delivery requires separate verification. |

See [wall-design workflow](../docs/WALL-DESIGN-WORKFLOW.md) for the latest change and its limits. `docs/ADMIN-RESEARCH-AND-ROADMAP.md` is an earlier research snapshot, not the current feature inventory.

## Deployment boundaries

Vercel settings for this repository:

- Root Directory: `app-mvp` (set this in the Vercel project settings).
- Framework Preset: **Next.js**.
- Build Command: `npm run build`; Install Command: `npm ci`.
- Output Directory: leave the override disabled (Next.js default).
- Node.js: 22.x.
- Set `DATABASE_URL` and a strong production `ADMIN_PASSCODE` in Vercel Environment Variables. Use `.env.example` for optional integration variables; never commit secret values.
- Set `PUBLIC_BASE_URL` and `OPENROUTER_SITE_URL` to the deployed origin. Update OAuth callback and payment/WhatsApp webhook URLs when changing domains.
- Redeploy after saving settings or changing environment variables. A push to the connected production branch deploys through Vercel; disable any old Cloudflare automatic build integration before pushing this migration.

Local production check: `npm run build`, then `node scripts/check-vercel.mjs` for isolated smoke checks, or `npm start` to browse manually. Builds do not apply migrations or seed the database. The preview compositor reads traced public assets directly, including on deployments with preview protection. WhatsApp processing uses Next.js `after()` with a 60-second function limit.

Image uploads pass through server functions. Vercel's request-size limit applies before the application's larger image limits; large originals may need resizing or a future direct-upload flow. Existing in-memory AI budgets and rate limits remain per-instance, not global quotas.


Admin access still uses a shared passcode. Private room photos are held separately from public catalogue images. Staff authentication or the specific quote token is needed to retrieve them; quote tokens are carried in the page fragment and POST body. Anyone the client forwards that link to can see the proposal: it is a private bearer link, not a personal account permission.

Do not use `db:reset` or `db:empty` on a database containing needed records. Establish named staff permissions, backups/restore and a photo retention process before operational rollout.

## Preview boundaries

Only products with `previewable` and a usable artwork image appear in the wall tool. Products photographed with a surrounding shop or room should not be used as artwork cutouts. A room photo is downscaled before processing. The compositor preserves catalogue proportions, but estimated photo scale and optional generated lighting can still differ from reality. Confirm real dimensions before approval.

The first wall-design release supports uploading existing mockups. Staff can open a saved wall in `/try`, download the result and upload it as an option. It is not yet a multi-artwork scene editor or automatic WhatsApp attachment importer.
