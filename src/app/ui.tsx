import Link from 'next/link';
import { logoutAction } from './actions';

export function Shell({ title, eyebrow, user, error, children }: { title: string; eyebrow: string; user: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-5xl px-5 pb-16">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-5">
        <Link href="/" className="font-serif text-2xl">InnPilot</Link>
        <nav aria-label="Main" className="flex flex-wrap items-center gap-3.5 text-sm">
          <Link href="/">Overview</Link>
          <Link href="/front-desk">Front desk</Link>
          <Link href="/calendar">Calendar</Link>
          <Link href="/reservations">Reservations</Link>
          <Link href="/rooms">Rooms</Link>
          <Link href="/night-audit">Night audit</Link>
          <Link href="/insight">InnSight</Link>
          <Link href="/team">Team</Link>
          <Link href="/reservations/new" className="button">New booking</Link>
          <form action={logoutAction}><button className="cursor-pointer text-muted">Sign out {user}</button></form>
        </nav>
      </header>
      <main>
        <p className="eyebrow mt-10">// {eyebrow}</p>
        <h1 className="mt-1 mb-8 text-4xl">{title}</h1>
        <ErrorNote message={error} />
        {children}
      </main>
    </div>
  );
}

export const ErrorNote = ({ message }: { message?: string }) =>
  message ? <p role="alert" className="mb-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{message}</p> : null;

export function Field({ label, ...input }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      <input className="input" {...input} />
    </label>
  );
}

export function AuthCard({ title, error, children }: { title: string; error?: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto max-w-md px-5 py-16">
      <p className="eyebrow">// hotel property management</p>
      <h1 className="mt-1 text-5xl">InnPilot</h1>
      <h2 className="mt-8 mb-4 text-xl">{title}</h2>
      <ErrorNote message={error} />
      {children}
    </main>
  );
}
