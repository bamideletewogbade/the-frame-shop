import { MessageCircle } from '@/lib/icons';

const WHATSAPP = '2348168572880';

/**
 * The floating "Chat on WhatsApp" button, in place of the AI chat while AI is
 * off (lib/features.ts). It opens a conversation with a person at the shop.
 *
 * It wears the chat bubble's class (`conc-open`) so it sits in exactly the
 * same corner and keeps every rule that lifts it clear of the phone buy bars.
 */
export function WhatsAppFloat() {
  return (
    <a
      className="conc-open wa-float"
      href={`https://wa.me/${WHATSAPP}?text=${encodeURIComponent('Hello! I have a question about ')}`}
      target="_blank"
      rel="noreferrer"
      aria-label="Chat with the shop on WhatsApp"
    >
      <MessageCircle size={18} /> <span>Chat on WhatsApp</span>
    </a>
  );
}
