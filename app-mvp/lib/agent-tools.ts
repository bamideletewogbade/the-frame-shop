/**
 * What the agent can do, and nothing else.
 *
 * SERVER ONLY.
 *
 * THE POINT OF THIS FILE. Every tool here is a thin wrapper over a function the
 * website already calls. There is no second implementation of the shop: the
 * agent prices a cart with `priceCart`, places an order with `createOrder`, and
 * reads the catalogue from `data/catalogue.ts`, exactly as /api/cart and
 * /api/checkout do. The day a price changes, both change, because there is only
 * one of them.
 *
 * THE RULE, unchanged from everywhere else in this build:
 *
 *     The model returns identifiers. The server resolves them against real data.
 *
 * Every argument below is a slug, a quantity, a reference or an area. Nothing
 * takes a price, a size, a stock level or a delivery date, so no amount of
 * confident nonsense from a model can produce a wrong charge.
 *
 * AUTHORITY IS TIERED, and the tier is enforced by which tools are even
 * offered, not by telling the model to be careful. A capability the agent does
 * not have cannot be talked out of it.
 *
 *   tier 0, anyone        catalogue, sizing, leaving a name and number
 *   tier 1, known phone   own orders, cart, placing an order
 *   tier 2, never here    changing an email or phone, refunds, discounts
 *
 * Tier 2 is deliberately absent. Nigerian numbers get recycled, so possession
 * of a phone must not be enough to take an account over. Those live on the
 * website behind a password, and the agent's answer is a link.
 */

import { money, categories, soldOut } from '@/data/catalogue';
import { liveProducts } from '@/lib/products';
import { addToCart, clearCart, priceCart, readCart, setCartQty } from '@/lib/cart';
import { createOrder, findOrder, captureLead, OutOfStock } from '@/lib/repo';
import { db } from '@/lib/db';
import { isCustomerNumber } from '@/lib/phone';
import { describeWidth, fitWall, parseWallWidth } from '@/lib/sizing';
import { fitPhotograph } from '@/lib/fit';
import { compositeAvailable } from '@/lib/composite';
import type { Conversation } from '@/lib/conversations';
import { setHandledBy, setState } from '@/lib/conversations';
import { getSettings } from '@/lib/settings';
import { lagosTime, matchZone, outsideTime } from '@/data/settings';

type Row = Record<string, unknown>;
const str = (value: unknown, fallback = '') => (typeof value === 'string' ? value : fallback);
const num = (value: unknown) => (typeof value === 'number' ? value : Number(value ?? 0) || 0);

/** What a tool gives back. `say` is for the customer; `data` is for the model. */
export type ToolResult = { ok: boolean; say: string; data?: unknown };

export type ToolContext = {
  conversation: Conversation;
  /** Null when the number has never bought anything and has no account. */
  customerId: string | null;
};

/* ---- tier 0: no identity needed ---------------------------------------- */

/**
 * Words that carry no signal in a frame shop's catalogue.
 *
 * "How much are your frames?" was matching on the word FRAMES, which appears in
 * every multi-panel size label, so the answer was the gallery sets and the
 * hotel room set: the shop was quoted as starting at ₦64,000 when it starts at
 * ₦38,000, and a per-project price was offered as a retail one. In a shop that
 * sells frames, "frame" is not a search term, it is punctuation.
 */
const NOISE = new Set([
  'frame', 'frames', 'framed', 'framing', 'wall', 'walls', 'art', 'artwork',
  'piece', 'pieces', 'print', 'prints', 'picture', 'pictures',
  'how', 'much', 'are', 'your', 'you', 'the', 'a', 'an', 'is', 'do', 'have',
  'got', 'any', 'what', 'for', 'and', 'me', 'my', 'i', 'want', 'need', 'like',
  'please', 'can', 'get', 'buy', 'looking', 'in', 'of', 'to', 'on', 'with',
]);

export async function searchCatalogue(query: string): Promise<ToolResult> {
  const words = query.toLowerCase()
    .split(/\W+/)
    .filter((word) => word.length > 1 && !NOISE.has(word));

  const products = await liveProducts();
  const hits = products
    .map((product) => {
      const haystack = `${product.name} ${product.sizeLabel} ${product.finish} ${product.blurb} ${
        categories.find((c) => c.id === product.categoryId)?.name ?? ''
      }`.toLowerCase();
      return { product, score: words.filter((word) => haystack.includes(word)).length };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);

  /**
   * NO MATCH RETURNS THE CHEAPEST FEW, not an arbitrary slice.
   *
   * `products.slice(0, 5)` answered "how much are your frames?" with whatever
   * happened to be first in the file, which included the hotel room set: a per
   * project price, not a retail frame. The customer was told the shop starts at
   * ₦64,000 when it starts at ₦38,000, which is both wrong and the kind of
   * wrong that loses a sale before it starts.
   */
  const list = hits.length
    ? hits.map((h) => h.product)
    : [...products]
        .filter((product) => !product.madeToOrder)
        .sort((a, b) => a.priceMinor - b.priceMinor)
        .slice(0, 5);

  return {
    ok: true,
    // Sold out is said, so the assistant never offers what cannot be ordered.
    say: list.map((p) => `${p.name}, ${p.sizeLabel}, ${p.finish}, ${money(p.priceMinor)}${soldOut(p) ? ', SOLD OUT' : ''}`).join('\n'),
    // The model gets slugs so it can refer to a piece in a later tool call
    // without having to spell the name back correctly.
    data: list.map((p) => ({ slug: p.slug, name: p.name, sizeLabel: p.sizeLabel, finish: p.finish, price: money(p.priceMinor) })),
  };
}

export async function pieceDetail(slug: string): Promise<ToolResult> {
  const product = (await liveProducts()).find((candidate) => candidate.slug === slug);
  if (!product) return { ok: false, say: 'I could not find that piece.' };

  return {
    ok: true,
    say: `${product.name}. ${product.sizeLabel}, ${product.finish}. ${money(product.priceMinor)}. ${product.blurb}`,
    data: {
      slug: product.slug, name: product.name, sizeLabel: product.sizeLabel,
      finish: product.finish, price: money(product.priceMinor),
      madeToOrder: product.madeToOrder,
    },
  };
}

/**
 * The things the shop gets asked twenty times a week.
 *
 * Every one of these used to be a handoff. "Do you deliver to Abuja" was
 * fetching a human to read out a line that is printed on the website, which
 * wastes Ope's time, makes the agent look useless, and after 1 October costs a
 * message to say nothing.
 *
 * The facts live here rather than in the prompt so they cannot be paraphrased
 * into something slightly wrong. The model quotes them; it does not compose
 * them.
 */
export async function shopFacts(topic: string): Promise<ToolResult> {
  // The address, hours and delivery prices come from Settings, so the shop can
  // change them without a deploy. Everything else is still written here.
  const { business, zones, delivery, custom } = await getSettings();
  const times = `Lagos: ${lagosTime(delivery)}. `
    + `Outside Lagos: ${outsideTime(delivery)} depending on distance, by courier. Custom framing is made first, which takes ${custom.leadDays} working days, and delivery times count from then.`;
  const FACTS: Record<string, string> = {
    delivery: zones.length
      ? zones.map((zone) => `${zone.name}${zone.places ? ` (${zone.places})` : ''}: ${money(zone.feeMinor)}${zone.days ? `, ${zone.days}` : ''}.`).join(' ')
        + ` ${times} Anywhere else is quoted per order once we know the area, and confirmed before you pay.`
      : `${times} The cost is quoted per order once we know the area, and confirmed before you pay.`,
    payment: 'Bank transfer, cash, or card. Nothing is charged when you place an order: the shop '
      + 'confirms the total including delivery first, then sends payment details.',
    leadTime: `Pieces in stock are ready to ship. Made to order pieces take about ${delivery.madeToOrderDays} working days, unless the piece says otherwise.`,
    location: `The shop is at ${business.address}.${business.hours ? ` Open ${business.hours}.` : ''}`,
    custom: 'Yes, custom sizes are made to order. Send the measurements or a photograph of the wall '
      + 'and the shop will work out what fits and quote it.',
    returns: 'If a piece arrives damaged the shop replaces it. Tell us within a few days and send a photograph.',
    installation: 'Every piece arrives wired and ready to hang. For hotels and larger projects the shop installs.',
  };

  const wanted = topic.toLowerCase();
  const matched = Object.entries(FACTS).filter(([key, value]) =>
    wanted.includes(key.toLowerCase()) || value.toLowerCase().split(/\W+/).some((word) => word.length > 4 && wanted.includes(word)));

  const chosen = matched.length ? matched : Object.entries(FACTS);

  return {
    ok: true,
    say: chosen.map(([, value]) => value).join('\n\n'),
    data: Object.fromEntries(chosen),
  };
}

/**
 * What size suits a wall. The question this shop exists to answer.
 *
 * Takes whatever the customer said about their wall, so "about 3 metres",
 * "120cm" and "8 foot" all work. If no measurement can be read out of it, that
 * is said plainly rather than guessed at, because a confident recommendation
 * from a made up wall width is worse than asking again.
 */
export async function sizeForWall(description: string): Promise<ToolResult> {
  const inches = parseWallWidth(description);

  if (!inches || inches < 12 || inches > 600) {
    return {
      ok: false,
      say: 'Ask how wide the wall is. Metres, feet or centimetres are all fine, and roughly is fine too.',
    };
  }

  const fit = await fitWall(inches);

  if (!fit.matches.length) {
    return {
      ok: false,
      say: `A wall of ${describeWidth(inches)} is smaller than anything in the catalogue. `
        + 'Offer a custom size and use handoff.',
    };
  }

  return {
    ok: true,
    say: `For a wall ${describeWidth(fit.wallInches)}, the piece should span about `
      + `${fit.idealLowInches} to ${fit.idealHighInches} inches across. These suit it:\n`
      + fit.matches.map((match) =>
        `${match.name}, ${match.sizeLabel}, ${match.finish}, ${match.price}. `
        + `Spans ${match.footprintInches} inches, covering ${Math.round(match.coverage * 100)}% of the wall.`,
      ).join('\n'),
    data: fit,
  };
}

/**
 * Sizes a wall from the photograph the customer just sent.
 *
 * THE PHOTOGRAPH IS NOT AN ARGUMENT. The model never sees a data URL and could
 * not pass one back if it did: images are megabytes, and a model asked to echo
 * one would corrupt it and burn the token budget doing so. The picture is put
 * into the conversation's state when it arrives, and this reads it from there.
 * The model only decides WHEN to look.
 */
export async function sizeFromPhoto(context: ToolContext, note: string): Promise<ToolResult> {
  const image = str(context.conversation.state.photo);

  if (!image) {
    return {
      ok: false,
      say: 'There is no photograph in this conversation. Ask them to send one of the wall, '
        + 'standing back far enough to include a door or a sofa so the scale can be judged.',
    };
  }

  try {
    const fit = await fitPhotograph(image, note);

    // Used once and dropped. Keeping it would have the agent answering about
    // last week's wall when somebody asks a new question, and a photograph of
    // the inside of somebody's home is not a thing to hold longer than the job
    // needs.
    await setState(context.conversation.id, { photo: null });

    return {
      ok: true,
      say: `${fit.reply}\n`
        + (fit.reference ? `Judged against: ${fit.reference}.\n` : '')
        + (fit.wallEstimate ? `Wall looks about ${fit.wallEstimate}.\n` : '')
        + (fit.suggestions.length
          ? fit.suggestions.map((s) => `${s.name}, ${s.sizeLabel}, ${s.finish}, ${s.price}`).join('\n')
          : ''),
      data: fit,
    };
  } catch (error) {
    console.error('[sizeFromPhoto]', error instanceof Error ? error.message : error);
    await setState(context.conversation.id, { photo: null });
    return {
      ok: false,
      say: 'The photograph could not be read. Ask for a wider shot with a door, a sofa or a person in it.',
    };
  }
}

/**
 * Draws the piece on a wall and sends the picture.
 *
 * WHY A PICTURE AND NOT A NUMBER. "Sixty inches wide" means nothing to most
 * people. The same piece shown above a sofa answers the question instantly, and
 * showing scale is the thing this shop does that nobody else in Lagos does.
 *
 * THE ROOM IS OURS, NOT THEIRS. Compositing onto a customer's own photograph
 * would need /api/stage to measure it first, which is another model call, more
 * latency and more money for a slightly better picture. The shop's own rooms
 * are already measured, so this is free, instant and answers the same question.
 * A customer who wants their own wall is better served by size_from_photo.
 *
 * The agent returns a URL rather than an image. The transport sends it: Meta
 * fetches the link itself, so a megabyte never passes through the Worker.
 */
export async function previewOnWall(slug: string, roomId: string): Promise<ToolResult> {
  const product = (await liveProducts()).find((candidate) => candidate.slug === slug);
  if (!product) return { ok: false, say: 'I could not find that piece.' };

  const room = ROOMS.includes(roomId) ? roomId : 'living-room';
  if (!await compositeAvailable(room, slug)) {
    return { ok: false, say: 'That piece cannot be previewed on a wall yet.' };
  }

  /**
   * MUST BE A URL META CAN ACTUALLY FETCH.
   *
   * WhatsApp does not receive the bytes from us, it receives a link and goes and
   * gets it. This was falling back to OPENROUTER_SITE_URL, which is set to
   * theframeshop.ng because that is what appears on the OpenRouter dashboard,
   * and that domain does not resolve yet. The picture would have silently
   * failed to send with nothing in our logs to say why.
   *
   * PUBLIC_BASE_URL is therefore its own setting, and the preview is simply not
   * offered when it is missing rather than sending a link to nowhere.
   */
  const base = (process.env.PUBLIC_BASE_URL || '').replace(/\/$/, '');
  if (!base) {
    return {
      ok: false,
      say: 'Wall previews are not switched on. Describe the size in words instead: '
        + `the ${product.name} is ${product.sizeLabel}.`,
    };
  }

  return {
    ok: true,
    say: `Sending a picture of the ${product.name} on a ${room.replace(/-/g, ' ')} wall, at its real size.`,
    data: {
      image: `${base}/api/preview?room=${room}&piece=${slug}`,
      caption: `${product.name}, ${product.sizeLabel}, ${product.finish}. ${money(product.priceMinor)}. `
        + 'Drawn at its true size against the furniture in the room.',
    },
  };
}

const ROOMS = ['living-room', 'bedroom', 'hallway', 'hotel-room', 'office'];

/**
 * Records a lead. The same validation the website's assistant uses, because a
 * model told to look for Nigerian mobiles will otherwise hand back a price, a
 * size, or the shop's own number.
 */
export async function leaveDetails(
  context: ToolContext,
  input: { name: string; phone: string; summary: string },
): Promise<ToolResult> {
  if (!isCustomerNumber(input.phone)) {
    return { ok: false, say: 'That number does not look right. Could you send it again?' };
  }

  await captureLead({
    name: input.name || 'Name not given',
    phone: input.phone,
    channel: context.conversation.channel === 'instagram' ? 'instagram' : 'whatsapp',
    message: input.summary,
    capturedByAssistant: true,
  });

  return { ok: true, say: 'Thank you. The shop has your details and will come back to you.' };
}

/* ---- tier 1: needs a known number --------------------------------------- */

/**
 * Addressed to the MODEL, not repeated at the customer.
 *
 * It used to read "tell me the name on your previous order", which the agent
 * then said verbatim to somebody who had just asked for "the big black one"
 * and never ordered anything. They got asked about an order they had never
 * placed instead of being helped to buy a frame.
 *
 * A cart is not something to gatekeep. Keep selling, and get the number at the
 * point it is actually needed.
 */
function needsAccount(): ToolResult {
  return {
    ok: false,
    say: 'This number has no account, so there is no cart to use. Do NOT ask about previous orders. '
      + 'Carry on helping them choose, and when they are ready to order, use leave_details to take '
      + 'their name and number so the shop can finish it with them.',
  };
}

export async function showCart(context: ToolContext): Promise<ToolResult> {
  if (!context.customerId) return needsAccount();
  const priced = await priceCart(await readCart(context.customerId));

  if (!priced.lines.length) return { ok: true, say: 'Your cart is empty.', data: priced };

  return {
    ok: true,
    say: priced.lines.map((l) => `${l.qty} x ${l.name}, ${l.sizeLabel}, ${money(l.lineMinor)}`).join('\n')
      + `\nTotal before delivery: ${money(priced.itemsMinor)}`,
    data: priced,
  };
}

export async function cartAdd(context: ToolContext, slug: string, qty = 1): Promise<ToolResult> {
  if (!context.customerId) return needsAccount();
  const product = (await liveProducts()).find((candidate) => candidate.slug === slug);
  if (!product) return { ok: false, say: 'I could not find that piece.' };

  await addToCart(context.customerId, slug, qty);
  return showCart(context);
}

export async function cartSet(context: ToolContext, slug: string, qty: number): Promise<ToolResult> {
  if (!context.customerId) return needsAccount();
  await setCartQty(context.customerId, slug, qty);
  return showCart(context);
}

/**
 * Prices the cart for an area. Says what it WOULD cost and commits to nothing.
 *
 * Separate from placing the order on purpose: the agent can quote as often as
 * it likes, and committing is a different verb behind a different gate.
 */
export async function quoteCart(context: ToolContext, area: string): Promise<ToolResult> {
  if (!context.customerId) return needsAccount();

  /**
   * AN EMPTY AREA IS REFUSED, not stored.
   *
   * Found in testing: the model called this without an area even though the
   * customer had given one. A quote with no destination was staged anyway,
   * `placeOrder` then refused it for having no area, and the customer said yes
   * four times to a confirmation that could never complete. Refusing here turns
   * a silent loop into one clear instruction the model can act on.
   */
  if (!area.trim()) {
    // Addressed to the MODEL, not the customer. Saying "which part of town" here
    // made the agent demand a street name from somebody who had already said
    // Ikeja GRA, because it repeated the question outwards instead of noticing
    // it had failed to pass an argument it already had.
    return {
      ok: false,
      say: 'You did not pass the area argument. Call quote_cart again with area set to whatever '
        + 'place the customer named. An area as broad as a district is fine.',
    };
  }

  const priced = await priceCart(await readCart(context.customerId));
  if (!priced.lines.length) return { ok: false, say: 'There is nothing in your cart yet.' };

  // The fee comes from the shop's own zone list, matched in code. The model
  // passes an area and never a price, so it cannot talk delivery down.
  const zone = matchZone(area, (await getSettings()).zones);
  const deliveryMinor = zone ? zone.feeMinor : null;

  // Staged rather than acted on. The next thing that happens is a confirmation,
  // and the confirmation reads this, so a "yes" cannot apply to a cart that has
  // changed since the quote was given.
  await setState(context.conversation.id, {
    pending: { kind: 'order', area, itemsMinor: priced.itemsMinor, count: priced.count, deliveryMinor },
  });

  return {
    ok: true,
    say: priced.lines.map((l) => `${l.qty} x ${l.name}, ${l.sizeLabel}, ${money(l.lineMinor)}`).join('\n')
      + `\n\nPieces: ${money(priced.itemsMinor)}`
      + (deliveryMinor === null
        ? `\nDelivery to ${area}: quoted by the shop before you pay.`
        : `\nDelivery to ${area}: ${money(deliveryMinor)}${zone?.days ? `, ${zone.days}` : ''}\nTotal: ${money(priced.itemsMinor + deliveryMinor)}`),
    data: { ...priced, area, deliveryMinor },
  };
}

/**
 * Places the order. THE ONLY TOOL THAT WRITES SOMETHING A CUSTOMER IS BILLED
 * FOR, and it will not run on its own.
 *
 * It requires a `pending` order staged by `quoteCart`, which means the customer
 * has been shown exactly what they are agreeing to. An agent that could jump
 * straight here would be one ambiguous message away from ordering ninety
 * thousand naira of frames because somebody typed "ok".
 */
export async function placeOrder(context: ToolContext): Promise<ToolResult> {
  if (!context.customerId) return needsAccount();

  const pending = (context.conversation.state.pending ?? null) as { kind?: string; area?: string; deliveryMinor?: number | null } | null;
  if (!pending || pending.kind !== 'order' || !pending.area) {
    return { ok: false, say: 'Let me confirm what you are ordering and where it is going first.' };
  }

  const lines = await readCart(context.customerId);
  const priced = await priceCart(lines);
  if (!priced.lines.length) return { ok: false, say: 'There is nothing in your cart.' };

  const sql = db();
  const person = await sql`select name, phone from customers where id = ${context.customerId}` as Row[];

  /**
   * THE PHONE IS THE CONVERSATION, never asked for.
   *
   * This used to take a `phone` argument, so the agent asked a customer on
   * WhatsApp to tell it their phone number. They are messaging FROM it. The
   * number Meta verified on the way in is better evidence than anything they
   * could type, and asking makes the shop look like it is not paying attention.
   */
  let order;
  try {
    order = await createOrder({
    stock: 'strict',
    customerName: str(person[0]?.name) || 'Customer',
    phone: str(person[0]?.phone) || context.conversation.phoneKey,
    area: pending.area,
    channel: context.conversation.channel === 'instagram' ? 'instagram' : 'whatsapp',
    items: priced.lines.map((line) => ({
      productSlug: line.slug, name: line.name, sizeLabel: line.sizeLabel,
      finish: line.finish, qty: line.qty, unitMinor: line.unitMinor,
    })),
    // The fee the customer was shown, from the staged quote. Not re-matched
    // here: if the shop changed a zone price between the quote and the yes,
    // the customer still pays what they agreed to.
    deliveryMinor: typeof pending.deliveryMinor === 'number' ? pending.deliveryMinor : 0,
  });
  } catch (error) {
    // Sold out between the quote and the yes. Said plainly, and nothing is placed.
    if (error instanceof OutOfStock) return { ok: false, say: `Sorry, ${error.message} Shall I adjust your cart?` };
    throw error;
  }

  await sql`update orders set customer_id = ${context.customerId} where id = ${order.id}`;
  await clearCart(context.customerId);
  await setState(context.conversation.id, { pending: null });

  const delivery = typeof pending.deliveryMinor === 'number' ? pending.deliveryMinor : null;
  return {
    ok: true,
    say: delivery === null
      ? `Done. Your order is ${order.reference}, ${money(priced.itemsMinor)} for the pieces. `
        + 'The shop will confirm delivery and how to pay. Nothing has been charged yet.'
      : `Done. Your order is ${order.reference}, ${money(priced.itemsMinor + delivery)} including delivery. `
        + 'The shop will send how to pay. Nothing has been charged yet.',
    data: { reference: order.reference },
  };
}

export async function myOrders(context: ToolContext): Promise<ToolResult> {
  if (!context.customerId) return needsAccount();

  const sql = db();
  const rows = await sql`
    select o.reference, o.status, o.payment,
           to_char(o.due_date, 'YYYY-MM-DD') as due_date,
           coalesce(sum(i.unit_minor * i.qty), 0) + o.delivery_minor as total_minor
    from orders o left join order_items i on i.order_id = o.id
    where o.customer_id = ${context.customerId}
    group by o.id order by o.created_at desc limit 5
  ` as Row[];

  if (!rows.length) return { ok: true, say: 'You have no orders with us yet.' };

  const LABEL: Record<string, string> = {
    new: 'received', confirmed: 'confirmed', in_production: 'being made',
    ready: 'ready', out_for_delivery: 'on the way', delivered: 'delivered', cancelled: 'cancelled',
  };

  return {
    ok: true,
    say: rows.map((row) =>
      `${str(row.reference)}: ${LABEL[str(row.status)] ?? str(row.status)}, ${money(num(row.total_minor))}, promised ${str(row.due_date)}`,
    ).join('\n'),
    data: rows.map((row) => ({ reference: str(row.reference), status: str(row.status) })),
  };
}

export async function orderStatus(context: ToolContext, reference: string): Promise<ToolResult> {
  if (!context.customerId) return needsAccount();

  const sql = db();
  // Scoped to the caller IN THE QUERY. There is no path that reads any order
  // and then checks whether it belongs to them, so there is nothing to forget.
  const rows = await sql`
    select id from orders
    where customer_id = ${context.customerId} and upper(reference) = upper(${reference})
  ` as Row[];

  if (!rows.length) return { ok: false, say: `I cannot find ${reference} on your account.` };

  const order = await findOrder(str(rows[0].id));
  if (!order) return { ok: false, say: `I cannot find ${reference} on your account.` };

  return {
    ok: true,
    say: `${order.reference}: ${order.status.replace(/_/g, ' ')}, ${order.payment.replace(/_/g, ' ')}. `
      + (order.dueDate ? `Promised for ${order.dueDate}.` : 'The shop will confirm the production date after full payment.'),
    data: { reference: order.reference, status: order.status, payment: order.payment },
  };
}

/* ---- always available --------------------------------------------------- */

/**
 * Fetches a person, and stops the agent talking.
 *
 * Not a fallback. Some things should always reach a human: a complaint, a hotel
 * project, anything about money that has gone wrong. Flipping the flag is what
 * makes the promise real, because the loop checks it before calling the model
 * at all.
 */
export async function handoff(context: ToolContext, reason: string): Promise<ToolResult> {
  await setHandledBy(context.conversation.id, 'human');

  /**
   * THE NAME IS LOOKED UP, NOT INVENTED.
   *
   * This passed the literal string "WhatsApp customer", and captureLead upserts
   * the customer record, so asking for a person RENAMED Tunde Bakare to
   * "WhatsApp customer" in the shop's own database. His next order then went to
   * the admin under that name. A placeholder that reaches a write is not a
   * placeholder, it is data.
   */
  let name = 'Unnamed customer';
  if (context.customerId) {
    const sql = db();
    const found = await sql`select name from customers where id = ${context.customerId}` as Row[];
    if (found.length && str(found[0].name)) name = str(found[0].name);
  }

  await captureLead({
    name,
    phone: context.conversation.phoneKey,
    channel: 'whatsapp',
    message: `Asked for a person: ${reason}`.slice(0, 400),
    capturedByAssistant: true,
  }).catch(() => {});

  return { ok: true, say: 'Let me get someone from the shop to take this. They will reply here shortly.' };
}

/* ---- the schema the model sees ------------------------------------------ */

/**
 * Descriptions are written for the model, not for us, and say what a tool is
 * FOR rather than what it does. "Use when the customer asks where their order
 * is" routes better than "returns order status".
 */
export const TOOL_SCHEMA = [
  { name: 'search_catalogue', description: 'Find pieces the shop sells. Use for any question about what is available, sizes, finishes or prices.', input: { query: 'string' } },
  { name: 'piece_detail', description: 'Everything about one piece, by its slug.', input: { slug: 'string' } },
  { name: 'shop_facts', description: 'Delivery times and cost, payment, lead times, the address, custom sizes, damage and installation. Use this INSTEAD of handoff for any of those; never answer them from memory.', input: { topic: 'string' } },
  { name: 'size_for_wall', description: 'What size suits a wall. Use whenever someone describes a wall or asks what size to get. Pass their whole description, however they phrased the measurement.', input: { description: 'string' } },
  { name: 'size_from_photo', description: 'Judge the wall in a photograph the customer has just sent, and recommend sizes. Use whenever there is a photograph. Pass anything they said about it as the note.', input: { note: 'string' } },
  { name: 'preview_on_wall', description: 'Send a picture of a piece hanging on a wall at its real size. Use when someone asks how big something is, what it looks like, or is choosing between sizes. room is one of living-room, bedroom, hallway, hotel-room, office.', input: { slug: 'string', room: 'string' } },
  { name: 'show_cart', description: 'What the customer currently has in their cart.', input: {} },
  { name: 'cart_add', description: 'Put a piece in the cart. Needs the slug.', input: { slug: 'string', qty: 'number' } },
  { name: 'cart_set', description: 'Change the quantity of a piece already in the cart. Zero removes it.', input: { slug: 'string', qty: 'number' } },
  { name: 'quote_cart', description: 'Price the cart for a delivery area and show it back for confirmation. ALWAYS use this before placing an order.', input: { area: 'string' } },
  { name: 'place_order', description: 'Place the order the customer has just confirmed. Only after quote_cart and only after they have clearly agreed. Takes no arguments: you already know who they are.', input: {} },
  { name: 'my_orders', description: 'The customer\'s recent orders. Use for "where is my order".', input: {} },
  { name: 'order_status', description: 'One order by its reference, like TFS-1042.', input: { reference: 'string' } },
  { name: 'leave_details', description: 'Save a name and number so the shop can call back.', input: { name: 'string', phone: 'string', summary: 'string' } },
  { name: 'handoff', description: 'Fetch a person. Use for complaints, refunds, hotel or bulk projects, or anything you are unsure about.', input: { reason: 'string' } },
] as const;

export type ToolName = typeof TOOL_SCHEMA[number]['name'];

/** One place that maps a name to a function, so the loop cannot invent a tool. */
export async function runTool(context: ToolContext, name: string, input: Record<string, unknown>): Promise<ToolResult> {
  switch (name) {
    case 'search_catalogue': return searchCatalogue(str(input.query));
    case 'piece_detail': return pieceDetail(str(input.slug));
    case 'shop_facts': return shopFacts(str(input.topic));
    case 'size_for_wall': return sizeForWall(str(input.description));
    case 'size_from_photo': return sizeFromPhoto(context, str(input.note));
    case 'preview_on_wall': return previewOnWall(str(input.slug), str(input.room));
    case 'show_cart': return showCart(context);
    case 'cart_add': return cartAdd(context, str(input.slug), num(input.qty) || 1);
    case 'cart_set': return cartSet(context, str(input.slug), num(input.qty));
    case 'quote_cart': return quoteCart(context, str(input.area));
    case 'place_order': return placeOrder(context);
    case 'my_orders': return myOrders(context);
    case 'order_status': return orderStatus(context, str(input.reference));
    case 'leave_details': return leaveDetails(context, {
      name: str(input.name), phone: str(input.phone), summary: str(input.summary),
    });
    case 'handoff': return handoff(context, str(input.reason));
    default: return { ok: false, say: '', data: { error: `No such tool: ${name}` } };
  }
}
