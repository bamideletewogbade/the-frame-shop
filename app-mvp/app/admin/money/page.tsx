import { AdminStub } from '@/components/admin-stub';

export default function Page() {
  return (
    <AdminStub
      current="/admin/money"
      title="Money"
      lead="What came in, what is still owed."
      does={['Every payment against the order it belongs to', 'What is outstanding, oldest first', 'Card settlements from Paystack reconciled against orders', 'What the shop took this week, this month, this year']}
    />
  );
}
