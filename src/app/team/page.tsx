import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { requireActor } from '../../lib/web';
import { AppError } from '../../lib/context';
import { canManage, listTeam, ROLES, type Role } from '../../modules/team/team';
import { cancelInviteAction, inviteAction, removeMemberAction } from '../team-actions';
import { Field, Shell } from '../ui';

const roleName = (role: string) => ROLES[role as Role] ?? 'Owner';

export default async function Team({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { db, actor } = await requireActor();
  let team: Awaited<ReturnType<typeof listTeam>>;
  try { team = await listTeam(db, actor); } catch (e) { if (e instanceof AppError) redirect('/'); throw e; }
  const token = (await cookies()).get('innpilot_invite')?.value;
  const h = await headers();
  const link = token && `${h.get('x-forwarded-proto') ?? 'http'}://${h.get('host')}/invite/${token}`;
  return (
    <Shell title="Team" eyebrow="who can sign in" user={actor.userName} error={(await searchParams).error}>
      {link && (
        <div className="card mb-6">
          <h2 className="text-xl">Invite link</h2>
          <p className="my-2 text-sm text-muted">Copy it and give it to the person yourself. InnPilot does not send email. It works once, for 7 days.</p>
          <p className="break-all font-mono text-sm">{link}</p>
        </div>
      )}
      <ul className="card divide-y divide-line py-2">
        {team.members.map((m) => (
          <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
            <span><span className="font-medium">{m.name}</span><span className="block text-sm text-muted">{m.email} · {roleName(m.role)}</span></span>
            {m.userId !== actor.userId && canManage(actor.role, m.role) && (
              <form action={removeMemberAction}><input type="hidden" name="id" value={m.id} /><button className="link cursor-pointer text-sm">Remove access</button></form>
            )}
          </li>
        ))}
        {team.invites.map((i) => (
          <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
            <span><span className="font-medium">{i.email}</span><span className="block text-sm text-muted">{roleName(i.role)} · invited, link ends {i.expires}</span></span>
            {canManage(actor.role, i.role) && (
              <form action={cancelInviteAction}><input type="hidden" name="id" value={i.id} /><button className="link cursor-pointer text-sm">Cancel invite</button></form>
            )}
          </li>
        ))}
      </ul>
      <h2 className="mt-10 mb-3 text-2xl">Invite someone</h2>
      <form action={inviteAction} className="card flex flex-wrap items-end gap-4">
        <Field label="Their email" name="email" type="email" required />
        <label className="block"><span className="label">Role</span>
          <select name="role" className="input" defaultValue="front_desk">
            {Object.entries(ROLES).filter(([key]) => canManage(actor.role, key)).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <button className="button">Create invite link</button>
      </form>
    </Shell>
  );
}
