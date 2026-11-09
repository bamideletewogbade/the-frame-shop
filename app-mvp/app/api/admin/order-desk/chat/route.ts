import { AI_ENABLED, aiOff } from '@/lib/features';
import { json, fail } from '@/lib/api';
import { processOrderDeskMessage } from '@/lib/order-desk-ai';

export async function POST(request: Request) {
  if (!AI_ENABLED) return aiOff();
  try {
    const body = (await request.json().catch(() => ({}))) as {
      message?: string;
      history?: Array<{ role: 'user' | 'assistant'; content: string }>;
      currentData?: Record<string, unknown>;
    };

    const userMessage = typeof body.message === 'string' ? body.message.trim() : '';
    if (!userMessage) {
      return fail('Message cannot be empty.', 400);
    }

    const history = Array.isArray(body.history) ? body.history : [];
    const currentData = (body.currentData || {}) as Record<string, unknown>;

    const response = await processOrderDeskMessage(userMessage, history, currentData);

    return json(response);
  } catch (error) {
    console.error('[order-desk/chat POST error]', error);
    return fail(error instanceof Error ? error.message : 'Chat agent failure', 500);
  }
}
