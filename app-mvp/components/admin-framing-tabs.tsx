/**
 * Custom framing is one job with two halves: what a frame costs, and the
 * pictures customers can choose to have framed. They are separate screens,
 * joined by these tabs and by one "Custom framing" entry in the sidebar.
 */
const TABS = [
  { id: 'prices', href: '/admin/framing-studio', label: 'Sizes & prices' },
  { id: 'library', href: '/admin/collection', label: 'Picture library' },
] as const;

export function FramingTabs({ current }: { current: (typeof TABS)[number]['id'] }) {
  return (
    <nav className="fr-tabs" aria-label="Custom framing">
      {TABS.map((tab) => (
        <a key={tab.id} href={tab.href} aria-current={tab.id === current ? 'page' : undefined}>{tab.label}</a>
      ))}
    </nav>
  );
}
