export interface TabLink {
  href: string;
  label: string;
}

/** Pestañas de navegación: la activa lleva `aria-current` (texto violeta 600 y subrayado). */
export function Tabs({
  links,
  current,
  label,
}: {
  links: TabLink[];
  current: string;
  label: string;
}) {
  // Solo la pestaña de prefijo más largo: `/panel` no se marca bajo `/panel/matches`.
  const active = links
    .filter((l) => current.startsWith(l.href))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
  return (
    <nav className="header-tabs" aria-label={label}>
      {links.map((l) => (
        <a key={l.href} href={l.href} aria-current={l.href === active ? 'page' : undefined}>
          {l.label}
        </a>
      ))}
    </nav>
  );
}
