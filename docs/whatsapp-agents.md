# The WhatsApp agent, and why it is several agents

Design notes for taking the assistant onto WhatsApp. Nothing here is built yet. It is written now because two of the constraints have long lead times and one of them is a business decision Ope has not been asked to make.

---

## Read this part first

### The number is not a technical detail

Registering **+234 816 857 2880** on the WhatsApp Business Platform takes that number **out of the ordinary WhatsApp and WhatsApp Business apps**. Chat history does not come with it. Once it is on the API, every message in and out goes through software.

For this business that is not a migration, it is a change to how the shop operates. One number carries all three Instagram accounts and every customer she has. If the agent has a bad week, she cannot simply pick up her phone and carry on as before.

**The realistic answer is a second number for the agent**, with the existing one left alone until the thing has proved itself. That costs a little and removes almost all of the risk. It has not been put to her.

### The lead times are not in our control

Meta Business verification, a WhatsApp Business Account, and message template approval each take real calendar time and can be rejected. None of it can be compressed by working harder. If a launch date is promised, this is the item that will miss it.

### Outside 24 hours, you cannot just send a message

WhatsApp allows free-form replies only within 24 hours of the customer's last message. Outside that window you may only send **pre-approved templates**. Every "your order is ready" and "your delivery is on the way" is therefore a template that must be written, submitted and approved in advance, and the copy cannot be improvised later.

---

## One brain, several doors

The website chat, WhatsApp and eventually Instagram are **transports**, not products. The same assistant answers on all of them, and the channel travels with every lead so she can see which door someone came through. That is already true in the code: `/api/concierge` is channel-agnostic and `captureLead` records `channel`.

What changes on WhatsApp is everything around the brain:

| | Website | WhatsApp |
|---|---|---|
| Conversation state | Held in the browser | **Must be server-side, keyed by phone number** |
| Rich output | Interactive canvas | Images, buttons, and **Flows** for anything with fields |
| Who is talking | Anonymous until they say | Known immediately, and **verified by Meta** |
| Initiating contact | Impossible | Possible, but only via approved templates |
| Cost | Model tokens only | Model tokens **plus a fee per outbound template** |

The second row is why `/api/render` exists. There is no canvas to drag on WhatsApp, so the wall preview has to arrive as a picture.

---

## Why several agents and not one prompt

One large prompt that does everything is cheaper to write and worse in every other way. The split is by **risk and by tools**, not by topic.

```
                    inbound message
                          │
                    ┌─────▼─────┐
                    │  TRIAGE   │  cheapest model, no tools
                    └─────┬─────┘  classify intent, pick one
        ┌─────────┬───────┼────────┬──────────┬─────────┐
        ▼         ▼       ▼        ▼          ▼         ▼
     SALES     SIZER   ORDER    SUPPORT   PROJECT    HUMAN
   catalogue   photo   cart +   status,   hotels,   handoff
   questions   → size  payment  returns   bespoke
        │         │       │        │          │         │
        └─────────┴───────┴────────┴──────────┴─────────┘
                          │
                   guardrails: slug resolution, PAN redaction,
                   spend ceiling, rate limit, no invented prices
```

**Triage** reads the message and picks one specialist. It holds no tools and cannot say anything to the customer, so the cheapest model does it. This is also the cost control: most messages never reach an expensive model.

**Sales** answers catalogue questions and recommends pieces. Read-only. It is the current `/api/concierge`.

**Sizer** takes a photograph and returns a measurement and a composited picture. Already built as `/api/stage`, `/api/fit` and `/api/render`.

**Order** builds a cart, confirms it back, and issues a payment link. **This is the only agent that can touch money**, which is exactly why it is separate. A narrow agent has a narrow blast radius.

**Support** answers "where is my order", handles complaints and starts returns. Reads order state; changes little.

**Project** handles hotels, bulk and bespoke. Its job is to collect the brief properly and **always hand to a person**. It never quotes.

**Human handoff** is not a fallback, it is a first-class path. It needs somewhere for staff to take over, which is a back office module that does not exist yet.

### What this buys

- **Least privilege.** The agent answering "do you deliver to Abuja" cannot issue a payment link.
- **Cost.** Triage on a cheap model, specialists only when earned. Measured today: a chat reply is about $0.0003 and a photographic render about $0.068, a 200x difference. Routing decides which of those a message costs.
- **Testability.** Each agent has a small, checkable job. "Does the order agent ever invent a price" is a question with an answer.
- **Failure isolation.** A bad sizing answer is a bad answer. A bad order answer is a wrong charge.

---

## What has to be built that does not exist

1. **Server-side conversation state**, keyed by phone number, with a sensible expiry. The browser holds this today and WhatsApp has no browser.
2. **Webhook receiver and sender** for the Cloud API, with signature verification and idempotency. Meta retries; a retried "confirm my order" must not order twice.
3. **A staff inbox in the back office** so a person can watch and take over a conversation. Without it, "handoff to a human" means nothing.
4. **Template library**, written and submitted early because approval is slow.
5. **Outbound cost accounting.** Meta bills per delivered template, by category and country. The existing daily spend ceiling covers model cost only and would not see this at all. See `whatsapp-actions.md`.
6. **Identity.** A phone number is a customer. Recognising a returning buyer and greeting them with their order history is most of the value and needs the customer record to be real, not `localStorage`.

---

## What carries over unchanged

Everything that makes the current assistant safe is channel-independent and should be reused rather than rewritten:

- **Slug resolution.** The model names a piece; the server resolves it against the catalogue. A hallucinated product cannot become a priced line.
- **Card redaction** before anything reaches a model, with Luhn checking so Nigerian phone numbers survive.
- **Lead validation.** Phone numbers normalised and checked, including not capturing the shop's own number.
- **Rate limits and a daily spend ceiling**, with image generation on its own tighter budget.
- **No invented prices, stock or delivery dates.** Ever.

---

## Suggested order

1. **Ask Ope about the number.** Nothing else starts until that is decided.
2. Start Meta Business verification, because it is the long pole.
3. Build server-side conversation state and move the website chat onto it. This is useful on its own and de-risks the WhatsApp work.
4. Build the staff inbox and handoff.
5. Webhook receiver, one agent only (Sales), behind a staff-only test number.
6. Add Sizer, then Order, then Support. Project last, since it only collects and escalates.
7. Templates in parallel throughout, because approval waits for nobody.

---

## The commercial note

The proposal prices ₦30,000 a month as "AI subscriptions". Measured, the models are nowhere near that.

**Correction to an earlier version of this note.** It said Meta charges per conversation. Since July 2025 that is no longer true: billing is **per delivered template message**, by category and country, and replies inside the 24-hour service window are free. That changes the shape of the bill and mostly in the shop's favour, because a busy, talkative agent is nearly free and the cost is driven by how many notifications the shop pushes out.

The line still needs re-deriving before launch, but from **expected outbound template volume**, not conversation count. Working in `whatsapp-actions.md`.
