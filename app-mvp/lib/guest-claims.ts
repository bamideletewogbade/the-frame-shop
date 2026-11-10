import { db } from './db';
export async function guestClaim(orderId:string){const token=crypto.randomUUID()+crypto.randomUUID();await db()`insert into guest_order_claims(token,order_id) values(${token},${orderId})`;return token;}
