import {body,json,withCustomer} from '@/lib/api';
import {db} from '@/lib/db';
export const POST=withCustomer('claim',async(r,c)=>{const b=await body(r);const tokens=Array.isArray(b.tokens)?b.tokens.filter((t):t is string=>typeof t==='string'&&t.length<100).slice(0,20):[];
for(const token of tokens) await db()`with claimed as (delete from guest_order_claims where token=${token} and expires_at>now() returning order_id) update orders set customer_id=${c.id} where id in (select order_id from claimed)`;
return json({ok:true});});
