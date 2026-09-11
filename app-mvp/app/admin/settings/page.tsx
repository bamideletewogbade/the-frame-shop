import { AdminStub } from '@/components/admin-stub';

export default function Page() {
  return (
    <AdminStub
      current="/admin/settings"
      title="Settings"
      lead="The things that only get set once."
      does={['Delivery areas and the fee for each', 'Finishes and sizes offered', 'Business details on receipts', 'Who else can sign in, and what they are allowed to change']}
    />
  );
}
