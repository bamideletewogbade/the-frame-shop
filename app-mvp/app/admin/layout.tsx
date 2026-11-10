import './admin.css';

// The back office used to carry the shop's public title in the browser tab.
export const metadata = {
  title: 'Back office | The Frame Shop',
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return children;
}
