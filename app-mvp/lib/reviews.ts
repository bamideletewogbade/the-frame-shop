/**
 * Customer reviews in the database. SERVER ONLY.
 *
 * The public reads (approvedReviews and friends) never throw: if the review
 * tables have not been added to a database yet, the shop simply shows no
 * reviews rather than an error page.
 */

import { randomBytes, randomUUID } from 'node:crypto';
import { db } from '@/lib/db';
import { displayName, firstName, type Review, type ReviewStatus } from '@/data/reviews';

type Row = Record<string, unknown>;

const toReview = (row: Row): Review => ({
  id: String(row.id),
  orderId: String(row.order_id),
  name: String(row.name),
  rating: Number(row.rating),
  productRating: row.product_rating == null ? null : Number(row.product_rating),
  deliveryRating: row.delivery_rating == null ? null : Number(row.delivery_rating),
  serviceRating: row.service_rating == null ? null : Number(row.service_rating),
  body: String(row.body ?? ''),
  hasPhoto: Boolean(row.has_photo),
  status: String(row.status) as ReviewStatus,
  createdAt: new Date(String(row.created_at)).toISOString(),
  products: Array.isArray(row.products) ? (row.products as string[]).filter(Boolean) : [],
  items: Array.isArray(row.items) ? (row.items as string[]).filter(Boolean) : [],
});

async function listReviews(status: ReviewStatus | null): Promise<Review[]> {
  const sql = db();
  const rows = (await sql`
    select r.id, r.order_id, r.name, r.rating, r.product_rating, r.delivery_rating, r.service_rating,
           r.body, r.status, r.created_at, (r.photo is not null) as has_photo,
           coalesce(array_agg(distinct i.product_slug) filter (where i.product_slug is not null), '{}') as products,
           coalesce(array_agg(distinct i.name) filter (where i.name is not null), '{}') as items
      from reviews r
      left join order_items i on i.order_id = r.order_id
     where ${status}::text is null or r.status = ${status}
     group by r.id
     order by r.created_at desc
  `) as Row[];
  return rows.map(toReview);
}

/** Every approved review, newest first. Empty if anything goes wrong. */
export async function approvedReviews(): Promise<Review[]> {
  try {
    return await listReviews('approved');
  } catch (error) {
    console.error('[reviews]', error instanceof Error ? error.message : error);
    return [];
  }
}

export async function reviewsForProduct(slug: string) {
  return (await approvedReviews()).filter((review) => review.products.includes(slug));
}

/** For the back office: everything, waiting ones first. */
export async function allReviews() {
  const list = await listReviews(null);
  const order: Record<ReviewStatus, number> = { pending: 0, approved: 1, hidden: 2 };
  return list.sort((a, b) => order[a.status] - order[b.status]);
}

/** The private link for an order, made once and reused. */
export async function inviteFor(orderId: string) {
  const sql = db();
  const token = randomBytes(18).toString('base64url');
  const rows = (await sql`
    insert into review_invites (token, order_id) values (${token}, ${orderId})
    on conflict (order_id) do update set order_id = excluded.order_id
    returning token
  `) as Row[];
  return String(rows[0].token);
}

export type InviteOrder = {
  orderId: string;
  reference: string;
  firstName: string;
  suggestedName: string;
  status: string;
  items: string[];
  review: Review | null;
};

/** The order behind a review link, or null for a link that does not exist. */
export async function orderForInvite(token: string): Promise<InviteOrder | null> {
  if (!/^[\w-]{10,64}$/.test(token)) return null;
  const sql = db();
  const rows = (await sql`
    select o.id, o.reference, o.customer_name, o.area, o.status,
           coalesce(array_agg(i.name order by i.id) filter (where i.name is not null), '{}') as items
      from review_invites v
      join orders o on o.id = v.order_id
      left join order_items i on i.order_id = o.id
     where v.token = ${token}
     group by o.id
  `) as Row[];
  const row = rows[0];
  if (!row) return null;
  const existing = (await sql`
    select r.*, (r.photo is not null) as has_photo from reviews r where r.order_id = ${String(row.id)}
  `) as Row[];
  return {
    orderId: String(row.id),
    reference: String(row.reference),
    firstName: firstName(String(row.customer_name)),
    suggestedName: displayName(String(row.customer_name), String(row.area ?? '')),
    status: String(row.status),
    items: (row.items as string[]) ?? [],
    review: existing[0] ? toReview({ ...existing[0], products: [], items: [] }) : null,
  };
}

export type ReviewInput = {
  name: string;
  rating: number;
  productRating: number | null;
  deliveryRating: number | null;
  serviceRating: number | null;
  body: string;
  photo: { bytes: Uint8Array; mime: 'image/jpeg' | 'image/png' } | null;
  /** True keeps the photo already on the review when no new one is sent. */
  keepPhoto: boolean;
};

/**
 * Saves the customer's review. Writing again replaces it and sends it back
 * to Ope for approval, so an approved review cannot be changed unseen.
 */
export async function saveReview(orderId: string, input: ReviewInput) {
  const sql = db();
  const photo = input.photo ? Buffer.from(input.photo.bytes).toString('base64') : null;
  const mime = input.photo?.mime ?? null;
  await sql`
    insert into reviews (id, order_id, name, rating, product_rating, delivery_rating, service_rating, body, photo, photo_mime)
    values (${randomUUID()}, ${orderId}, ${input.name}, ${input.rating}, ${input.productRating}, ${input.deliveryRating},
            ${input.serviceRating}, ${input.body}, decode(${photo}::text, 'base64'), ${mime})
    on conflict (order_id) do update set
      name = excluded.name, rating = excluded.rating, product_rating = excluded.product_rating,
      delivery_rating = excluded.delivery_rating, service_rating = excluded.service_rating, body = excluded.body,
      photo = case when ${photo}::text is null and ${input.keepPhoto}::boolean then reviews.photo else excluded.photo end,
      photo_mime = case when ${photo}::text is null and ${input.keepPhoto}::boolean then reviews.photo_mime else excluded.photo_mime end,
      status = 'pending', approved_at = null, created_at = now()
  `;
}

export async function setReviewStatus(id: string, status: ReviewStatus) {
  const sql = db();
  const rows = (await sql`
    update reviews set status = ${status}, approved_at = case when ${status}::text = 'approved' then now() else null end
     where id = ${id} returning id
  `) as Row[];
  return rows.length > 0;
}

export async function deleteReview(id: string) {
  const sql = db();
  const rows = (await sql`delete from reviews where id = ${id} returning id`) as Row[];
  return rows.length > 0;
}

/** The photo, if it may be shown: approved for the public, any status for the back office. */
export async function reviewPhoto(id: string, anyStatus: boolean) {
  const sql = db();
  const rows = (await sql`
    select encode(photo, 'base64') as data, photo_mime from reviews
     where id = ${id} and photo is not null and (${anyStatus}::boolean or status = 'approved')
  `) as Row[];
  const row = rows[0];
  if (!row) return null;
  return { bytes: new Uint8Array(Buffer.from(String(row.data), 'base64')), mime: String(row.photo_mime) };
}
