import './globals.css';

export const metadata = { title: 'InnPilot', description: 'Property management for independent hotels' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
