import { body, caught, fail, json, text } from '@/lib/api';
import { handleMessage } from '@/lib/agent';
import { listConversations, recentTurns, setHandledBy } from '@/lib/conversations';
import { signedIn } from '@/lib/session';

/**
 * The agent, without Meta.
 *
 * WHY THIS EXISTS. Nothing about the WhatsApp agent can be tested until a
 * Business account is verified and a phone number is committed, and that is a
 * decision Ope has not been asked to make. This feeds a message through the
 * IDENTICAL pipeline: same conversation state, same tools, same idempotency,
 * same model. The only thing it does not do is hand the reply to Meta.
 *
 * So the agent can be judged, corrected and shown to a client today, and
 * connecting WhatsApp later is a config change rather than the first time
 * anyone finds out whether it works.
 *
 * BEHIND THE ADMIN PASSCODE. It runs the agent and therefore spends money, and
 * it can act as any phone number, which is exactly the thing that must not be
 * available to the public. proxy.ts already gates /api/admin.
 */

export async function POST(request: Request) {
  try {
    if (!await signedIn(request)) return fail('Sign in to the admin first.', 401);

    const input = await body(request);
    const phone = text(input.phone, 24);
    const message = text(input.text, 1000);

    if (!phone) return fail('Which number is this pretending to be?');
    if (!message) return fail('Say something.');

    const reply = await handleMessage({
      phone,
      text: message,
      channel: 'console',
      // No external id: the console is for trying the same thing repeatedly,
      // and deduping identical test messages would make it useless.
    });

    if (!reply) {
      return json({ reply: null, note: 'Nothing sent. A person has taken this conversation over.' });
    }

    return json({
      reply: reply.text,
      conversationId: reply.conversationId,
      // Shown in the console so it is obvious WHY the agent answered as it did.
      // A wrong answer with the right tool call is a prompt problem; a wrong
      // answer with no tool call is a routing problem.
      usedTools: reply.usedTools,
      turns: await recentTurns(reply.conversationId, 20),
    });
  } catch (error) {
    return caught('agent-console', error);
  }
}

/** The staff inbox: who is talking, and to whom. */
export async function GET(request: Request) {
  try {
    if (!await signedIn(request)) return fail('Sign in to the admin first.', 401);

    const url = new URL(request.url);
    const id = url.searchParams.get('id');
    if (id) return json({ turns: await recentTurns(id, 50) });

    return json({ conversations: await listConversations() });
  } catch (error) {
    return caught('agent-console', error);
  }
}

/** Take a conversation over, or hand it back to the agent. */
export async function PATCH(request: Request) {
  try {
    if (!await signedIn(request)) return fail('Sign in to the admin first.', 401);

    const input = await body(request);
    const id = text(input.id, 64);
    const who = text(input.handledBy, 10);

    if (!id) return fail('Which conversation?');
    if (who !== 'agent' && who !== 'human') return fail('handledBy must be agent or human.');

    await setHandledBy(id, who);
    return json({ ok: true, handledBy: who });
  } catch (error) {
    return caught('agent-console', error);
  }
}
