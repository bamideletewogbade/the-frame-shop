/**
 * One definition of "the same phone number", used everywhere.
 *
 * A Nigerian mobile reaches us as 08031234567, or 2348031234567, or
 * +234 803 123 4567, or with spaces and dashes in it. All four are one person.
 * Before this existed, the dedupe in the admin compared raw strings, so the
 * same customer typing their number a different way on a second visit became a
 * second name in the inbox, and the shop's own number slipped past a guard that
 * was only checking one of its forms.
 *
 * The key is the NATIONAL SIGNIFICANT NUMBER: the ten digits after the country
 * code and the trunk zero are stripped. 8031234567.
 */

export function phoneKey(raw: string): string {
  const digits = (raw || '').replace(/\D/g, '');
  if (!digits) return '';
  const national = digits.replace(/^234/, '').replace(/^0/, '');
  // Ten digits is the whole of the Nigerian mobile range. Anything else is a
  // landline, a typo or a price somebody typed into the wrong box, and giving
  // it a key would let two unrelated things dedupe into each other.
  return national.length === 10 ? national : '';
}

/** The shop's own line. It must never end up in its own callback list. */
export const SHOP_PHONE_KEY = '8168572880';

export function isCustomerNumber(raw: string): boolean {
  const key = phoneKey(raw);
  return Boolean(key) && key !== SHOP_PHONE_KEY;
}

/** wa.me wants the full international form with no plus and no spaces. */
export function waNumber(raw: string): string {
  const key = phoneKey(raw);
  return key ? `234${key}` : '';
}
