import { getDb } from '../../../lib/db';
import { findInvite, ROLES } from '../../../modules/team/team';
import { acceptInviteAction } from '../../team-actions';
import { AuthCard, Field } from '../../ui';

export const metadata = { referrer: 'no-referrer', robots: 'noindex' };

export default async function Invite({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ error?: string }> }) {
  const { token } = await params;
  const invite = await findInvite(await getDb(), token);
  if (!invite) return <AuthCard title="This invite link is no longer valid"><p className="card text-sm">Ask whoever invited you for a new one.</p></AuthCard>;
  return (
    <AuthCard title={`Join ${invite.hotel}`} error={(await searchParams).error}>
      <form action={acceptInviteAction} className="card space-y-4">
        <p className="text-sm text-muted">{invite.email} · {ROLES[invite.role]}</p>
        <input type="hidden" name="token" value={token} />
        <Field label="Your name" name="fullName" autoComplete="name" required />
        <Field label="Password (10 or more characters)" name="password" type="password" minLength={10} autoComplete="new-password" required />
        <button className="button w-full">Join</button>
      </form>
    </AuthCard>
  );
}
