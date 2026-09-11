import { AdminStub } from '@/components/admin-stub';

export default function Page() {
  return (
    <AdminStub
      current="/admin/projects"
      title="Projects & quotes"
      lead="Hotels, short-lets and interior designers."
      does={['A quote built per room type and multiplied by the room count', 'Specification held once so every room matches', 'Quote to order in one step when it is accepted', 'Installation scheduled separately from delivery']}
    />
  );
}
