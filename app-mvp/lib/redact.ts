/**
 * Card numbers arrive whether or not the assistant invites them.
 *
 * The agent is told to refuse card details and it does, correctly. But by the
 * time it refuses, the digits have already been sent to a third party model,
 * and worse, they sit in the browser's `history` array and get replayed on
 * every following turn of the same conversation. A refusal in the reply does
 * nothing about either.
 *
 * So it happens here, before anything leaves this process.
 *
 * Luhn is the test rather than length alone, because a Lagos customer will
 * paste "08031234567" and "call 08099887766 for delivery" and an order
 * reference in the same breath, and none of those should come out the far end
 * as [card number removed]. A real card passes Luhn; a phone number that
 * happens to be long does not.
 */

/** Runs of 13 to 19 digits with at most one space or hyphen between each. */
const CANDIDATE = /\d(?:[ -]?\d){12,18}/g;

function luhn(digits: string) {
  let sum = 0;
  let double = false;
  for (let index = digits.length - 1; index >= 0; index -= 1) {
    let value = digits.charCodeAt(index) - 48;
    if (double) {
      value *= 2;
      if (value > 9) value -= 9;
    }
    sum += value;
    double = !double;
  }
  return sum % 10 === 0;
}

/** Replaces anything that looks like a real card number. Everything else is left alone. */
export function redactCards(text: string) {
  return text.replace(CANDIDATE, (match) => {
    const digits = match.replace(/[^\d]/g, '');
    if (digits.length < 13 || digits.length > 19) return match;
    return luhn(digits) ? '[card number removed]' : match;
  });
}

/**
 * A CVV on its own line is three digits and unrecoverable by pattern alone, so
 * this only catches it when the customer labels it, which is what they do when
 * they are trying to be helpful. Expiry dates go the same way: on their own
 * they are indistinguishable from a size, so only the labelled form is taken.
 */
const LABELLED = /\b(cvv|cvc|security code|exp(?:iry|iration)?(?:\s*date)?)\b\s*[:=-]?\s*[\d/\s-]{2,9}/gi;

export function redactPayment(text: string) {
  return redactCards(text).replace(LABELLED, (_match, label: string) => `${label} [removed]`);
}
