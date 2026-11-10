import { body, fail, json, text, withCustomer } from '@/lib/api';
import { db } from '@/lib/db';
import { isCustomerNumber } from '@/lib/phone';
export const GET = withCustomer('addresses', async (_, c) => json({addresses:await db()`select id,label,recipient,phone,area,address from customer_addresses where customer_id=${c.id} order by created_at,id`}));
export const POST = withCustomer('addresses/save', async (r,c) => {
 const b=await body(r); const id=text(b.id,50), label=text(b.label,60), recipient=text(b.recipient,120), phone=text(b.phone,24), area=text(b.area,120), address=text(b.address,500);
 if (!label || !recipient || !isCustomerNumber(phone) || !area || !address) return fail('Complete every address field, including a valid phone number.');
 if(id) {
 const rows=await db()`update customer_addresses set label=${label},recipient=${recipient},phone=${phone},area=${area},address=${address} where id=${id} and customer_id=${c.id} returning id` as Array<{id:string}>;
 if(!rows.length) return fail('Address not found.',404);
 } else await db()`insert into customer_addresses(id,customer_id,label,recipient,phone,area,address) values(${crypto.randomUUID()},${c.id},${label},${recipient},${phone},${area},${address})`;
 return json({ok:true});
});
export const DELETE = withCustomer('addresses/delete', async(r,c)=>{
 await db()`delete from customer_addresses where id=${new URL(r.url).searchParams.get('id') || ''} and customer_id=${c.id}`;
 return json({ok:true});
});
