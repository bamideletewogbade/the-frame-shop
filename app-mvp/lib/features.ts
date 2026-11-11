/**
 * Switches for whole features. Plain constants, so the browser and the server
 * read the same answer and a hidden button can never call a live endpoint.
 *
 * AI IS OFF FOR NOW (decided 2026-11). The back office is being kept to what
 * the shop uses every day, and the AI pieces come back one at a time once the
 * basics are bedded in. With this false:
 *
 *   - the Daily brief, "Turn a chat into an order", "Write it for me", and the
 *     assistant and AI cost panels in Settings are not shown;
 *   - Order desk, the WhatsApp agent console and the Assistant are off the
 *     menu, and their pages send people back to Today (proxy.ts);
 *   - the AI endpoints answer 404, so nothing spends money by accident;
 *   - the website's chat bubble is a plain WhatsApp button.
 *
 * The code is all still here. Flip this to true to bring it back.
 *
 * Not affected: the wall preview at /try, which reads a customer's own wall
 * photo with the vision model. It is a customer feature the shop chose to keep.
 */
export const AI_ENABLED = false;

/** The answer every AI endpoint gives while AI is off. */
export const aiOff = () =>
  Response.json({ error: 'This feature is switched off.' }, { status: 404, headers: { 'cache-control': 'no-store' } });

/** Paused until the business confirms the customer space-preview workflow. */
export const CUSTOM_SPACE_PREVIEW_ENABLED = false;
