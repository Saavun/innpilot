'use server';
import { redirect } from 'next/navigation';
import { requireActor, userMessage, withError } from '../../lib/web';
import { addDocument, approveDraft, createDraft, discardDraft, removeDocument, reverseBatch, saveHotel } from '../../modules/insight/store';
import type { Kind } from '../../modules/insight/tables';

type Context = Awaited<ReturnType<typeof requireActor>>;

async function attempt(back: string, work: (c: Context) => Promise<string>) {
  const context = await requireActor();
  let next: string;
  try { next = await work(context); } catch (error) { next = withError(back, userMessage(error)); }
  redirect(next);
}

async function upload(form: FormData) {
  const file = form.get('file');
  if (!(file instanceof File)) return { name: '', bytes: Buffer.alloc(0) };
  return { name: file.name, bytes: Buffer.from(await file.arrayBuffer()) };
}
const text = (form: FormData, key: string) => String(form.get(key) ?? '');
const mappingFrom = (form: FormData) => Object.fromEntries(['date', 'sold', 'revenue', 'category', 'amount'].filter((k) => form.has(k)).map((k) => [k, Number(form.get(k))]));

export async function saveHotelAction(form: FormData) {
  await attempt('/insight/settings', async ({ db, actor }) => { await saveHotel(db, actor, Object.fromEntries(form)); return '/insight/settings?saved=1'; });
}
export async function uploadImportAction(form: FormData) {
  await attempt('/insight/imports', async ({ db, actor }) => {
    const { name, bytes } = await upload(form);
    return `/insight/imports?batch=${await createDraft(db, actor, text(form, 'kind') as Kind, name, bytes)}`;
  });
}
export async function approveImportAction(form: FormData) {
  await attempt(`/insight/imports?batch=${encodeURIComponent(text(form, 'id'))}`, async ({ db, actor }) =>
    `/insight/imports?imported=${await approveDraft(db, actor, text(form, 'id'), mappingFrom(form))}`);
}
export async function discardImportAction(form: FormData) {
  await attempt('/insight/imports', async ({ db, actor }) => { await discardDraft(db, actor, text(form, 'id')); return '/insight/imports'; });
}
export async function reverseImportAction(form: FormData) {
  await attempt('/insight/imports', async ({ db, actor }) => { await reverseBatch(db, actor, text(form, 'id')); return '/insight/imports'; });
}
export async function addDocumentAction(form: FormData) {
  await attempt('/insight/documents', async ({ db, actor }) => {
    const { name, bytes } = await upload(form);
    await addDocument(db, actor, name, bytes);
    return '/insight/documents';
  });
}
export async function removeDocumentAction(form: FormData) {
  await attempt('/insight/documents', async ({ db, actor }) => { await removeDocument(db, actor, text(form, 'id')); return '/insight/documents'; });
}
