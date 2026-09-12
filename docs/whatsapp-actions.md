# Doing things from WhatsApp

How a customer completes a real action — placing an order, paying, checking where it is — without leaving the chat. Companion to `whatsapp-agents.md`, which covers which agents exist and why. This one is about what happens when one of them has to actually *do* something.

Nothing here is built. It is written to be argued with.

---

## The one idea

**WhatsApp is a second client for the same application. It is not a second application.**

That sounds obvious and it is the whole design. The tempting version is a chatbot that knows how to place an order: it looks up prices, builds a cart, works out a total, writes a row. That is a second implementation of the shop, and two implementations drift. The day a price changes, one of them is wrong, and the wrong one is the one talking to a customer unsupervised.

So:

```
   browser  ──┐
              │                ┌──────────────────┐
   WhatsApp ──┼──▶  one  ──▶   │  lib/repo.ts     │ ──▶  Neon
              │    action      │  lib/metrics.ts  │
   Instagram ─┘    layer       │  data/catalogue  │
                               └──────────────────┘
```

The agent's job is **translation**, in both directions. Words in, a tool call out. A result in, words out. Between those two edges it has no privileges the website does not have, and no knowledge the website does not have.

This is already how the code is arranged. `lib/api.ts` exists because of it: `withCustomer` wraps a handler with "who is asking", and the handler is the only thing that changes between front doors. An agent tool is that same handler called from a different place.

### The rule that makes it safe

Established everywhere else in this build and it holds here without modification:

> **The model returns identifiers. The server resolves them against real data.**

`add_to_cart("ashford-36x70", 2)` is a safe tool. `create_order([{name: "Ashford", price: 85000}])` is not, and no amount of prompt discipline makes it safe, because the failure is silent and arrives as a wrong charge.

Every tool below takes slugs, quantities, references and ids. None of them takes a price, a size, a stock level or a delivery date.

---

## What "carry out actions" actually decomposes into

Listing them properly matters, because they have very different risk:

| Action | Reads or writes | Needs identity | Needs confirming |
|---|---|---|---|
| Answer a question about a piece | read | no | no |
| Recommend something | read | no | no |
| Size a wall from a photograph | read | no | no |
| Leave a name and number | write | no | no |
| See my orders | read | **yes** | no |
| Add to cart / change cart | write | yes | no |
| **Place an order** | write | **yes** | **yes** |
| **Pay** | write, money | **yes** | **yes** |
| Cancel an order | write | **yes** | **yes** |
| Change my email or phone | write, sensitive | **yes, stepped up** | **yes** |

The first four are what the current `/api/concierge` already does. Everything below the line is new, and the line is exactly where identity starts mattering.

---

## Identity: a phone number is better evidence than an email

This is the part worth thinking hardest about, and the intuition most people have is backwards.

On the website, anyone can type any email address. We make them prove it with a password they chose. On WhatsApp, the `from` field on an inbound webhook is **verified by Meta** — they control the channel, and a customer cannot send from a number they do not hold. Possession of the number is proven on every single message, not once at signup.

So for this shop, a WhatsApp sender is **more strongly identified than a web signup**, and `phone_key` in `lib/phone.ts` is already the join. The normalisation exists, the dedupe exists, and `customers.phone_key` is already unique.

### But verified is not the same as authorised

Nigerian mobile numbers get recycled. A number that reaches a customer today may reach a stranger in eighteen months. That rules out treating phone possession as sufficient for everything, so authority is tiered:

**Tier 0, no identity.** Browse, ask, get a size, leave a lead. Exactly what the website gives an anonymous visitor.

**Tier 1, verified phone.** Place an order, see your own orders, change an order that has not gone into production. The bar here is the same bar as "can take the delivery call", which is the same person either way.

**Tier 2, stepped up.** Change the email or phone on the account, see full payment history, anything that would let someone quietly take the account over. The agent's answer is a link to the website, signed in properly. **The agent should not be able to do these at all**, which means not giving it the tools, not telling it to refuse.

That last sentence is the general principle: a capability the agent does not have cannot be talked out of it.

---

## The tool contract

Concretely, what gets exposed. Each maps to a function that already exists or is a thin wrapper over one:

```
  catalogue_search(query)                  → data/catalogue.ts
  piece_detail(slug)                       → productBySlug
  size_for_wall(image_id)                  → /api/fit, /api/stage
  render_on_wall(slug, room_or_image)      → /api/render        [expensive, rate limit separately]

  me()                                     → customers by phone_key
  my_orders()                              → same query as /api/account/orders
  order_status(reference)                  → scoped to the caller

  cart_add(slug, qty) / cart_remove(slug)  → server-side cart      [see "what has to move"]
  quote_cart(area)                         → prices + delivery estimate, NO commitment
  place_order(area, phone)                 → lib/repo createOrder  [confirm first]
  payment_link(reference)                  → Paystack             [confirm first]

  capture_lead(name, phone, summary)       → lib/repo captureLead
  handoff(reason)                          → flips the conversation to a human
```

`quote_cart` is deliberately separate from `place_order`. The agent can tell you what something would cost as often as it likes; committing is a different verb with a different gate.

---

## The four things that will bite

### 1. Confirmation is a button, not the word "yes"

An agent must never place an order because a message was ambiguous. The pattern:

```
  agent:  2 x Ashford (36 x 70, black oak) = ₦170,000
          Delivery to Yaba, quoted after you confirm.
          [ Place the order ]   [ Change something ]
```

Interactive buttons, not free text. Three reasons, in order of importance: a tap is unambiguous where "yeah go on then" is not; it is a structured payload the server can verify rather than prose the model interpreted; and inside the 24-hour window it costs nothing.

### 2. Meta retries, so every action must be idempotent

The Cloud API redelivers a webhook if it does not get a fast 200. A retried "place my order" that creates two orders is the worst possible bug on this list: the customer sees one confirmation and gets charged twice.

Every inbound webhook carries a message id. Store the processed ids and drop duplicates before anything else happens. For the action itself, an idempotency key derived from the conversation plus the confirmation payload, so the same tap can never write twice.

### 3. Respond in under ten seconds, always

Both the webhook and any WhatsApp Flow endpoint must answer quickly. A model call plus a database write plus a payment link can exceed that on a bad day.

So: **acknowledge immediately, work asynchronously.** Accept the webhook, return 200, and do the thinking in a follow-up message. This is also better conversation design, because a typing indicator followed by a considered answer reads better than nine seconds of silence.

### 4. The agent and the website are the same person at the same time

Somebody browses on their phone's browser, adds two frames, then messages the shop to ask about a third. If the agent cannot see that cart, it is not the same application, and the customer has to say everything twice.

Which leads to the thing that has to move.

---

## What has to move for any of this to work

**The cart is in `localStorage`.** It lives in one browser and nothing else can see it. For a signed-in customer it has to become a server-side cart keyed on the customer, with `localStorage` kept only for anonymous browsing and merged on sign-in.

This is worth doing for the website alone — a cart that survives moving from phone to laptop is a straightforward improvement — and it is a prerequisite for WhatsApp rather than a nice extra. It is the first thing to build.

Everything else the agent needs already exists: the database, the customer record, the order pipeline, the catalogue, the price resolution, the lead capture, the rate limits, the spend ceiling.

---

## Where the money actually happens

**There is no WhatsApp Pay in Nigeria.** In-chat payment is India and Brazil. The Nigerian pattern, and what the local processors all support, is a **payment link sent into the conversation**:

```
  place_order        → order row, status new, unpaid
  payment_link       → Paystack link for that reference, sent as a message
  customer pays      → card, transfer, or USSD, on Paystack's page
  Paystack webhook   → payment recorded against the order, status updated
  utility template   → "payment received, we are making it"
```

The link is the security boundary, and it is a good one. **Card details never enter the chat**, never reach a model, and never touch our servers. The existing `lib/redact.ts` stays as the backstop for a customer who types a card number anyway, which they will.

Paystack must be CBN-licensed for this, which it is, and transaction records have to be retained for five years. Worth writing down before anyone designs a data retention policy.

---

## What it costs, and a correction

`whatsapp-agents.md` says Meta charges **per conversation**. That was true when it was written and **is no longer how it works.**

Since July 2025 Meta bills **per delivered template message**, priced by category and country, with volume tiers for utility and authentication and deliberately **no volume discount on marketing**. Replies inside the 24-hour service window are free.

### And it changes again on 1 October 2026

Checked on 12 September 2026, which is **nineteen days before this takes effect**, so it is worth getting into the plan now rather than discovering it in the first invoice.

| What | Until 30 Sep 2026 | From 1 Oct 2026 |
|---|---|---|
| Free-form reply within 24h | free, unlimited | **free for the first 1,000 a month per number**, then charged |
| Utility template inside the window | free | **charged from the first one** |
| Utility template outside the window | charged | charged |
| Marketing template | charged, no volume discount | unchanged |

The allowance is **per phone number per month and does not roll over**. The 72-hour free entry point for people arriving from a click-to-WhatsApp ad survives.

**What this means for this shop.** A thousand free service messages a month is roughly thirty a day. For a shop fielding a handful of enquiries a day that is comfortably free, and for a shop having genuine conversations at scale it is not. Since an agent replying conversationally sends far more messages than a human would, **the agent's chattiness now has a price**, which it did not last month.

Two consequences worth designing for:

1. **Say it in one message.** An agent that sends "Sure!" then "Let me check" then the answer has spent three of the thousand to do one message's work. Buttons and Flows help here as well as with clarity.
2. **Count it.** `lib/guard.ts` meters model spend and knows nothing about Meta's. Outbound WhatsApp messages need the same treatment, against the monthly allowance rather than a daily budget.

**The practical rule is unchanged and now better supported: be reactive by default, proactive by exception.**

This is the number that should replace the guess in the proposal. It is not "₦30,000 of AI"; it is model tokens, which are measured and small, plus a per-notification fee that scales with outbound volume and nothing else.

---

## WhatsApp Flows, for anything with fields

Free text is a poor way to collect a delivery address. **Flows** are Meta's native in-chat forms: they render inside WhatsApp, post to an encrypted HTTPS endpoint you control, and must be answered with a 200 in under ten seconds.

Use them for delivery details, size and finish selection, and the project brief. Use conversation for everything else. A form is better than a chat whenever the shape of the answer is known in advance, and `whatsapp-agents.md`'s line about "a flat image and buttons" predates this.

---

## Build order

1. **Server-side cart** for signed-in customers, with merge on sign-in. Useful on its own, and nothing else works without it.
2. **Conversation state** keyed by phone, with the staff inbox and a `handled_by` flag so a human can take over and the agent stops.
3. **Webhook receiver**: signature verification, message-id dedupe, immediate 200, async reply.
4. **Read-only tools first.** Catalogue, sizing, order status. No writes at all. Ship it behind a staff-only test number and watch it for a week.
5. **Lead capture**, which is already a solved problem on the website.
6. **Cart and quote.** Still no commitment.
7. **`place_order` behind a confirmation button**, with idempotency. This is the first tool that can be wrong in a way that costs money.
8. **`payment_link`** once Paystack is live.
9. **Templates** submitted in parallel from step 3 onward, because approval waits for nobody.

Steps 1 to 3 are the real work. Everything after is one tool at a time behind a gate that already exists.

---

## Still unanswered, and only Ope can answer

- **The number.** Unchanged and still the blocker: registering the existing line removes it from the WhatsApp app on her phone. A second number is the low-risk answer and has not been put to her.
- **How much of this she actually wants automated.** A shop whose charm is that Ope answers personally may not want an agent placing orders at all. Support and sizing might be the whole of it.
- **What happens when the agent is wrong in front of a customer.** There needs to be an answer before launch, not after.
