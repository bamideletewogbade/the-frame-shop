# How to connect WhatsApp, and what it costs

The transport decision, made against ease of setup, price, and a preference for open source. Researched 12 September 2026.

Short version: **use Meta's Cloud API directly, write the agent ourselves, and put the open source where it belongs, which is our code and not the transport.**

---

## The options, honestly

### 1. Unofficial libraries: Baileys, whatsapp-web.js, and the wrappers around them

Open source, free, no Meta account, no business verification, working in an afternoon. Everything the brief asks for on paper.

**And they are the wrong answer here, decisively.** They reverse-engineer WhatsApp Web, which is against Meta's terms, and the enforcement is not theoretical. Reported figures: **68% of businesses using unofficial automation see a ban within twelve months**, and detection typically lands in **two to eight weeks**. Meta took down the original Baileys repository in 2023.

The thing being risked is not a server. **Ope's WhatsApp number is the business.** One number carries all three Instagram accounts and every customer she has. A ban is not an outage, it is losing the customer list and the only channel they know how to reach her on. There is no amount of free that makes that a sensible trade for a client's primary line.

They remain reasonable for a hobby project on a number you do not mind losing. That is not this.

### 2. On-premises API

Self-hosted, which sounds like the open-source answer. **Meta is deprecating it.** Nothing new should start here.

### 3. A BSP (Twilio, 360dialog, Wati, and the rest)

Easiest signup, and they add a per-message or per-seat markup on top of Meta's own pricing, plus lock-in on templates and numbers. For a shop this size the markup is the entire objection.

### 4. Meta Cloud API, direct

**Meta hosts it. It is free at the BSP layer. Meta bills the card in Business Manager directly.** No middleman, no markup, no vendor between us and the platform. Compliant by construction, so no ban risk from the integration itself.

The cost is calendar time: Business verification, a WhatsApp Business Account and template approval each take real days and can be rejected. That is the honest trade, and it is the same trade for anything compliant.

**This is the recommendation.**

---

## So where does open source actually go

Not in the transport. It goes everywhere else, and that is most of the work:

| Piece | Choice | Why |
|---|---|---|
| Transport | Meta Cloud API | Only compliant path; free at the BSP layer; no markup |
| Webhook, agent, tools | **Our own code, in this repo** | Already written for the website. The agent calls the same functions. |
| Models | **OpenRouter**, already wired | One key, cheap model first, hard spend ceiling. Swappable per route. |
| Database | Neon Postgres, already wired | |
| Hosting | Cloudflare Workers, already wired | Webhook is one more route |
| Staff inbox | Build it, small | Chatwoot is the obvious open-source answer and is a whole second system to host, back up and keep upgraded. The inbox we need is a list, a transcript and a "take over" button, and it belongs beside Orders and Enquiries rather than in a separate product with its own login. |

The point worth making to anyone comparing this to an off-the-shelf chatbot SaaS: **there is no per-conversation vendor fee in this stack at all.** Meta's own message pricing, model tokens, and infrastructure we already pay for. Nothing else.

---

## A policy change that constrains the design

**Meta banned general-purpose AI chatbots on the Business Platform on 15 January 2026** (new accounts since 15 October 2025). Open-ended, assistant-style bots are out. Meta's own wording keeps **structured bots for support, order tracking, bookings, notifications and sales** explicitly allowed and encouraged.

This shop's agent is squarely in the allowed category, and the design already reflects it: a named set of tools over a real catalogue, not a chat assistant that happens to sell frames. Worth stating plainly because it changes how the thing should be *described* as well as built.

**Do not position it as "an AI assistant on WhatsApp".** It is order tracking, sizing help and support, for one shop, with a language interface. That is both what Meta permits and what it actually is.

---

## What it costs

Three lines, and only one of them scales with success.

**1. Meta.** Per delivered template, by category and country. Replies inside the 24-hour window are free until 1 October 2026, then free for the first 1,000 per number per month. See `whatsapp-actions.md` for the table.

**2. Models.** Measured on this project: a chat reply is about **$0.0003**, a wall render about **$0.068**, roughly two hundred times more. Triage on a cheap model keeps most messages in the first category. `lib/guard.ts` already caps the day.

**3. Infrastructure.** Already paid for. The webhook is another Worker route and another few rows in Neon.

The recurring cost is therefore **Meta's outbound messages plus a small model bill**, and the ₦30,000 in the proposal should be re-derived from expected notification volume rather than guessed.

---

## Setup, in the order things block each other

1. **Decide the number.** Still unasked, still the blocker. Registering the existing line removes it from the WhatsApp app on her phone. A second number is the low-risk answer.
2. **Meta Business verification.** Longest lead time. Start it first.
3. **WhatsApp Business Account**, phone number registered, permanent access token issued.
4. **Webhook URL and verify token.** One route on the Worker that already exists.
5. **Templates written and submitted.** Approval is slow and independent of everything else, so it runs in parallel from here.
6. **Payments**: Paystack, already the plan. No WhatsApp Pay in Nigeria.

Steps 1 and 2 are calendar, not work. Everything else is a day or two.

---

## What is being built now, before any of that

None of the above can start until Ope answers a question she has not been asked. So the agent is being built **against a transport interface rather than against Meta**, with two implementations:

- **`console`**: a local simulator that feeds messages through the identical pipeline and prints replies. Works today, no credentials, no Meta account.
- **`cloud`**: the real Cloud API, selected by configuration once the credentials exist.

Everything above the transport — the tools, the conversation state, the confirmation flow, the idempotency, the spend accounting — is identical for both and testable now. Connecting Meta becomes a config change rather than a rewrite, and we find out whether the agent is any good before anyone commits a phone number to it.
