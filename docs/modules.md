# What the back office needs to run the business

> Historical planning document. For the 28 September 2026 code audit and proposed build sequence, use [Admin research and roadmap](ADMIN-RESEARCH-AND-ROADMAP.md). In particular, the localStorage/database gap, manual order entry gap, and Money stub status described below have since changed.

An honest map of the modules between an enquiry arriving and cash landing, what exists today, and what is missing. Written against how this shop actually works: retail pieces sold mostly over WhatsApp, plus hospitality projects priced per room.

Nothing here is a commitment. It is the list to argue with before anything is built.

---

## Where it stands

| Module | State | Note |
|---|---|---|
| Enquiries | **Built** | Channel and transcript attached. Assistant captures leads. |
| Orders | **Built** | Items, delivery, status, payment status |
| Products and stock | **Built** | Price and quantity. No cost, so no margin. |
| Customers | **Built, thin** | A list. No order history, no value, no segments. |
| Assistant | **Built** | Chat to draft order, and the honest list of what AI is not for |
| Production | Stub | |
| Deliveries | Stub | |
| Projects and quotes | Stub | |
| Money | Stub | |
| Settings | Stub | |

And five things that are not even stubs, discussed below: **quotes, purchasing, returns, staff and roles, audit**.

---

## The gaps that actually cost money

These are ordered by what they cost her, not by how interesting they are to build.

### 1. There is no cost price, so there is no margin

`products` carries `priceMinor` and nothing about what the piece cost to make or buy. She can see revenue and cannot see profit. A shop that cannot tell which pieces earn cannot decide what to promote, what to discount, or what to stop stocking.

This is a small schema change and the single highest-value one on the list: `costMinor` on the product, landed cost on the purchase, margin on the order line.

### 2. Quotes do not exist, and quotes are how the big money arrives

An order assumes a price already agreed. A hotel refurbishing 22 rooms, or anyone wanting a size that is not in the catalogue, needs a **quote**: a priced document with a validity date that can be revised, accepted, and then become an order.

Right now that whole conversation happens in WhatsApp and lives nowhere. The proposal sells this ("we quote per room") and the system cannot do it.

### 3. Payment is unreconciled

The cart ends at WhatsApp and payment status is typed in by hand. Once Paystack is live there are two records of the same money, and nobody is checking they agree. The README already flags "who reconciles gateway payouts against orders" as an unanswered policy question. It is a module, not just a policy.

### 4. Returns and damages are unhandled

This is a frame shop. Glass breaks, corners get knocked in transit, a print arrives wrong. There is no way to record a return, a replacement, or a write-off, which means stock and money both drift from reality the first time it happens.

### 5. Purchasing and suppliers are invisible

Frames, mounts, glass and prints come from somewhere and cost something. Without purchase records there is no landed cost, no reorder point, and no answer to "why did we run out".

---

## The modules, end to end

### Lead to cash

**Enquiries** *(built)* — Inbound from website, WhatsApp, Instagram, walk-in. Carries the channel and the full transcript. Next: assignment to a person, follow-up reminders, and a reason when one is marked lost.

**Quotes** *(missing)* — Line items at agreed prices, validity date, revisions, accept, convert to order. Needed for bespoke sizes and every hospitality job.

**Orders** *(built)* — Next: created by hand as well as by the extractor, a proper order detail view, part payments, and a per-line margin once cost exists.

**Payments and reconciliation** *(stub)* — Gateway webhooks, payment against order, settlement matched to payouts, outstanding aged oldest first.

**Production** *(stub)* — Only made-to-order pieces. A job per order line: printing, framing, QC, ready. Who is making it and when it is promised.

**Deliveries** *(stub)* — Dispatch, area, rider or courier, cost, proof of delivery. Delivery cost is currently quoted in conversation and recorded nowhere, which is a silent margin leak.

**Returns and damages** *(missing)* — Reason, replacement or refund, restock or write-off, and whose cost it was.

### The business behind it

**Products and stock** *(built)* — Next: cost price, margin, low-stock threshold, and the ability to add a piece from this screen rather than in a file.

**Purchasing and suppliers** *(missing)* — Who supplies what, purchase orders, landed cost, reorder points.

**Customers** *(built, thin)* — Next: order history on the record, lifetime value, and the repeat-buyer list, which for a decor business is the cheapest revenue available.

**Projects and quotes** *(stub)* — The hospitality pipeline. Per-room specification, room count, installation scheduled separately from delivery, staged invoicing.

**Money** *(stub)* — Cash in, outstanding, what the shop took this week and this month, and a simple profit line once cost exists.

**Reporting** *(missing)* — What sells, what is slow, which channel converts. She has three Instagram accounts and a website; knowing which one actually produces orders decides where her effort goes.

### Operating it

**Staff and roles** *(missing)* — The moment anyone but Ope logs in, "who can see the money" and "who can mark an order delivered" need answers. Today there is one shared passcode and no roles, which is correct for one person and wrong for three.

**Settings** *(stub)* — Delivery zones and prices, lead times, refund terms, escalation contacts, WhatsApp templates. This is where the four policy questions in the root README actually live.

**Audit log** *(missing)* — Who changed a price, who marked something paid. Not needed for one person. Needed the day it is not one person.

---

## A sensible order

**First, because they unblock money:**
1. Cost price and margin (small change, immediate answer to "what earns")
2. Quotes (unblocks every hospitality job)
3. Order detail view, and creating an order by hand

**Second, because they stop leaks:**
4. Payments and reconciliation, once a gateway is live
5. Deliveries, with the cost recorded
6. Returns and damages

**Third, because they are needed once she is not alone:**
7. Staff and roles, and the audit log
8. Settings, holding the real policies
9. Reporting

**Purchasing** sits outside this order. It is worth doing early if she is importing or buying in bulk, and can wait if she mostly makes to order. **That question has not been asked, and it changes the answer.**

---

## One thing to settle before building any of it

Everything above assumes a database. Today the catalogue is a typed file and the admin writes to `localStorage`, which means the whole back office lives in one browser on one device. That is fine for showing the shape of the thing and useless for running a business.

The first real module is therefore not on this list: it is **a database and an API**, with the screens rewritten to read from it. The current code was deliberately written so that swap changes the source of the data and not the screens, but it is still the gate everything else waits behind.
