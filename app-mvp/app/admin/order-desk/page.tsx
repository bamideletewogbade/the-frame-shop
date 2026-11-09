'use client';

import { useEffect, useRef, useState } from 'react';
import { AdminShell } from '@/components/admin-shell';
import {
  Sparkles, MessageSquare, Phone, MapPin, Check, Package,
  Hammer, Clock, FileText, ArrowRight, X, Volume2, RefreshCw,
  ExternalLink, Truck, ShieldCheck
} from '@/lib/icons';
import { money } from '@/data/catalogue';
import { createOrder } from '@/lib/admin-client';
import type { ExtractedOrderData, JevVerdict } from '@/lib/order-desk-ai';
import './order-desk.css';

type Source = 'whatsapp' | 'instagram' | 'website';
type BrandTag = '@theframe_shop' | '@decors_store' | '@tfs_gallery';
type OrderStatus = 'needs_price' | 'quoted' | 'payment_pending' | 'in_production' | 'delivered';

interface DeskOrder {
  id: string;
  ts: string;
  source: Source;
  brand: BrandTag;
  customerName: string;
  phone: string;
  area: string;
  zone: 'Island' | 'Mainland' | 'Interstate';
  itemsSummary: string;
  layoutId: string;
  count: string;
  finish: string;
  install: boolean;
  photosCount: number;
  samplePhotoUrl?: string;
  priceMinor: number;
  deliveryMinor: number;
  totalMinor: number;
  status: OrderStatus;
  clockStart?: number | null;
  paystackRef?: string;
  paymentRef?: string;
  persistedOrderId?: string | null;
  jevVerdict?: JevVerdict;
  voiceNote?: {
    duration: string;
    transcript: string;
  };
}

interface ChatMessage {
  id: string;
  sender: 'bot' | 'user';
  text: string;
  ts: string;
  isStaff?: boolean;
  isCarousel?: boolean;
  photoUrl?: string;
  quoteData?: {
    orderId: string;
    production: number;
    delivery: number;
    total: number;
    area: string;
    paystackUrl: string;
  };
  voiceNote?: {
    duration: string;
    transcript: string;
  };
}

interface QuickChoice {
  label: string;
  accent?: boolean;
  action: () => void;
}

// Curated authentic frame collections from Ope's catalogue & installations
const STYLES = [
  {
    id: 'g3',
    cat: 'gallery' as const,
    title: '3-Piece Sofa Gallery',
    tag: 'Living Rooms · Best Seller',
    sizes: 'Three 16" × 24" frames',
    finish: 'Solid Black Oak or Teak',
    desc: 'Symmetrical horizontal trio, ideal over living room 3-seater sofas or headboards.',
    brochurePrice: 8500000, // ₦85,000
    image: '/artwork/triptych.jpg',
  },
  {
    id: 's1',
    cat: 'single' as const,
    title: 'Executive 20×30 Portrait',
    tag: 'Statement Piece',
    sizes: 'Single 20" × 30" frame',
    finish: 'Antique Gold Leaf or Black Oak',
    desc: 'Grand standalone frame with 2-inch off-white archival mat board.',
    brochurePrice: 4500000, // ₦45,000
    image: '/artwork/portrait.jpg',
  },
  {
    id: 'g6',
    cat: 'gallery' as const,
    title: '6-Piece Family Grid',
    tag: 'Corridors & Dining',
    sizes: 'Six 12" × 12" frames',
    finish: 'Solid Black or Warm Oak',
    desc: 'Balanced 3×2 grid layout. Perfect for family milestones, portraits and memories.',
    brochurePrice: 6500000, // ₦65,000
    image: '/artwork/projects/living-room.jpg',
  },
  {
    id: 'fl1',
    cat: 'float' as const,
    title: 'Modern Canvas Float',
    tag: 'Museum Shadowbox',
    sizes: '24" × 36" stretched canvas',
    finish: 'Natural Teak or Blonde Oak',
    desc: 'Stretched art canvas suspended with a 10mm gap inside a shadowbox moulding.',
    brochurePrice: 12000000, // ₦120,000
    image: '/artwork/hero-canvas.jpg',
  },
  {
    id: 'd2',
    cat: 'gallery' as const,
    title: 'Diptych Pair (2-Piece)',
    tag: 'Bedrooms & Dining',
    sizes: 'Two 18" × 24" frames',
    finish: 'Natural Teak Wood',
    desc: 'Paired vertical frames for bedside walls, dining rooms or entry foyers.',
    brochurePrice: 5500000, // ₦55,000
    image: '/artwork/tree-diptych.jpg',
  },
  {
    id: 'ashford',
    cat: 'single' as const,
    title: 'Ashford Statement Art',
    tag: 'Grand Scale',
    sizes: '36" × 70" life-size frame',
    finish: 'Deep Black Oak Moulding',
    desc: 'Monumental statement piece that anchors large luxury living rooms and hotels.',
    brochurePrice: 15000000, // ₦150,000
    image: '/artwork/ashford.jpg',
  },
];

// Initial seeded Lagos test orders with JEV Decision Gate verdicts
const SEED_ORDERS: DeskOrder[] = [
  {
    id: 'TFS-8291',
    ts: '10:45 AM',
    source: 'whatsapp',
    brand: '@theframe_shop',
    customerName: 'Amina Al-Hassan',
    phone: '08123456789',
    area: 'Lekki Phase 1',
    zone: 'Island',
    itemsSummary: '3-Piece Sofa Gallery (Three 16×24 frames)',
    layoutId: 'g3',
    count: '3 frames',
    finish: 'Solid Black Oak',
    install: true,
    photosCount: 3,
    samplePhotoUrl: '/artwork/triptych.jpg',
    priceMinor: 8500000,
    deliveryMinor: 450000,
    totalMinor: 8950000,
    status: 'in_production',
    clockStart: Date.now() - 14 * 3600 * 1000, // 14 hours ago
    paystackRef: 'PSTK-8291',
    jevVerdict: {
      model: 'typesafe/jev-1.13',
      confidence: 98.4,
      feasibilityScore: 99.0,
      deliveryRisk: 1.0,
      paymentAuthenticity: 98.8,
      recommendation: 'PAYMENT_VERIFIED',
      reasons: [
        'Paystack switch audit: 98.8% authenticity confidence',
        'Lagos Logistics Corridor: Lekki Phase 1 verified within 72h rider range',
        'Specification Feasibility: 3-Piece 16x24 conforms to workshop cut limits',
      ],
    },
  },
  {
    id: 'TFS-8292',
    ts: '11:15 AM',
    source: 'instagram',
    brand: '@tfs_gallery',
    customerName: 'Chinedu Eze',
    phone: '08098765432',
    area: 'Ikeja GRA',
    zone: 'Mainland',
    itemsSummary: 'Executive 20×30 Portrait (Single frame)',
    layoutId: 's1',
    count: '1 frame',
    finish: 'Antique Gold Leaf',
    install: false,
    photosCount: 1,
    samplePhotoUrl: '/artwork/portrait.jpg',
    priceMinor: 4500000,
    deliveryMinor: 350000,
    totalMinor: 4850000,
    status: 'payment_pending',
    paystackRef: 'PSTK-8292',
    jevVerdict: {
      model: 'typesafe/jev-1.13',
      confidence: 97.2,
      feasibilityScore: 98.0,
      deliveryRisk: 2.5,
      paymentAuthenticity: 97.0,
      recommendation: 'PAYMENT_VERIFIED',
      reasons: [
        'Customer reported Paystack ref PSTK-8292',
        'Destination Corridor: Ikeja GRA (Mainland) within standard dispatch',
        'Ready for staff gateway reconciliation',
      ],
    },
  },
];

function CarouselMessageItem({ onSelectStyle }: { onSelectStyle: (styleId: string) => void }) {
  const [activeCat, setActiveCat] = useState<'all' | 'gallery' | 'single' | 'float'>('all');

  const categories = [
    { id: 'all', label: 'All (6)' },
    { id: 'gallery', label: 'Gallery Sets (3)' },
    { id: 'single', label: 'Single Statements (2)' },
    { id: 'float', label: 'Float Canvas (1)' },
  ];

  const filteredStyles = activeCat === 'all' ? STYLES : STYLES.filter((s) => s.cat === activeCat);

  return (
    <div className="od-carousel-wrap">
      <div className="od-carousel-head">
        <span className="od-carousel-title">Popular Wall Styles · Lagos</span>
        <div className="od-carousel-filters">
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`od-pill ${activeCat === c.id ? 'active' : ''}`}
              onClick={() => setActiveCat(c.id as 'all' | 'gallery' | 'single' | 'float')}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      <div className="od-carousel-track">
        {filteredStyles.map((s) => (
          <div key={s.id} className="od-card-item">
            <div className="od-card-art">
              <img src={s.image} alt={s.title} loading="lazy" />
            </div>
            <span className="od-card-tag">{s.tag}</span>
            <div className="od-card-name">{s.title}</div>
            <div className="od-card-desc">{s.sizes} · {s.desc}</div>
            <div style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--brass)' }}>
              {money(s.brochurePrice)}
            </div>
            <button
              type="button"
              className="od-card-btn"
              onClick={() => onSelectStyle(s.id)}
            >
              Select layout &rarr;
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function OrderDeskPage() {
  const [orders, setOrders] = useState<DeskOrder[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem('tfs_order_desk_orders');
        if (stored) return JSON.parse(stored);
      } catch {
        // fallback
      }
    }
    return SEED_ORDERS;
  });

  const [activeTab, setActiveTab] = useState<'chat' | 'desk'>('chat');
  const [selectedBrand, setSelectedBrand] = useState<BrandTag>('@theframe_shop');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [quickChoices, setQuickChoices] = useState<QuickChoice[]>([]);
  const [typedInput, setTypedInput] = useState('');
  const [isAiThinking, setIsAiThinking] = useState(false);
  const [isStaffResponding, setIsStaffResponding] = useState(false);
  const [pulseDesk, setPulseDesk] = useState(false);
  const [pulseChat, setPulseChat] = useState(false);
  const [ticketModalOrder, setTicketModalOrder] = useState<DeskOrder | null>(null);
  const [persistingId, setPersistingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedJevId, setExpandedJevId] = useState<string | null>(null);

  // Active working draft in chat
  const [draft, setDraft] = useState({
    customerName: 'Amina Al-Hassan',
    phone: '08123456789',
    layoutId: 'g3',
    layoutTitle: '3-Piece Sofa Gallery',
    count: 'Three 16" × 24" frames',
    finish: 'Solid Black Oak',
    area: 'Lekki Phase 1',
    zone: 'Island' as 'Island' | 'Mainland' | 'Interstate',
    install: true,
    photosCount: 1,
    samplePhotoUrl: '/artwork/triptych.jpg',
  });

  const chatScrollRef = useRef<HTMLDivElement>(null);

  // Persist demo state
  useEffect(() => {
    try {
      localStorage.setItem('tfs_order_desk_orders', JSON.stringify(orders));
    } catch {
      // ignore
    }
  }, [orders]);

  // Auto scroll chat
  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [messages, isAiThinking, isStaffResponding, quickChoices]);

  // Initial greeting
  useEffect(() => {
    startWelcomeFlow();
  }, []);

  function addBotMessage(
    text: string,
    isStaff = false,
    quoteData?: ChatMessage['quoteData'],
    photoUrl?: string,
    isCarousel = false
  ) {
    const msg: ChatMessage = {
      id: 'm-' + Math.random().toString(36).substring(2, 9),
      sender: 'bot',
      text,
      ts: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      isStaff,
      quoteData,
      photoUrl,
      isCarousel,
    };
    setMessages((prev) => [...prev, msg]);
  }

  function addUserMessage(text: string, photoUrl?: string, voiceNote?: ChatMessage['voiceNote']) {
    const msg: ChatMessage = {
      id: 'm-' + Math.random().toString(36).substring(2, 9),
      sender: 'user',
      text,
      ts: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      photoUrl,
      voiceNote,
    };
    setMessages((prev) => [...prev, msg]);
  }

  function botSay(
    text: string,
    options?: {
      isStaff?: boolean;
      photoUrl?: string;
      quoteData?: ChatMessage['quoteData'];
      isCarousel?: boolean;
    },
    cb?: () => void
  ) {
    setIsAiThinking(true);
    setTimeout(() => {
      setIsAiThinking(false);
      addBotMessage(
        text,
        options?.isStaff,
        options?.quoteData,
        options?.photoUrl,
        options?.isCarousel
      );
      if (cb) cb();
    }, 450);
  }

  function staffSay(text: string, quoteData?: ChatMessage['quoteData'], cb?: () => void) {
    setIsStaffResponding(true);
    setTimeout(() => {
      setIsStaffResponding(false);
      addBotMessage(text, true, quoteData);
      setPulseChat(true);
      setTimeout(() => setPulseChat(false), 1200);
      if (cb) cb();
    }, 500);
  }

  function startWelcomeFlow() {
    setMessages([]);
    setQuickChoices([]);

    botSay(
      'Welcome to The Frame Shop! 🖼️ We craft custom frames, gallery walls, and statement art across Lagos.',
      undefined,
      () => {
        botSay(
          'What are you looking to frame? You can pick an option below, describe your wall, or browse our popular layouts:',
          undefined,
          () => {
            setQuickChoices([
              {
                label: 'Browse frame styles & suggestions 🖼️',
                accent: true,
                action: () => showBrowseCarousel(),
              },
              {
                label: '🛋️ 3-Piece Sofa Gallery (₦85k)',
                action: () => pickStyleCard('g3'),
              },
              {
                label: '👑 Executive 20×30 Portrait (₦45k)',
                action: () => pickStyleCard('s1'),
              },
              {
                label: '🎙️ Simulate Voice Note (Lekki)',
                action: () => simulateVoiceNoteIntake(),
              },
            ]);
          }
        );
      }
    );
  }

  function showBrowseCarousel() {
    addUserMessage('Browse frame styles & suggestions 🖼️');
    setQuickChoices([]);

    botSay(
      'Here are our top frame configurations across Lagos homes. Filter by type or tap any style to start your quote:',
      undefined,
      () => {
        addBotMessage('', false, undefined, undefined, true);
        setQuickChoices([
          { label: '🛋️ 3-Piece Sofa Gallery (₦85k)', action: () => pickStyleCard('g3'), accent: true },
          { label: '👑 Executive 20×30 Portrait (₦45k)', action: () => pickStyleCard('s1') },
          { label: '🖼️ 6-Piece Family Grid (₦65k)', action: () => pickStyleCard('g6') },
          { label: '🎨 Modern Canvas Float (₦120k)', action: () => pickStyleCard('fl1') },
        ]);
      }
    );
  }

  function pickStyleCard(styleId: string) {
    const s = STYLES.find((x) => x.id === styleId) || STYLES[0];
    addUserMessage(`I'd like to go with the ${s.title} (${s.sizes})`);
    setQuickChoices([]);

    setDraft((prev) => ({
      ...prev,
      layoutId: s.id,
      layoutTitle: s.title,
      count: s.sizes,
      samplePhotoUrl: s.image,
    }));

    updateOrCreateDeskOrder({
      layoutId: s.id,
      itemsSummary: `${s.title} (${s.sizes})`,
      samplePhotoUrl: s.image,
    });

    botSay(
      `Excellent choice! The ${s.title} is handcrafted from solid Nigerian hardwood with museum-grade acrylic glass.\n\nWhich moulding finish do you prefer for your space?`,
      undefined,
      () => {
        setQuickChoices([
          { label: 'Solid Black Oak', action: () => handleSelectFinish('Solid Black Oak'), accent: true },
          { label: 'Natural Teak Wood', action: () => handleSelectFinish('Natural Teak Wood') },
          { label: 'Antique Gold Leaf', action: () => handleSelectFinish('Antique Gold Leaf') },
          { label: 'Whichever you advise', action: () => handleSelectFinish('Advise me on finish') },
        ]);
      }
    );
  }

  function handleSelectFinish(finish: string) {
    addUserMessage(finish);
    setQuickChoices([]);

    setDraft((prev) => ({ ...prev, finish }));
    updateOrCreateDeskOrder({ finish });

    botSay(
      `Noted — ${finish} gives clean architectural elegance. We offer professional laser-level hanging service across Lagos so the frames hang aligned on your wall. Would you like our mounting team assigned?`,
      undefined,
      () => {
        setQuickChoices([
          { label: 'Yes, include laser-level hanging', action: () => handleSelectInstall(true), accent: true },
          { label: 'No, delivery only', action: () => handleSelectInstall(false) },
        ]);
      }
    );
  }

  function handleSelectInstall(install: boolean) {
    addUserMessage(install ? 'Yes, include laser-level hanging' : 'No, delivery only');
    setQuickChoices([]);

    setDraft((prev) => ({ ...prev, install }));
    updateOrCreateDeskOrder({ install });

    botSay(
      'Perfect. Send the photo(s) to be framed right here in the chat (or attach an example):',
      undefined,
      () => {
        setQuickChoices([
          { label: 'Attach sample artwork 📷', action: handleAttachPhoto, accent: true },
          { label: "I'll send photos via WhatsApp later", action: handleSkipPhoto },
        ]);
      }
    );
  }

  function handleAttachPhoto() {
    const photo = draft.samplePhotoUrl || '/artwork/triptych.jpg';
    addUserMessage('photo_01.jpg (artwork preview uploaded)', photo);
    setQuickChoices([]);

    botSay(
      'Received! That high-res artwork will print crisp. Which area in Lagos should delivery go to? (e.g. Lekki Phase 1, Victoria Island, Ikoyi, Ikeja GRA, Surulere):',
      undefined,
      () => {
        setQuickChoices([
          { label: 'Lekki Phase 1 (Island)', action: () => handleSelectArea('Lekki Phase 1', 'Island'), accent: true },
          { label: 'Victoria Island (Island)', action: () => handleSelectArea('Victoria Island', 'Island') },
          { label: 'Ikoyi (Island)', action: () => handleSelectArea('Ikoyi', 'Island') },
          { label: 'Ikeja GRA (Mainland)', action: () => handleSelectArea('Ikeja GRA', 'Mainland') },
        ]);
      }
    );
  }

  function handleSkipPhoto() {
    addUserMessage("I'll send photos via WhatsApp later");
    setQuickChoices([]);

    botSay(
      'No problem! Which area in Lagos should delivery go to? (e.g. Lekki Phase 1, Victoria Island, Ikoyi, Ikeja GRA, Surulere):',
      undefined,
      () => {
        setQuickChoices([
          { label: 'Lekki Phase 1 (Island)', action: () => handleSelectArea('Lekki Phase 1', 'Island'), accent: true },
          { label: 'Victoria Island (Island)', action: () => handleSelectArea('Victoria Island', 'Island') },
          { label: 'Ikoyi (Island)', action: () => handleSelectArea('Ikoyi', 'Island') },
          { label: 'Ikeja GRA (Mainland)', action: () => handleSelectArea('Ikeja GRA', 'Mainland') },
        ]);
      }
    );
  }

  function handleSelectArea(area: string, zone: 'Island' | 'Mainland') {
    addUserMessage(`${area} (${zone})`);
    setQuickChoices([]);

    const customerName = 'Amina Al-Hassan';
    const phone = '08123456789';

    setDraft((prev) => ({ ...prev, area, zone, customerName, phone }));
    updateOrCreateDeskOrder({ area, zone, customerName, phone });

    const summary =
      `**Order Card Prepared:**\n` +
      `• **Customer:** ${customerName} (${phone})\n` +
      `• **Selection:** ${draft.layoutTitle} (${draft.count})\n` +
      `• **Finish:** ${draft.finish}\n` +
      `• **Mounting:** ${draft.install ? 'Laser-level installation kit included' : 'Delivery only'}\n` +
      `• **Delivery Area:** ${area} (${zone})\n\n` +
      `*Handed over to Ope at The Frame Shop Order Desk. Staff is pulling the price from the brochure and will message your quote right here.*`;

    botSay(summary, undefined, () => {
      setQuickChoices([
        { label: '≡ See the order card on the desk →', action: gotoDesk, accent: true },
        { label: '🎙️ Simulate Voice Note (Lekki order)', action: simulateVoiceNoteIntake },
        { label: '💬 Ask about production timeline', action: () => handleSendMessage('How quickly can this be delivered?') },
      ]);
    });
  }

  function gotoDesk() {
    setActiveTab('desk');
    setTimeout(() => {
      const el = document.getElementById('deskPanel');
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 100);
  }

  // Handle Natural Language Inbound via OpenRouter & JEV Decision Gate
  async function handleSendMessage(textToSend?: string) {
    const text = (textToSend || typedInput).trim();
    if (!text || isAiThinking || isStaffResponding) return;

    setTypedInput('');
    addUserMessage(text);
    setIsAiThinking(true);

    try {
      // Build conversation history
      const history = messages.slice(-4).map((m) => ({
        role: (m.sender === 'user' ? 'user' : 'assistant') as 'user' | 'assistant',
        content: m.text,
      }));

      const res = await fetch('/api/admin/order-desk/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          message: text,
          history,
          currentData: draft,
        }),
      });

      if (!res.ok) throw new Error('AI service error');

      const data = (await res.json()) as {
        reply: string;
        intent: string;
        extractedData: ExtractedOrderData;
        suggestedStyles: string[];
        jevVerdict: JevVerdict;
      };

      // Add conversational bot reply
      addBotMessage(data.reply);

      // Check if extracted parameters warrant updating or creating an order card
      if (data.extractedData.layoutId || data.extractedData.area || data.extractedData.customerName) {
        updateOrCreateDeskOrder(data.extractedData, data.jevVerdict);
      }

      // Check for payment claim
      if (data.intent === 'payment_claim' || data.extractedData.paymentRef) {
        handlePaymentReported(data.extractedData.paymentRef || 'PSTK-TRANSFER', data.jevVerdict);
      }

      // Provide responsive choice buttons
      if (data.intent === 'browse_catalog' || data.suggestedStyles?.length > 0) {
        setQuickChoices([
          { label: 'Browse frame styles & suggestions 🖼️', action: showBrowseCarousel, accent: true },
          { label: '🛋️ 3-Piece Sofa Gallery (₦85k)', action: () => pickStyleCard('g3') },
          { label: '👑 Executive 20×30 Portrait (₦45k)', action: () => pickStyleCard('s1') },
        ]);
      }
    } catch {
      // Deterministic graceful fallback
      addBotMessage(
        'Thank you for your message! Ope and our framing team in Lagos have received your brief on the Order Desk.'
      );
    } finally {
      setIsAiThinking(false);
    }
  }

  function updateOrCreateDeskOrder(data: Partial<DeskOrder> | ExtractedOrderData, jevVerdict?: JevVerdict) {
    const matchedStyle = STYLES.find((s) => s.id === (data.layoutId || draft.layoutId)) || STYLES[0];
    const area = data.area || draft.area || 'Lekki Phase 1';
    const zone = data.zone || (area.toLowerCase().includes('ikeja') || area.toLowerCase().includes('yaba') ? 'Mainland' : 'Island');
    const deliveryFee = zone === 'Mainland' ? 350000 : 450000;

    const existingNeedsPrice = orders.find((o) => o.status === 'needs_price');

    if (existingNeedsPrice) {
      // Update existing draft card
      const updated = orders.map((o) => {
        if (o.id === existingNeedsPrice.id) {
          return {
            ...o,
            customerName: data.customerName || o.customerName,
            phone: data.phone || o.phone,
            area,
            zone,
            itemsSummary: `${matchedStyle.title} (${matchedStyle.sizes})`,
            layoutId: matchedStyle.id,
            finish: data.finish || o.finish,
            deliveryMinor: deliveryFee,
            samplePhotoUrl: matchedStyle.image,
            jevVerdict: jevVerdict || o.jevVerdict,
          };
        }
        return o;
      });
      setOrders(updated);
    } else {
      // Create new ticket
      const newId = 'TFS-' + Math.floor(1000 + Math.random() * 9000);
      const newOrder: DeskOrder = {
        id: newId,
        ts: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        source: 'whatsapp',
        brand: selectedBrand,
        customerName: data.customerName || 'Amina Al-Hassan',
        phone: data.phone || '08123456789',
        area,
        zone,
        itemsSummary: `${matchedStyle.title} (${matchedStyle.sizes})`,
        layoutId: matchedStyle.id,
        count: matchedStyle.sizes,
        finish: data.finish || 'Solid Black Oak',
        install: data.install ?? true,
        photosCount: 1,
        samplePhotoUrl: matchedStyle.image,
        priceMinor: 0,
        deliveryMinor: deliveryFee,
        totalMinor: 0,
        status: 'needs_price',
        jevVerdict,
      };
      setOrders((prev) => [newOrder, ...prev]);
    }

    setPulseDesk(true);
    setTimeout(() => setPulseDesk(false), 1200);
  }

  function handlePaymentReported(ref: string, jevVerdict?: JevVerdict) {
    const activeOrder = orders.find((o) => o.status === 'quoted') || orders[0];
    if (!activeOrder) return;

    setOrders((prev) =>
      prev.map((o) =>
        o.id === activeOrder.id
          ? {
              ...o,
              status: 'payment_pending' as OrderStatus,
              paystackRef: ref,
              jevVerdict: jevVerdict || o.jevVerdict,
            }
          : o
      )
    );
    setPulseDesk(true);
    setTimeout(() => setPulseDesk(false), 1200);
  }

  // Voice Note Simulation
  function simulateVoiceNoteIntake() {
    addUserMessage('Voice note (0:18)', undefined, {
      duration: '0:18',
      transcript: 'Good day! I want three 16x24 black oak frames for my living room wall in Lekki Phase 1, with professional installation please.',
    });
    setQuickChoices([]);

    botSay(
      '🎙️ **Voice Note Transcribed & Extracted:**\n• **Item:** 3-Piece Sofa Gallery (Three 16×24)\n• **Finish:** Solid Black Oak\n• **Delivery Location:** Lekki Phase 1 (Lagos Island)\n• **Installation:** Yes, laser-level wall hanging\n\nHere is your custom framed preview:',
      undefined,
      () => {
        botSay('Visual simulation:', { photoUrl: '/artwork/triptych.jpg' }, () => {
          updateOrCreateDeskOrder(
            {
              customerName: 'Chief Babatunde',
              phone: '08035557890',
              area: 'Lekki Phase 1',
              zone: 'Island',
              layoutId: 'g3',
              finish: 'Solid Black Oak',
              install: true,
              voiceNote: {
                duration: '0:18',
                transcript: 'Three 16x24 black oak frames for living room wall in Lekki Phase 1 with installation.',
              },
            },
            {
              model: 'typesafe/jev-1.13',
              confidence: 98.6,
              feasibilityScore: 99.0,
              deliveryRisk: 1.0,
              paymentAuthenticity: 0,
              recommendation: 'READY_TO_QUOTE',
              reasons: [
                'Voice Note Transcription verified against natural speech parameters',
                'Corridor Check: Lekki Phase 1 within 72h rider range',
                'Layout Match: 3-Piece Sofa Gallery ready for brochure quoting',
              ],
            }
          );
          setQuickChoices([
            { label: '≡ See order card on the desk →', action: gotoDesk, accent: true },
            { label: '💬 Ask about mounting hardware', action: () => handleSendMessage('What wall mounting hardware do you use?') },
          ]);
        });
      }
    );
  }

  // Staff Dispatches Quote to WhatsApp
  function sendStaffQuote(orderId: string, priceKobo: number) {
    const o = orders.find((x) => x.id === orderId);
    if (!o || !priceKobo) return;

    const totalKobo = priceKobo + o.deliveryMinor;
    const updated = orders.map((ord) => {
      if (ord.id === orderId) {
        return {
          ...ord,
          priceMinor: priceKobo,
          totalMinor: totalKobo,
          status: 'quoted' as OrderStatus,
          paystackRef: 'PSTK-' + ord.id.replace('TFS-', ''),
        };
      }
      return ord;
    });

    setOrders(updated);

    const quoteMsg =
      `Hello ${o.customerName}! Ope here from The Frame Shop. I have reviewed your order (${o.id}):\n\n` +
      `• **Selection:** ${o.itemsSummary} in ${o.finish}\n` +
      `• **Delivery & Mounting:** ${o.area} (${o.install ? 'Includes laser-level install' : 'Delivery only'})\n\n` +
      `• **Framing Production:** ${money(priceKobo)}\n` +
      `• **Lagos Delivery Fee:** ${money(o.deliveryMinor)}\n` +
      `• **Total Amount Payable:** ${money(totalKobo)} (100% full payment upfront)\n\n` +
      `Our 72-hour Lagos production clock starts as soon as payment is confirmed. Tap below to pay via Paystack or Bank Transfer:`;

    staffSay(
      quoteMsg,
      {
        orderId: o.id,
        production: priceKobo,
        delivery: o.deliveryMinor,
        total: totalKobo,
        area: o.area,
        paystackUrl: `https://paystack.com/pay/tfs-${o.id.toLowerCase()}`,
      },
      () => {
        setQuickChoices([
          {
            label: `✅ Approve & Pay ${money(totalKobo)} via Paystack`,
            action: () => customerPaysViaButton(o.id, totalKobo),
            accent: true,
          },
          {
            label: '💬 Change size or ask a question',
            action: () => handleSendMessage('Can we adjust this to 18x24 instead?'),
          },
        ]);
      }
    );
  }

  function customerPaysViaButton(orderId: string, totalKobo: number) {
    const o = orders.find((x) => x.id === orderId);
    if (!o) return;

    addUserMessage(
      `Approved! I have completed full payment of ${money(totalKobo)} via Paystack.\nReference: PSTK-${o.id.replace('TFS-', '')}`
    );
    setQuickChoices([]);

    botSay(
      `Thank you ${o.customerName}! Payment alert received. Ope is verifying the credit on the desk to initiate your 72-hour workshop clock...`,
      undefined,
      () => {
        handlePaymentReported(`PSTK-${o.id.replace('TFS-', '')}`);
      }
    );
  }

  function verifyPayment(orderId: string) {
    const o = orders.find((x) => x.id === orderId);
    if (!o) return;

    const clockStartTime = Date.now();
    setOrders((prev) =>
      prev.map((ord) =>
        ord.id === orderId
          ? {
              ...ord,
              status: 'in_production' as OrderStatus,
              clockStart: clockStartTime,
            }
          : ord
      )
    );

    const confMsg =
      `🎉 **Payment confirmed, thank you ${o.customerName}!**\n\n` +
      `Your custom frames (${o.id}) have officially entered production in our workshop. The 72-hour delivery clock is running!\n\n` +
      `• **Workshop Status:** Cutting & assembly in progress\n` +
      `• **Scheduled Completion:** ${new Date(clockStartTime + 72 * 3600 * 1000).toLocaleString('en-NG', { weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}\n` +
      `• **Destination:** ${o.area} (${o.install ? 'Hanging team assigned' : 'Dispatch rider'})\n\n` +
      `We will notify you here once the pieces are wrapped and ready for transit.`;

    staffSay(confMsg, undefined, () => {
      setQuickChoices([
        { label: '📦 Track workshop progress', action: gotoDesk },
        { label: '💬 Message Ope directly', action: () => handleSendMessage('When will the hanging team arrive?') },
      ]);
    });
  }

  function markDelivered(orderId: string) {
    setOrders((prev) =>
      prev.map((ord) => (ord.id === orderId ? { ...ord, status: 'delivered' as OrderStatus } : ord))
    );

    addBotMessage(
      `📦 **Delivered & Installed!**\nThank you for choosing The Frame Shop for your space. We hope you love your new wall framing! Please tag @theframe_shop on Instagram!`,
      true
    );
  }

  // Commit order to Neon Postgres DB
  async function persistToRealDb(order: DeskOrder) {
    setPersistingId(order.id);
    try {
      const realOrder = await createOrder({
        customerName: order.customerName,
        phone: order.phone,
        area: order.area,
        items: [
          {
            productSlug: 'ashford-36x70',
            qty: 1,
          },
        ],
        channel: 'whatsapp',
        note: `[From WhatsApp Order Desk - ${order.id}] ${order.itemsSummary} · Finish: ${order.finish} · Install: ${order.install ? 'Yes' : 'No'} · Full payment verified.`,
        deliveryMinor: order.deliveryMinor,
      });

      setOrders((prev) =>
        prev.map((ord) => (ord.id === order.id ? { ...ord, persistedOrderId: realOrder.id } : ord))
      );
    } catch {
      // Graceful error handling
    } finally {
      setPersistingId(null);
    }
  }

  // Metric counters
  const counts = {
    needs_price: orders.filter((o) => o.status === 'needs_price').length,
    quoted: orders.filter((o) => o.status === 'quoted' || o.status === 'payment_pending').length,
    in_production: orders.filter((o) => o.status === 'in_production').length,
    delivered: orders.filter((o) => o.status === 'delivered').length,
  };

  return (
    <AdminShell current="/admin/order-desk" title="Order desk" lead="Live bidirectional intake from WhatsApp and Instagram DMs into workshop production.">
      <div className="od-wrap">

        {/* Top Banner / Scenarios Switcher */}
        <section className="od-banner">
          <div className="od-banner-title">
            <span className="od-signal" />
            <div>
              <h2>Every WhatsApp &amp; Instagram Order, One Desk.</h2>
              <p>
                Powered by OpenRouter LLM + JEV Decision Gate (`typesafe/jev-1.13`). Customers chat in natural language; staff retains brochure pricing &amp; approval control.
              </p>
            </div>
          </div>

          <div className="od-banner-actions">
            <div className="od-scenarios">
              <span style={{ fontSize: '0.74rem', color: 'var(--warm)', padding: '0 6px', fontWeight: 600 }}>Brand:</span>
              {(['@theframe_shop', '@decors_store', '@tfs_gallery'] as BrandTag[]).map((b) => (
                <button
                  key={b}
                  type="button"
                  className={`od-sc-btn ${selectedBrand === b ? 'active' : ''}`}
                  onClick={() => setSelectedBrand(b)}
                >
                  {b}
                </button>
              ))}
            </div>

            <button
              type="button"
              className="od-btn"
              onClick={() => {
                localStorage.removeItem('tfs_order_desk_orders');
                setOrders(SEED_ORDERS);
                startWelcomeFlow();
              }}
              title="Reset demo data"
            >
              <RefreshCw size={14} /> Reset
            </button>
          </div>
        </section>

        {/* Mobile Segmented Navigation Bar */}
        <nav className="od-mobile-nav" aria-label="Order Desk Mobile Switcher">
          <button
            type="button"
            className={`od-tab-btn ${activeTab === 'chat' ? 'active' : ''}`}
            onClick={() => setActiveTab('chat')}
          >
            <MessageSquare size={16} /> WhatsApp Chat
          </button>
          <button
            type="button"
            className={`od-tab-btn ${activeTab === 'desk' ? 'active' : ''}`}
            onClick={() => setActiveTab('desk')}
          >
            <Sparkles size={16} /> Order Desk
            {counts.needs_price > 0 && <span className="od-tab-badge">{counts.needs_price}</span>}
          </button>
        </nav>

        {/* Dual Stage: WhatsApp Simulation (Left) & Order Desk (Right) */}
        <div className="od-stage">

          {/* ========================================================
              SURFACE 1: WhatsApp Customer Chat
              ======================================================== */}
          <section
            className={`od-panel ${pulseChat ? 'pulse' : ''}`}
            style={{ display: activeTab === 'desk' && typeof window !== 'undefined' && window.innerWidth <= 768 ? 'none' : 'flex' }}
          >
            <header className="od-panel-header">
              <div className="od-panel-who">
                <div className="od-avatar">TF</div>
                <div className="od-panel-title">
                  <h3>The Frame Shop</h3>
                  <span>{selectedBrand} · WhatsApp +234 816 857 2880</span>
                </div>
              </div>
              <span className="od-status-pill">
                <i /> Online
              </span>
            </header>

            <div className="od-chat-scroll" ref={chatScrollRef}>
              {messages.map((m) =>
                m.isCarousel ? (
                  <div key={m.id} className="od-msg bot carousel-msg">
                    <CarouselMessageItem onSelectStyle={pickStyleCard} />
                    <div className="od-meta-line" style={{ marginTop: '4px' }}>
                      <span>{m.ts}</span>
                    </div>
                  </div>
                ) : (
                  <div key={m.id} className={`od-msg ${m.sender} ${m.isStaff ? 'staff' : ''}`}>
                    <div className="od-bubble">
                      {m.isStaff && <span className="od-staff-badge">Ope (Founder · Order Desk)</span>}
                      <div>{m.text}</div>

                      {/* High-res Framed Photo Mockup */}
                      {m.photoUrl && (
                        <div className="od-photo-card">
                          <div className="od-frame-preview">
                            <div className="od-frame-outer">
                              <div
                                className="od-frame-inner"
                                style={{ backgroundImage: `url(${m.photoUrl})` }}
                              />
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Voice Note Simulation */}
                      {m.voiceNote && (
                        <div className="od-voice-bubble" style={{ marginTop: '8px' }}>
                          <button type="button" className="od-voice-play" aria-label="Play voice note">
                            <Volume2 size={16} />
                          </button>
                          <div className="od-voice-wave">
                            <span /><span /><span /><span /><span /><span /><span /><span />
                            <span /><span /><span /><span /><span /><span /><span />
                          </div>
                          <span style={{ fontSize: '0.74rem', color: 'var(--warm)', fontWeight: 600 }}>
                            {m.voiceNote.duration}
                          </span>
                        </div>
                      )}

                      {/* Paystack Quote Card in WhatsApp */}
                      {m.quoteData && (
                        <div className="od-quote-box">
                          <div><b>Order ID:</b> {m.quoteData.orderId}</div>
                          <div><b>Production:</b> {money(m.quoteData.production)}</div>
                          <div><b>Delivery to {m.quoteData.area}:</b> {money(m.quoteData.delivery)}</div>
                          <div style={{ fontSize: '0.95rem', borderTop: '1px dashed var(--brass-line)', paddingTop: '6px', marginTop: '4px' }}>
                            <b>Total Payable:</b> {money(m.quoteData.total)} (100% full payment)
                          </div>
                          <a
                            href={m.quoteData.paystackUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="od-paystack-btn"
                            onClick={(e) => {
                              e.preventDefault();
                              customerPaysViaButton(m.quoteData!.orderId, m.quoteData!.total);
                            }}
                          >
                            <ExternalLink size={14} /> Pay {money(m.quoteData.total)} via Paystack
                          </a>
                        </div>
                      )}

                      <div className="od-meta-line">
                        <span>{m.ts}</span>
                        {m.sender === 'user' && <span>✓✓</span>}
                      </div>
                    </div>
                  </div>
                )
              )}

              {/* Bot Typing Bubble with Jumping Dots */}
              {isAiThinking && (
                <div className="od-msg bot">
                  <div className="od-typing-bubble">
                    <span>The Frame Shop is typing</span>
                    <span className="od-typing-dots">
                      <span className="od-typing-dot" />
                      <span className="od-typing-dot" />
                      <span className="od-typing-dot" />
                    </span>
                  </div>
                </div>
              )}

              {/* Staff Typing Bubble with Jumping Dots */}
              {isStaffResponding && (
                <div className="od-msg bot staff">
                  <div className="od-typing-bubble staff">
                    <span>Ope (Order Desk) is reviewing</span>
                    <span className="od-typing-dots">
                      <span className="od-typing-dot" />
                      <span className="od-typing-dot" />
                      <span className="od-typing-dot" />
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Chat Composer Area */}
            <div className="od-composer">
              {/* TNell-Style Interactive Choice Grid */}
              {quickChoices.length > 0 && (
                <div className={`od-choice-grid ${quickChoices.length === 1 ? 'single' : ''}`}>
                  {quickChoices.map((c, i) => (
                    <button
                      key={i}
                      type="button"
                      className={`od-choice ${c.accent ? 'accent' : ''}`}
                      onClick={c.action}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              )}

              {/* Open Natural Language Text Composer */}
              <form
                className="od-inputrow"
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSendMessage();
                }}
              >
                <input
                  type="text"
                  className="od-input"
                  placeholder="Ask a question, describe your wall, or type here..."
                  value={typedInput}
                  onChange={(e) => setTypedInput(e.target.value)}
                  disabled={isAiThinking || isStaffResponding}
                />
                <button
                  type="submit"
                  className="od-send-btn"
                  disabled={isAiThinking || isStaffResponding}
                  aria-label="Send"
                >
                  <ArrowRight size={18} />
                </button>
              </form>
            </div>
          </section>

          {/* ========================================================
              SURFACE 2: Order Desk (Staff side for Ope & Team)
              ======================================================== */}
          <section
            id="deskPanel"
            className={`od-panel ${pulseDesk ? 'pulse' : ''}`}
            style={{ display: activeTab === 'chat' && typeof window !== 'undefined' && window.innerWidth <= 768 ? 'none' : 'flex' }}
          >
            <header className="od-panel-header">
              <div className="od-panel-who">
                <div className="od-avatar desk">≡</div>
                <div className="od-panel-title">
                  <h3>Order Desk · TFS Staff</h3>
                  <span>Multi-Agent + JEV Decision Gate live pipeline</span>
                </div>
              </div>
              <span className="od-status-pill">
                <i /> Live desk
              </span>
            </header>

            <div className="od-desk-stepper">
              <span>DM In</span> <b>&rarr;</b>
              <span>Order Card</span> <b>&rarr;</b>
              <span>You Set Price</span> <b>&rarr;</b>
              <span>Paystack Quote</span> <b>&rarr;</b>
              <span>Payment Verified</span> <b>&rarr;</b>
              <span>72h Clock</span>
            </div>

            {/* Metric Tiles */}
            <div className="od-metrics">
              <div className={`od-metric ${counts.needs_price > 0 ? 'hot' : ''}`}>
                <span>Needs price</span>
                <strong>{counts.needs_price}</strong>
              </div>
              <div className="od-metric">
                <span>Quote sent</span>
                <strong>{counts.quoted}</strong>
              </div>
              <div className="od-metric">
                <span>In production</span>
                <strong>{counts.in_production}</strong>
              </div>
              <div className="od-metric">
                <span>Delivered</span>
                <strong>{counts.delivered}</strong>
              </div>
            </div>

            {/* Desk Order Cards List */}
            <div className="od-desk-body">
              {orders.map((o) => {
                const isNeedsPrice = o.status === 'needs_price';
                const isPaymentPending = o.status === 'payment_pending';
                const isProduction = o.status === 'in_production';
                const totalAmount = o.totalMinor || (o.priceMinor + o.deliveryMinor);

                return (
                  <article key={o.id} className={`od-card ${o.status}`} id={`deskcard-${o.id}`}>
                    <div className="od-card-top">
                      <div className="od-card-who">
                        <h4>{o.customerName}</h4>
                        <div className="od-card-sub">
                          {o.ts} · {o.id} · <span style={{ color: 'var(--brass)' }}>{o.brand}</span>
                        </div>
                      </div>
                      <span className={`od-tag ${o.status}`}>
                        {o.status === 'needs_price' && 'Needs price'}
                        {o.status === 'quoted' && 'Quote sent'}
                        {o.status === 'payment_pending' && 'Payment reported · Verify'}
                        {o.status === 'in_production' && 'In production'}
                        {o.status === 'delivered' && 'Delivered'}
                      </span>
                    </div>

                    <div className="od-kv-grid">
                      <span className="od-k">Order</span>
                      <span className="od-v"><b>{o.itemsSummary}</b> ({o.finish})</span>

                      <span className="od-k">Phone</span>
                      <span className="od-v">{o.phone}</span>

                      <span className="od-k">Delivery</span>
                      <span className="od-v">{o.area} ({o.zone}) {o.install ? '· Professional install' : ''}</span>

                      {o.priceMinor > 0 && (
                        <>
                          <span className="od-k">Price</span>
                          <span className="od-v">
                            <b>{money(totalAmount)}</b> ({money(o.priceMinor)} frames + {money(o.deliveryMinor)} delivery)
                          </span>
                        </>
                      )}
                    </div>

                    {/* JEV Autonomous Decision Gate Box */}
                    {o.jevVerdict && (
                      <div className="od-jev-box">
                        <div className="od-jev-head">
                          <span className="od-jev-pill">
                            <ShieldCheck size={13} /> {o.jevVerdict.model} ({o.jevVerdict.confidence}%)
                          </span>
                          <button
                            type="button"
                            style={{ background: 'none', border: 'none', color: 'var(--brass)', fontSize: '0.74rem', cursor: 'pointer', fontWeight: 600 }}
                            onClick={() => setExpandedJevId(expandedJevId === o.id ? null : o.id)}
                          >
                            {expandedJevId === o.id ? 'Hide audit' : 'View audit audit &rarr;'}
                          </button>
                        </div>
                        {expandedJevId === o.id && (
                          <ul className="od-jev-reasons">
                            {o.jevVerdict.reasons.map((r, i) => (
                              <li key={i}>{r}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}

                    {/* Voice note indicator */}
                    {o.voiceNote && (
                      <div style={{ background: 'var(--sunk)', padding: '6px 10px', borderRadius: '6px', fontSize: '0.76rem', color: 'var(--charcoal)' }}>
                        🎙️ <b>Voice note brief:</b> "{o.voiceNote.transcript}"
                      </div>
                    )}

                    {/* 72h SLA Clock */}
                    {isProduction && o.clockStart && (
                      <div className="od-clock-box">
                        <Clock size={16} />
                        <div>
                          <b>72h Workshop Clock Running:</b> {((Date.now() - o.clockStart) / 3600000).toFixed(1)}h elapsed.
                          Due {new Date(o.clockStart + 72 * 3600000).toLocaleString('en-NG', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}.
                        </div>
                      </div>
                    )}

                    {/* Staff Quoting Tool: Rate card lookup & custom price */}
                    {isNeedsPrice && (
                      <div className="od-pricer">
                        <div className="od-pricer-label">
                          <span>Set Price from Brochure</span>
                          <span>Human-in-the-loop</span>
                        </div>
                        <div className="od-rate-chips">
                          <button
                            type="button"
                            className="od-rate-pill"
                            onClick={() => sendStaffQuote(o.id, 4500000)}
                          >
                            ₦45k (20×30 Portrait)
                          </button>
                          <button
                            type="button"
                            className="od-rate-pill"
                            onClick={() => sendStaffQuote(o.id, 8500000)}
                          >
                            ₦85k (3-Piece Sofa Gallery)
                          </button>
                          <button
                            type="button"
                            className="od-rate-pill"
                            onClick={() => sendStaffQuote(o.id, 6500000)}
                          >
                            ₦65k (6-Piece Grid)
                          </button>
                          <button
                            type="button"
                            className="od-rate-pill"
                            onClick={() => sendStaffQuote(o.id, 12000000)}
                          >
                            ₦120k (Canvas Float)
                          </button>
                        </div>

                        <div className="od-price-input-row">
                          <input
                            type="number"
                            id={`input-price-${o.id}`}
                            className="od-price-field"
                            placeholder="₦ Amount (e.g. 85000)"
                            defaultValue={o.layoutId === 'g3' ? 85000 : o.layoutId === 's1' ? 45000 : 65000}
                          />
                          <button
                            type="button"
                            className="od-btn primary"
                            onClick={() => {
                              const el = document.getElementById(`input-price-${o.id}`) as HTMLInputElement | null;
                              const val = el ? parseInt(el.value, 10) : 0;
                              if (val > 0) sendStaffQuote(o.id, val * 100);
                            }}
                          >
                            Send quote to WhatsApp &rarr;
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Payment Pending: 1-click verify & start SLA clock */}
                    {isPaymentPending && (
                      <div style={{ background: '#eef9f0', border: '1px solid #b7edc5', padding: '10px 12px', borderRadius: '8px' }}>
                        <div style={{ fontSize: '0.82rem', color: '#145c2e', fontWeight: 600, marginBottom: '6px' }}>
                          ✓ Customer reported full Paystack payment ({money(totalAmount)}).
                        </div>
                        <button
                          type="button"
                          className="od-btn success"
                          onClick={() => verifyPayment(o.id)}
                        >
                          <Check size={14} /> Verify Payment &amp; Start 72h Workshop Clock
                        </button>
                      </div>
                    )}

                    {/* Production state actions */}
                    <div className="od-card-actions">
                      <button
                        type="button"
                        className="od-btn"
                        onClick={() => setTicketModalOrder(o)}
                      >
                        <FileText size={14} /> Workshop Job Ticket
                      </button>

                      {isProduction && (
                        <button
                          type="button"
                          className="od-btn success"
                          onClick={() => markDelivered(o.id)}
                        >
                          <Truck size={14} /> Mark Delivered &amp; Installed
                        </button>
                      )}

                      {!o.persistedOrderId ? (
                        <button
                          type="button"
                          className="od-btn dark"
                          disabled={persistingId === o.id}
                          onClick={() => persistToRealDb(o)}
                        >
                          <Package size={14} /> {persistingId === o.id ? 'Saving to DB...' : 'Save to Store DB'}
                        </button>
                      ) : (
                        <span style={{ fontSize: '0.74rem', color: 'var(--brass)', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                          <Check size={14} /> Saved in Store DB
                        </span>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

        </div>

        {/* Workshop Job Ticket / Cut List Modal */}
        {ticketModalOrder && (
          <div className="od-ticket-modal" role="dialog" aria-modal="true">
            <div className="od-ticket-sheet">
              <header className="od-ticket-head">
                <div>
                  <span style={{ fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--brass)' }}>
                    Carpentry &amp; Production Cut Sheet
                  </span>
                  <h3>{ticketModalOrder.id} · {ticketModalOrder.customerName}</h3>
                </div>
                <button
                  type="button"
                  className="od-btn"
                  onClick={() => setTicketModalOrder(null)}
                  aria-label="Close"
                >
                  <X size={16} />
                </button>
              </header>

              <div className="od-ticket-body">
                <table className="od-ticket-table">
                  <tbody>
                    <tr>
                      <th>Client Name</th>
                      <td>{ticketModalOrder.customerName} ({ticketModalOrder.phone})</td>
                    </tr>
                    <tr>
                      <th>Delivery Location</th>
                      <td>{ticketModalOrder.area} ({ticketModalOrder.zone})</td>
                    </tr>
                    <tr>
                      <th>Specification</th>
                      <td>{ticketModalOrder.itemsSummary}</td>
                    </tr>
                    <tr>
                      <th>Moulding &amp; Finish</th>
                      <td>{ticketModalOrder.finish} (2-inch profile)</td>
                    </tr>
                    <tr>
                      <th>Glass &amp; Matting</th>
                      <td>2mm Clear Float Glass · 2" Archival Off-White Mat</td>
                    </tr>
                    <tr>
                      <th>Installation Needed</th>
                      <td>{ticketModalOrder.install ? 'YES — Laser-level hanging kit' : 'NO — Wrap for courier'}</td>
                    </tr>
                    <tr>
                      <th>Payment Status</th>
                      <td>
                        {ticketModalOrder.status === 'in_production' || ticketModalOrder.status === 'delivered'
                          ? `PAID IN FULL (${money(ticketModalOrder.totalMinor || ticketModalOrder.priceMinor + ticketModalOrder.deliveryMinor)})`
                          : 'Pending full payment'}
                      </td>
                    </tr>
                    <tr>
                      <th>72h Target Due Date</th>
                      <td>
                        {ticketModalOrder.clockStart
                          ? new Date(ticketModalOrder.clockStart + 72 * 3600000).toLocaleString('en-NG')
                          : 'Pending payment confirmation'}
                      </td>
                    </tr>
                  </tbody>
                </table>

                <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', marginTop: '8px' }}>
                  <button
                    type="button"
                    className="od-btn"
                    onClick={() => {
                      navigator.clipboard.writeText(
                        `JOB TICKET ${ticketModalOrder.id}\nClient: ${ticketModalOrder.customerName} (${ticketModalOrder.phone})\nArea: ${ticketModalOrder.area}\nSpecs: ${ticketModalOrder.itemsSummary} (${ticketModalOrder.finish})\nInstall: ${ticketModalOrder.install ? 'Yes' : 'No'}\nPayment: Full payment confirmed.`
                      );
                      setCopiedId(ticketModalOrder.id);
                      setTimeout(() => setCopiedId(null), 1500);
                    }}
                  >
                    {copiedId === ticketModalOrder.id ? '✓ Copied to Clipboard' : 'Copy for Workshop WhatsApp'}
                  </button>
                  <button
                    type="button"
                    className="od-btn primary"
                    onClick={() => window.print()}
                  >
                    Print Cut Sheet
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

      </div>
    </AdminShell>
  );
}
