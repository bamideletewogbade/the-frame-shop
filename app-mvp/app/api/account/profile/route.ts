import { body, fail, json, text, withCustomer } from '@/lib/api';
import { db } from '@/lib/db';
import { isCustomerNumber } from '@/lib/phone';
export const PATCH = withCustomer('profile', async (request, customer) => {
 const input = await body(request);
 const name = text(input.name, 120), phone = text(input.phone, 24), area = text(input.area, 120);
 if (!name || (phone && !isCustomerNumber(phone))) return fail('Enter your name and a valid phone number.');
 await db()`update customers set name=${name}, phone=${phone}, area=${area}, phone_key=case when phone=${phone} then phone_key else null end where id=${customer.id}`;
 return json({ok:true});
});
