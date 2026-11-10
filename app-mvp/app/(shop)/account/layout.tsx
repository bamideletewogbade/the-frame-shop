/**
 * The account pages are client components, which cannot name themselves, so
 * the browser tab read the home page's title. This gives them their own.
 */
export const metadata = {
  title: 'Your orders | The Frame Shop',
  robots: { index: false, follow: false },
};

export default function AccountLayout({ children }: { children: React.ReactNode }) {
  return children;
}
