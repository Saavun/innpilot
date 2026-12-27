import Link from 'next/link';
import { registerAction } from '../actions';
import { AuthCard, Field } from '../ui';

const ZONES = [['America/New_York', 'Eastern'], ['America/Chicago', 'Central'], ['America/Denver', 'Mountain'], ['America/Phoenix', 'Arizona'],
  ['America/Los_Angeles', 'Pacific'], ['America/Anchorage', 'Alaska'], ['Pacific/Honolulu', 'Hawaii']];

export default async function Register({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  return (
    <AuthCard title="Set up your hotel" error={(await searchParams).error}>
      <form action={registerAction} className="card space-y-4">
        <Field label="Your name" name="fullName" required />
        <Field label="Email" name="email" type="email" autoComplete="email" required />
        <Field label="Password (10 or more characters)" name="password" type="password" minLength={10} autoComplete="new-password" required />
        <Field label="Hotel name" name="hotelName" required />
        <label className="block">
          <span className="label">Hotel time zone</span>
          <select name="timeZone" className="input" defaultValue="America/Chicago">
            {ZONES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <button className="button w-full">Create hotel</button>
      </form>
      <p className="mt-4 text-sm">Already set up? <Link className="link" href="/login">Sign in</Link></p>
    </AuthCard>
  );
}
