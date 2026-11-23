# The Frame Shop

Online shop and back office for Ope's frame and decor business in Lagos. The app is in `app-mvp/`; run every command below from there.

@app-mvp/AGENTS.md

## Commands

- Install: `npm ci`. The project expects Node 22 (`engines`, CI and Vercel all use 22).
- Dev server: `npm run dev` (port 3000). `.claude/launch.json` starts the same thing from the repo root.
- Typecheck: `npm run typecheck`. There is no lint script.
- Build: `npm run build`. CI (`.github/workflows/check.yml`) runs only `npm ci`, typecheck and build.
- Unit tests: `node --test` runs every `tests/*.test.mjs`. For one file: `node --test tests/gallery.test.mjs`. There is no `npm test`.
- Browser checks: `node tests/decor-browser-check.mjs` and `tests/campaign-browser-check.mjs` need the dev server on :3000 and Chrome installed.
- Database check: `npm run check:db`.
- New database: `npm run db:setup` creates tables and may seed demo rows. It can be run again safely.
- Migrations: `node --env-file=.env scripts/migrate-<name>.mjs` (gallery, wall-design, sale-prices, customer-addresses, reviews). They add to the schema and are never run by a build or deploy.

## Deploys

A push to `main` deploys to production through the Vercel project (root directory `app-mvp`). Nothing deploys manually. Push to `main` only when the user says to.

## Environment

Copy `.env.example` to `.env`. Every npm script and migration reads `.env` through `--env-file=.env`. Main names: `DATABASE_URL` (Neon, pooled), `ADMIN_PASSCODE`, `PUBLIC_BASE_URL`, `BACHS_SECRET_KEY`, `BACHS_WEBHOOK_SECRET` and `BLOB_READ_WRITE_TOKEN`. The OpenRouter, WhatsApp and Google variables are optional. Never write values into tracked files.

## Be careful with

- There is no separate dev database. `.env` points at the live production Neon database, so `npm run dev`, every db script and every migration read and write real shop data. Ask the user before creating test orders, payments or products, or before running anything that writes. For safe testing, ask them to create a Neon branch and point `.env` at it.
- `.env.production` is a local copy pulled from Vercel and can go stale. To check which database production uses, run `vercel env pull` and compare hosts only. Never print the values.
- `db:reset` and `db:empty` wipe data. Never run them against a database with real orders, and ask first.
- A new table or column needs its migration run on the production database, or the live site breaks. The build will not do it.
- A `sk_live_` Bachs key takes real payments. Use `sk_sandbox_` keys locally.

## Gotchas

- Payments go through Bachs (`lib/bachs.ts`), not Paystack. The README and the proposal still say Paystack.
- Money is stored in kobo (`priceMinor`, `costMinor` = naira × 100). Bachs sends naira decimal strings, and `lib/bachs.ts` converts them. Prices are shown in ₦.
- Custom-frame prices live in `SHOP_PRICE_LIST` in `data/custom-frame.ts`. The page and the server both read it, so change prices only there.
- `SAMPLE_GALLERY` in `data/gallery.ts` holds ten test pictures that show while the real image collection is empty. They must go before launch.
- AI is switched off through `AI_ENABLED` in `lib/features.ts`. Retired admin pages are redirected in `proxy.ts` (Next 16's replacement for middleware).
- `/admin` is protected by one shared `ADMIN_PASSCODE`, with no staff accounts. If the passcode is unset, admin refuses everything.
- `next dev` rewrites `next-env.d.ts` to `.next/dev/types` and re-adds the block in `AGENTS.md`. Don't commit the `next-env.d.ts` change.
- Seeded and catalogue records are demo data until Ope confirms them. Don't present them as real products, prices or sales.
- The storefront top nav is only Frames / Decor / Custom frame. Ask before adding items to it.
