# The Frame Shop: local build

Vinext / React application, with Neon Postgres and a Cloudflare Workers deployment target. Existing catalogue entries and operational records must be checked with Ope before being treated as real products, prices or trading history.

## Run and verify

- Install dependencies with `npm install` (Node 22.13 or newer).
- Configure `.env` from `.env.example`. Keep credentials out of source control.
- For a new database, `npm run db:setup` applies the schema and may seed demo records. It is not a production migration command.
- For the wall-design upgrade on an existing database, use `node --env-file=.env scripts/migrate-wall-design.mjs`. This is additive and does not seed or reset records.
- Run `npm run dev -- --port 3000`, reusing an existing server if already running.
- Validate with `npx tsc --noEmit` and `npm run build`.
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

`npm run deploy` builds and deploys to Cloudflare. This must be a deliberate deployment action. Secrets are pushed by `scripts/push-secrets.mjs` from `.env.production`; that script requires a production admin passcode different from the local passcode. Use `npm run secrets:list` to inspect names without printing values.

Admin access still uses a shared passcode. Private room photos are held separately from public catalogue images. Staff authentication or the specific quote token is needed to retrieve them; quote tokens are carried in the page fragment and POST body. Anyone the client forwards that link to can see the proposal: it is a private bearer link, not a personal account permission.

Do not use `db:reset` or `db:empty` on a database containing needed records. Establish named staff permissions, backups/restore and a photo retention process before operational rollout.

## Preview boundaries

Only products with `previewable` and a usable artwork image appear in the wall tool. Products photographed with a surrounding shop or room should not be used as artwork cutouts. A room photo is downscaled before processing. The compositor preserves catalogue proportions, but estimated photo scale and optional generated lighting can still differ from reality. Confirm real dimensions before approval.

The first wall-design release supports uploading existing mockups. Staff can open a saved wall in `/try`, download the result and upload it as an option. It is not yet a multi-artwork scene editor or automatic WhatsApp attachment importer.
