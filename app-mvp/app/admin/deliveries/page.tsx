import { AdminStub } from '@/components/admin-stub';

export default function Page() {
  return (
    <AdminStub
      current="/admin/deliveries"
      title="Deliveries"
      lead="What is going out, where, and what it costs to get there."
      does={['Everything Ready, grouped by area so one trip covers several', 'Delivery fee per area, set once in Settings', 'A dispatch note for the driver', 'Sends the customer a WhatsApp message when it leaves the shop']}
    />
  );
}
