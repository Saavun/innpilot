import { requireActor } from '../../../../lib/web';
import { AppError } from '../../../../lib/context';
import { getDocument } from '../../../../modules/insight/store';

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { db, actor } = await requireActor();
  let doc;
  try { doc = await getDocument(db, actor, (await params).id); } catch (e) { if (!(e instanceof AppError)) throw e; }
  if (!doc) return new Response('Not found', { status: 404 });
  // Always a download, never rendered inside the app.
  return new Response(new Uint8Array(doc.content), {
    headers: {
      'Content-Type': doc.mime_type,
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(doc.file_name)}`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
    },
  });
}
