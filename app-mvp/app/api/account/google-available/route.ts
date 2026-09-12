import { json } from '@/lib/api';
import { googleConfigured } from '@/app/api/auth/google/route';

/**
 * Whether the Google button is worth showing.
 *
 * The front end cannot read environment variables, and the alternative is
 * rendering the button always and letting a shop without credentials send its
 * customers to a Google error page. A boolean is not a secret.
 */
export function GET() {
  return json({ available: googleConfigured() });
}
