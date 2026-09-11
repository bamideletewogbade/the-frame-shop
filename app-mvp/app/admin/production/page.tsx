import { AdminStub } from '@/components/admin-stub';

export default function Page() {
  return (
    <AdminStub
      current="/admin/production"
      title="Production"
      lead="What is being made right now, and by when."
      does={['Every made to order piece as a job card with its due date', 'Move a job from cut, to mount, to frame, to finished', 'Flags a job that will miss the date the customer was promised', 'Marks the order Ready the moment the last job is done']}
    />
  );
}
