import './insight.css';
import { Sidebar } from './sidebar';

export const metadata = { title: 'InnSight', description: 'Hotel financial intelligence' };

export default function InsightLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="insight">
      <Sidebar />
      <main className="insight-main">{children}</main>
    </div>
  );
}
