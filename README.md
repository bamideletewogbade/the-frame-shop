# The Frame Shop

Client build for Ope's three-brand wall frame and decor business in Lagos. Delivered by Aksen Labs.

This folder is the product. The commercial relationship, discovery notes and pricing live in `Aksen-Labs/clients/opes-tfs/`.

## Status

**Nothing is signed.** There is a working preview build in `app-mvp/`, built to win the work rather than because the work is agreed. Every price and product in it is invented. See [app-mvp/README.md](file:///c:/Users/HP/Desktop/Side%20Hustle/The-Frame-Shop/app-mvp/README.md).

What runs today: the storefront, the projects room, a bag that hands off to WhatsApp, a passcode-protected back office, a "see it on your wall" preview that hangs a piece on the customer's own photograph at true size, and five AI routes on OpenRouter (customer chat, wall photograph sizing, room measuring, a photographic render, and a WhatsApp conversation to draft order extractor for staff).

What is not built: card checkout, the WhatsApp agent, a database, and five of the admin modules.

| | |
|---|---|
| Client | Ope, The Frame Shop (@theframe_shop, @tfs_gallery, @decors_store) |
| Market | Lagos, Nigeria. Prices in NGN |
| Contact route | One WhatsApp number: +234 816 857 2880 |
| Blocking | Her answers to the questions page, and the checkout decision below |

## What is being built

One website under The Frame Shop, with two journeys:

- **Shop** for decor, art and ornaments. Browse, price, order.
- **Projects** for bespoke and hospitality work. Portfolio, installations, request a quote.

Plus an admin side she runs herself, and agents on WhatsApp: customer facing for enquiries, internal facing for her staff.

## Decided

**Card payments from day one** (2026-09-06). Normal checkout on the site through Paystack or Flutterwave, and a secure payment link sent by the WhatsApp agent. WhatsApp does not take card details in chat in Nigeria, so the link is the real mechanism, not a compromise.

## Raise with her before anything is signed

**The WhatsApp number.** The proposal promises the agent on WhatsApp. Putting +234 816 857 2880 on the WhatsApp Business Platform means that number stops working in the ordinary WhatsApp and WhatsApp Business apps, and the chat history does not come with it. For a business where one number carries all three Instagram accounts, that is a business decision, not a technical detail. The realistic answer is probably a second number for the agent.

**The ₦30,000 per month is described as "AI subscriptions," and the AI is not the cost.** Measured against the live API, a customer reply costs about $0.0003 and a wall photograph about $0.0009. ₦30,000 buys tens of thousands of replies. The actual recurring spend will be WhatsApp conversation fees and hosting. The margin is fine. The label is wrong, and it will not survive her asking what she is paying for.

**Seven weeks is tight** for storefront, Paystack, admin and a WhatsApp agent, with Meta business verification sitting on the critical path.

## Needed from her before this can ship

Not code, policy. The build cannot launch without her answers:

- Refund terms
- What happens when stock is wrong
- Who reconciles gateway payouts against orders
- The delivery promise, per area

## Still open

Which of the three packages she takes. See `docs/proposal-for-ope.md` or `Aksen-Labs/clients/opes-tfs/services-and-pricing.md`. Scope the scaffold to the package, not to the maximum.

## Folders & Documents

- `docs/` — build decisions and scope as they are agreed
  - [proposal-for-ope.md](file:///c:/Users/HP/Desktop/Side%20Hustle/The-Frame-Shop/docs/proposal-for-ope.md) — client proposal ready to share with Ope
  - `The-Frame-Shop-Client-Proposal.docx` — formatted Word document export
  - [assets.md](file:///c:/Users/HP/Desktop/Side%20Hustle/The-Frame-Shop/docs/assets.md) — image guidelines
- `design/` — the visual direction ([direction.md](file:///c:/Users/HP/Desktop/Side%20Hustle/The-Frame-Shop/design/direction.md))
- `assets/from-instagram/` — images saved from her grid, for the draft only. See the warning in `docs/assets.md`
