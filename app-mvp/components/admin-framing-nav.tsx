/** Shared navigation for the two parts of custom framing. */
export function AdminFramingNav({ current }: { current: 'setup' | 'collection' }) {
  return (
    <nav className="ad-framing-nav" aria-label="Custom framing sections">
      <a href="/admin/framing-studio" aria-current={current === 'setup' ? 'page' : undefined}>Setup &amp; pricing</a>
      <a href="/admin/collection" aria-current={current === 'collection' ? 'page' : undefined}>Image collection</a>
    </nav>
  );
}
