import Link from 'next/link';
import { loginAction } from '../actions';
import { AuthCard, Field } from '../ui';

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  return (
    <AuthCard title="Sign in" error={(await searchParams).error}>
      <form action={loginAction} className="card space-y-4">
        <Field label="Email" name="email" type="email" autoComplete="email" required />
        <Field label="Password" name="password" type="password" autoComplete="current-password" required />
        <button className="button w-full">Sign in</button>
      </form>
      <p className="mt-4 text-sm">New here? <Link className="link" href="/register">Set up your hotel</Link></p>
    </AuthCard>
  );
}
