'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const PAGES = [['', 'Overview'], ['/performance', 'Hotel Performance'], ['/revenue', 'Revenue Analytics'], ['/expenses', 'Expense Analysis'],
  ['/documents', 'Financial Documents'], ['/imports', 'Data Imports'], ['/settings', 'Settings']];

export function Sidebar() {
  const path = usePathname();
  return (
    <aside className="insight-side">
      <p className="brand">Inn<span>Sight</span></p>
      <nav aria-label="InnSight">
        {PAGES.map(([slug, label]) => {
          const href = `/insight${slug}`;
          return <Link key={href} href={href} aria-current={path === href ? 'page' : undefined}>{label}</Link>;
        })}
      </nav>
      <Link href="/" className="back">Back to InnPilot</Link>
    </aside>
  );
}
