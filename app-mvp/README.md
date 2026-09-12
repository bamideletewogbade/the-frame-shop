# The Frame Shop, preview build

A working storefront to show Ope. Same stack as the Aksen platform: vinext on Vite 8 with React 19 server components, deployed to Cloudflare Workers.

```bash
npm install
cp .env.example .env   # then fill in DATABASE_URL, OPENROUTER_API_KEY and ADMIN_PASSCODE
npm run db:setup       # creates the tables, and seeds them if the database is empty
npm run dev -- --port 4321
```

`npm run db:reset` drops everything and starts over, which is what to run before handing the back office to anyone real.

## Deploying

Cloudflare Workers. One time, per machine:

```bash
npx wrangler login
```

Then, every time:

```bash
npm run deploy          # builds and ships
npm run secrets:push    # only when a secret changes
```

**Secrets come from `.env.production`, not `.env`.** Production gets its own admin passcode, because the local one gets typed in front of people and pasted into notes while a thing is being built, and the secret guarding real customer records should never have been through that. `scripts/push-secrets.mjs` refuses to run if the two passcodes match.

**Everything goes up as a secret, including the budget numbers.** vinext regenerates `dist/server/wrangler.json` on every build with `vars: {}`, so anything set there as a plain var is wiped by the next deploy. Secrets live on the Worker and survive.

`npm run secrets:list` shows which keys are set, never their values.

## What is here

- `/` shop, with featured pieces and a section per category
- `/shop/[slug]` product page, with a WhatsApp enquiry that carries the piece
- `/projects` the dark room for hotels, short-lets and designers
- A bag that survives a refresh and hands the whole order to WhatsApp already written out
- `/try` see a piece on your own wall, to scale
- `/admin` the back office, behind a passcode
- Five AI routes, described below

## The AI

One client in `lib/openrouter.ts`, three routes on top of it. The comments in that file explain the model chain, the reasoning cap and the provider block, and every one of those settings was arrived at by watching the live API misbehave. They look like knobs you could safely turn. They are not.

| Route | Who uses it | What it does | Cost per call |
|---|---|---|---|
| `/api/concierge` | Customers, public | Answers questions, recommends pieces, hands off to a person | ~$0.0003 |
| `/api/fit` | Customers, public | Reads a photograph of a wall and says what size fits | ~$0.0009 |
| `/api/stage` | Customers, public | Measures a room so a frame can be hung in it to scale | ~$0.0012 |
| `/api/render` | Customers, public | Makes a finished mockup look photographed | ~$0.068 |
| `/api/assist` | Staff, signed in | Turns a pasted WhatsApp conversation into a draft order | ~$0.0003 |

**The rule that makes them safe to show a customer:** the model never returns a product, only a slug, and every route resolves that slug against the real catalogue before anything is sent back. A hallucinated frame cannot become a priced line, because the price does not come from the model.

`/api/stage` is the same rule applied to geometry. It returns a rectangle, never a picture, and the compositor fills that rectangle with the piece that is actually for sale.

### The wall photograph

`/api/fit` is the one worth demonstrating. `/admin/assistant` calls "what size fits this wall" the question she answers most often, and it is the one that is genuinely hard to answer in writing, because the customer does not know their wall in inches, they know it looks empty.

It will not pretend to measure. It names the object it judged the scale against, a door, a sofa, a person, and says so in the reply. With nothing usable in the shot it asks for a better photograph instead of guessing. A confident wrong measurement is worse than a question here, because the customer orders against it.

Photographs are downscaled to 1280px in the browser before upload. That is not cosmetic: it is the difference between a fast reply on a Lagos connection and a slow expensive one.

## See it on your wall

`/try`. Pick one of five sample rooms or photograph your own, and the piece hangs on it at the size it really is.

**Why it is not generated.** The obvious way to build this is to hand the room and the product to an image model and ask it to do the whole job. That was tried first and measured, on a real photograph:

| | frame proportions | frame width |
|---|---|---|
| Model does placement and sizing | 13% wrong | 21% too small |
| Model does lighting only, on a measured composite | 2.5% | 3.5% |
| Compositor alone, no model | exact | 0.3% |

The generated version looked completely convincing. It was also 21% wrong, which is the difference between the 24 inch piece and the 36 inch one. Convincing and wrong is the worst possible combination when the size is the purchase.

So the work is split. `/api/stage` measures the room and returns coordinates. `components/stage-view.tsx` draws the real piece into those coordinates from the catalogue's own dimensions. No pixel of the product comes from a model.

**What the model is still better at.** Light. `/api/render` takes the finished, correctly measured mockup and is asked only to add shadow and match the room's lighting. It is never told where the frame goes or how big it is, because that is the question it gets wrong. Constrained that way, drift falls from 21% to about 3%.

**Why bother, given the mockup is already accurate:** the website is not the only channel. On WhatsApp and Instagram there is no canvas to drag, and a flat image is the whole interface. `/api/render` is what the agent will send back there. `lib/stage.ts` returns a placement spec rather than a picture precisely so the same measurement can be drawn on a canvas, into a PNG, or into a square crop.

**Resizing is deliberate.** Dragging the corner away from the sold size is allowed, because she makes bespoke pieces. The readout keeps showing true inches, and once it leaves a stock size the page offers a quote on WhatsApp with the dimensions already written out, rather than a basket. A customer sizing their own wall has just specified a commission.

### Shapes

Geometry comes from `dims` on each product, in inches, and never from `sizeLabel`. That is not fussiness. `sizeLabel` is written for people and says things like "3 frames per room", which carries no measurements at all, and the hotel set used to silently draw nothing on the wall because of it. A number the shop types in cannot fail that way.

Verified rendering, measured in the browser against the catalogue:

| Format | Example | Drawn |
|---|---|---|
| Portrait | Ashford 36 x 70 | 1 panel, exact |
| Landscape | Tree of Life 60 x 40 | 1 panel, exact |
| Diptych | Tree, two panels | 2 x 1, panels almost touching |
| Triptych | Discipline, Focus, Execution | 3 x 1 |
| Grid of six | 20 x 28 each | 3 x 2 |
| Grid of nine | 16 x 20 each | 3 x 3 |
| Round | 32 in across | circle |
| No measurements in the label | Hotel room set | 3 x 1 from `dims` |

Two and three panels always stay in a row. They are one artwork cut into panels, and a triptych stacked two over one is not a thing anyone hangs. Larger sets balance into a grid. Split panels get a 0.75 inch gap, gallery sets get 2.5 inches.

A piece with no usable dimensions now says so on the stage rather than vanishing.

## Type and layout

**Fraunces for display, DM Sans for text**, chosen against what the established stores in this category actually run rather than by taste. Desenio pairs DM Sans with a serif display; King & McGaw pairs Scto Grotesk with Portrait Light. Both use a light elegant serif for headings over a neutral grotesk for everything else, and neither uses a high-contrast Didone.

Bodoni Moda was that Didone, and the old stylesheet already admitted the problem: its hairlines break up below 28px on a low-end Android, which is most of this shop's traffic. Fraunces carries the same editorial weight with an optical-size axis that thickens strokes as text gets smaller, so it survives the places Bodoni could not go.

**The page is full width.** `.shell` has no max-width; the gutter is `clamp(18px, 4.2vw, 76px)`, so a large monitor gets air and a 360px phone wastes none. A shop whose product is pictures should use the screen it is given.

Reading measure is protected separately, on the paragraphs, because full-width *text* is unreadable even where full-width *layout* is right.

Product columns scale with the viewport (`minmax(clamp(200px, 17vw, 300px), 1fr)`): three on a tablet, four to five on a desktop. A fixed 250px gave an 820px tablet only two columns and would have given a 4K monitor a dozen stamps.

## Phones

She runs the business from a phone and most of her 53.9K followers arrive from Instagram on one, so the phone is the target and the desktop is the afterthought.

- The masthead nav scrolls horizontally below 760px. Five items do not fit on a 375px screen and the last one was being pushed off the right edge where nobody would find it.
- Room thumbnails drop to two across below 420px, because three at 88px leave no room for the label.
- Everything is checked for horizontal overflow rather than eyeballed: no element escapes the viewport at 360, 375 or 414px.
- `@media (hover: none)` gives the resize grip a permanent ring, since a hover affordance is invisible on a touch screen.

## Scroll-linked motion, without the library

Motion (framer-motion) was evaluated for this and deliberately not installed. The reason is a measurement, not a preference:

- **Scroll position** is already available to CSS through `animation-timeline: scroll()` and `view()`. Both are supported in the target browser. These cost nothing, run on the compositor, and cannot jank because they never touch the main thread.
- **Scroll velocity** is the one thing CSS genuinely cannot see. `CSS.supports('animation-timeline: scroll-velocity()')` returns false, checked rather than assumed.

So velocity is the only thing worth writing JavaScript for, and `components/scroll-motion.tsx` is all of it: about thirty lines publishing a single `--sv` custom property from `-1` to `1`. Adding Motion would have meant a new runtime dependency and turning the home page from a server component into a client one, to buy that one value.

What it drives:

| Effect | Source | Verified |
|---|---|---|
| Hero frames lean into the scroll and settle | `--sv` | ramps 0 → 1.0, giving 1.1° and 7px at peak |
| Ticker speeds up and drags back | `--sv` | one line, the strip already animated |
| Reading progress hairline under the masthead | `scroll()`, pure CSS | `animationName: progress` |
| Project photographs drift as they pass | `view()`, pure CSS | `animationTimeline: view()` |

**Battery.** The rAF loop does not run until the first scroll and stops itself about a second after scrolling ends. Measured: 96 frames during a scroll, 16 winding down, then zero. A permanent animation frame loop for a decorative lean is not a reasonable thing to charge a phone for.

Everything degrades to a still, complete page: `@supports` guards the CSS timelines, and `prefers-reduced-motion` disables the lot.

## Motion

One rule: motion explains what just happened, it never decorates.

- The piece settles onto the wall when the room or product changes, so the change reads as a move rather than a jump cut.
- The size badge pulses when the number changes, because that is the whole point of dragging the grip and it would otherwise change silently.
- The stage shimmers while a room is being measured. That is a 13 second wait, and a still image with a spinner somewhere else feels broken.
- `prefers-reduced-motion` turns all of it off. The page still works.

### The sample rooms

Five generated Lagos interiors in `public/rooms`, each measured once and written into `data/rooms.ts`. Generating and measuring them cost about $0.35 in total, once. Picking one at runtime costs nothing, which is the entire point of doing it ahead of time.

They are illustrations, not real homes, and the interface says so. To regenerate: the generation and measuring scripts are one-time offline steps using the same prompt `/api/stage` runs live, and the room images should be downscaled to about 1400px JPEG before committing. The originals were 1.5MB PNGs; the committed versions are 72 to 124KB, which matters on a Lagos connection.

### Video

Deliberately not built. OpenRouter serves no video models at all, so it would mean a second vendor, a second key and a second bill outside the consolidation everything else runs on. More to the point, a pan across a still room does not answer "what size do I need" any better than the still does. The one place it might later earn its cost is a walkthrough for a hospitality pitch, where one render supports a large order. That is a package two conversation.

## Security

Not decoration, and worth understanding before changing any of it.

- **`/admin`, `/api/admin/*` and `/api/assist` are behind `proxy.ts`.** A shared passcode, an HMAC signed HttpOnly cookie, five sign in attempts per five minutes. With no `ADMIN_PASSCODE` set the admin refuses everything rather than opening, because a missing secret is exactly how an admin ends up on the public internet. Two paths are exempt and have to be: `/admin/login` and `/api/admin/session`. The endpoint sits *inside* the matcher, so gating the admin API without exempting it locks out everyone including the person holding the key.
- **The browser never writes to the database.** Every change goes through a handler that validates it: statuses and stages against the allowed set, dates against a format, prices against the catalogue rather than against the request. The database's own CHECK constraints are the backstop, not the gate, because a constraint violation is a 500 where a refusal should be a 400.
- **Customers cannot write to the enquiries table.** Lead capture happens inside `/api/concierge`, on the server, after the model's extracted number has been validated. There is no public endpoint that inserts an enquiry.
- **`/api/concierge`, `/api/fit`, `/api/stage` and `/api/render` are public and cannot be otherwise**, because customers cannot sign in. They are protected by a per address rate limit and a daily spend ceiling in `lib/guard.ts`.
- **`/api/render` has its own second ceiling** on top of that, because a render costs about 200 times a chat reply. Without it, an afternoon of people playing with the wall preview would swallow the whole day's allowance and take the customer agent down with it.
- **Uploaded images are validated before they cost anything**: data URL shape, declared type against an allowlist (no SVG), and size, all checked before the request reaches a paid API.
- **Card numbers are stripped before the model sees them**, in `lib/redact.ts`. The agent refuses card details correctly, but a refusal in the reply does nothing about digits that have already been sent to a third party and that sit in the browser's chat history being replayed every turn. Luhn checked, so Nigerian phone numbers and prices come through untouched.

**Known limit:** the rate limit and the spend ceiling live in memory, which on Workers means per isolate. Cloudflare runs many and recycles them, so treat both as a blast radius limiter rather than an exact quota. Making them exact needs Durable Objects or KV, which is the right move the day this is hosted and a pointless dependency before then.

## The database, and what is deliberately not in it

Neon Postgres, over HTTP. `db/schema.sql` is the whole thing: `customers`, `orders`, `order_items`, `enquiries`, `stock`.

**The catalogue is not in the database, on purpose.** Products stay as typed data in `data/catalogue.ts` for two reasons. The storefront then renders with no database call at all, so a Neon outage costs the shop its back office for a few minutes and never its shop window. And her real catalogue is arriving as photographs and a price list that we transcribe once; building a product editor before seeing that catalogue is building for a guess. When she wants to add pieces herself, `products` becomes a table and `data/catalogue.ts` becomes the reader.

**Why the HTTP driver and not a connection pool.** Cloudflare Workers cannot open a raw socket, and there is no long lived process to hold a pool in. `neon()` does one request per query. The cost is that each query is a round trip, so `lib/repo.ts` issues the ones a screen needs together rather than in sequence.

**The shape of it.** `lib/repo.ts` is the only file that writes SQL. The screens reach it through `/api/admin/*` and never see a connection string. Line items are a real table rather than JSON on the order, because "what actually sells" is the first question the Money screen has to answer and you cannot ask that of a blob.

**Writes are one row at a time.** The localStorage version rewrote the entire store on every keystroke, which was fine for one browser tab and wrong the moment two people are signed in: Ope marking an order delivered on her phone would have silently undone a note her assistant typed on the laptop thirty seconds earlier.

**Prices are never sent up from the browser.** `/api/admin/orders` takes a slug and a quantity and reads the name, size, finish and price from the catalogue on the server. Verified: a request naming its own price of 1 kobo for the Ashford saved at ₦85,000.

**Adding the other businesses** is already handled. In `data/catalogue.ts`, `Decors Store` and `TFS Gallery` exist with `live: false`. Flip the flag, add products with that `brandId`, and they appear. That is the package two upgrade.

## Dropping in the real photographs

Save images into `public/artwork/` **and set the `image` field** on the matching product. Both steps: a product whose `image` is empty draws a framed placeholder and never requests a file.

That second step is not optional, and it used to be. Six products named a file that had never been shot, which drew the placeholder correctly but still collected six 404s on every page load: six wasted round trips on a phone connection, and six red lines burying the console errors that matter. Each of those now carries its intended filename as a comment next to an empty `image`.

Still to come, with the name each one expects: `six-set.jpg`, `nine-set.jpg`, `round.jpg`, `pray.jpg`, `grateful.jpg`, `hotel-set.jpg`.

**A piece only appears on `/try` when `previewable` is set**, which means its image is the artwork itself rather than a photograph of the piece in the shop. The product page hides "See it on your wall" for anything else, because that button used to send customers to a preview of a different piece.

Skip anything with third party product in frame. See `../docs/assets.md`.

## Deliberately not built yet

Card checkout, per user staff accounts, stock that decrements on an order. The cart ends in WhatsApp because that is what proves the idea in a demo. The "Pay by card" button is present and disabled so she can see where it goes. Five admin modules are honest stubs that say what they will do rather than pretending.

**Sign in is still one shared passcode, not an account each.** That is fine for Ope alone and stops being fine the day someone else has it, because there is then no way to tell who changed an order and no way to remove one person's access without changing everyone's. Per user accounts is the next thing to build on top of this database, not before it.

## The catalogue is still invented, and the site no longer says so

Every product, price and project here is an example written to look plausible, apart from the ₦85,000 for a 36 x 70 frame, which came from her own reel.

**The "Preview build, prices are examples" banner has been removed**, along with every other line that flagged this as a demo, so the site reads as a finished shop. That was the right call for showing it to her and it is a live risk for anyone else: a real customer now sees invented prices presented as real ones.

Replace `data/catalogue.ts` with her actual catalogue before this is pointed at a domain or shared beyond her.

## The assistant captures leads

The chat widget is the shop's front desk, not a FAQ. It answers support questions, helps a customer choose, and takes a name and a phone number so a conversation that does not end in a sale still ends in something.

- It asks once, at the natural moment, and never on the first message. If they decline it carries on helping and does not raise it again.
- The number is validated server-side before it becomes a lead. A model told to look for Nigerian mobiles will otherwise hand back a price, a size, or the shop's own number as a phone, and every one of those would land in the admin as someone to call back.
- Leads arrive in `/admin/enquiries` tagged with the channel they came in on and the full transcript, because the same agent answers on WhatsApp and Instagram next and "which door did they come through" is the first question she will ask.

Leads are written server-side, inside `/api/concierge`, and land in Postgres. Verified end to end: a customer conversation on the public site leaving the number 08144556677 produced an enquiry in `/admin/enquiries` tagged `website`, marked as captured by the assistant, carrying `ashford-36x70` as the interest and the transcript.

**The same person is one row, not three.** Deduped on the national significant number, so 08031234567, 2348031234567 and +234 803 123 4567 are one name in the inbox. A lead previously marked lost comes back to new, because someone who writes in again has stopped being lost. `lib/phone.ts` holds that definition and everything uses it.

**Known limit:** the transcript is built from the history the widget sends, which is capped at the last six turns to keep the token bill down. A long conversation is saved from the middle onwards.
