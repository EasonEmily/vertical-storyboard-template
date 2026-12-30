import type { Sheet } from '@/components/native/Board';
import { accountNow, verifyVisitor, type Member } from '@/components/AccountArea';

// The Worker stores resource metadata and quota receipts only. Board contents
// stay in this browser; a local record is never proof of paid access.
export type Resource = {
  id: string;
  kind: 'project' | 'folder' | 'preset';
  frames: number | null;
  folderId: string | null;
  createdAtMs?: number;
};
export type LocalBoard = { name: string; revision: string; sheet: Sheet; review: boolean };
export type OpenBoard = { resource: Resource; local: LocalBoard; epoch: number };
export type ListedResource = Resource & { name?: string };
export type LibraryCommand =
  | { action: 'save'; frames: number; folderId: string | null }
  | { action: 'update'; id: string; frames: number; folderId: string | null }
  | { action: 'folder' }
  | { action: 'preset'; frames: number }
  | { action: 'open' | 'delete'; id: string }
  | { action: 'copy' | 'export'; id: string; operationId: string };

export class LibraryError extends Error {
  constructor(public readonly reason: string) { super(reason); }
}
const validId = (id: unknown): id is string => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(id);
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const frameCount = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 1 && n <= 6;

export function requireAccess(owner: Member): Member {
  const account = accountNow();
  if (account.status !== 'signed-in' || account.epoch !== owner.epoch || account.user.email !== owner.user.email ||
      account.workerVersion !== owner.workerVersion || !account.billing?.period || account.billing.period.until <= Date.now()) {
    throw new LibraryError('session_changed');
  }
  return account;
}

function resourceOf(value: unknown): Resource {
  if (!object(value) || !validId(value.id) || !['project', 'folder', 'preset'].includes(String(value.kind)) ||
      (value.kind === 'folder' ? value.frames !== null : !frameCount(value.frames)) ||
      (value.folderId !== null && (!validId(value.folderId) || value.kind !== 'project'))) throw new LibraryError('invalid_response');
  return { id: value.id, kind: value.kind as Resource['kind'], frames: value.frames as number | null,
    folderId: value.folderId as string | null, createdAtMs: typeof value.createdAtMs === 'number' ? value.createdAtMs : undefined };
}

async function request(owner: Member, command?: LibraryCommand): Promise<Record<string, unknown>> {
  requireAccess(owner);
  if (command && !await verifyVisitor(owner)) throw new LibraryError('session_changed');
  requireAccess(owner);
  const response = await fetch('/api/pay/library', {
    method: command ? 'POST' : 'GET', credentials: 'same-origin', mode: 'same-origin', cache: 'no-store', redirect: 'error',
    headers: command ? { accept: 'application/json', 'content-type': 'application/json' } : { accept: 'application/json' },
    body: command ? JSON.stringify(command) : undefined, signal: AbortSignal.timeout(12000),
  });
  if (response.status === 401) throw new LibraryError('session_changed');
  if (response.redirected || response.headers.get('X-Shipsite-Worker-Version') !== owner.workerVersion ||
      !/^application\/json(?:;|$)/i.test(response.headers.get('content-type') ?? '')) throw new LibraryError('unavailable');
  const body: unknown = await response.json();
  if (!object(body)) throw new LibraryError('invalid_response');
  if (!response.ok) throw new LibraryError(typeof body.error === 'string' ? body.error : 'unavailable');
  if (!await verifyVisitor(owner)) throw new LibraryError('session_changed');
  requireAccess(owner);
  return body;
}

export async function listResources(owner: Member): Promise<ListedResource[]> {
  const result = await request(owner);
  if (!Array.isArray(result.resources)) throw new LibraryError('invalid_response');
  const rows = result.resources.map(resourceOf);
  if (new Set(rows.map(row => row.id)).size !== rows.length) throw new LibraryError('invalid_response');
  // Only look up labels for resource IDs in the authenticated server result.
  const namespace = await ownerKey(owner);
  let names: (string | undefined)[] = [];
  try {
    const db = await database();
    try {
      const tx = db.transaction('labels', 'readonly');
      names = await Promise.all(rows.map(row => read<string>(tx.objectStore('labels'), [namespace, row.id])));
    } finally { db.close(); }
  } catch { /* Server metadata remains available for cleanup on another device. */ }
  requireAccess(owner);
  return rows.map((row, index) => ({ ...row, name: typeof names[index] === 'string' ? names[index]?.slice(0, 80) : undefined }));
}

export async function authorizeOpen(owner: Member, row: Resource): Promise<Resource> {
  const opened = resourceOf(await request(owner, { action: 'open', id: row.id }));
  if (opened.id !== row.id || opened.kind !== row.kind || opened.frames !== row.frames || opened.folderId !== row.folderId) {
    throw new LibraryError('conflict');
  }
  return opened;
}

export async function mutate(owner: Member, command: Exclude<LibraryCommand, { action: 'open' | 'delete' }> | { action: 'delete'; id: string }): Promise<string> {
  const result = await request(owner, command);
  if (command.action === 'delete') {
    if (result.ok !== true) throw new LibraryError('invalid_response');
    return command.id;
  }
  if (command.action === 'export') {
    if (result.ok !== true || result.id !== command.id || result.operationId !== command.operationId) throw new LibraryError('invalid_response');
    return command.id;
  }
  if (!validId(result.id) || (command.action === 'update' && result.id !== command.id) ||
      (command.action === 'copy' && result.id === command.id)) throw new LibraryError('invalid_response');
  return result.id;
}

// Persist only intentional saves, not sessions, entitlement snapshots, lists,
// downloaded PDFs or open-editor state. A server-authorized ID and the current
// verified account namespace are both required to retrieve a saved board.
async function ownerKey(owner: Member): Promise<string> {
  const bytes = new TextEncoder().encode(`${location.origin}\n${owner.user.email}`);
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, '0')).join('');
}
function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open('vst-saved-boards', 1);
    opening.onupgradeneeded = () => {
      opening.result.createObjectStore('boards');
      opening.result.createObjectStore('labels');
    };
    opening.onsuccess = () => resolve(opening.result);
    opening.onerror = opening.onblocked = () => reject(new LibraryError('storage'));
  });
}
function read<T>(store: IDBObjectStore, key: IDBValidKey): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const query = store.get(key);
    query.onsuccess = () => resolve(query.result as T | undefined);
    query.onerror = () => reject(new LibraryError('storage'));
  });
}
export async function checkStorage(): Promise<void> {
  try { (await database()).close(); } catch { throw new LibraryError('storage'); }
}
function validLocal(local: LocalBoard | undefined, row: Resource): local is LocalBoard {
  if (!local || typeof local.name !== 'string' || !validId(local.revision) || typeof local.review !== 'boolean') return false;
  const sheet = local.sheet;
  return !!sheet && frameCount(sheet.frames) && sheet.frames === row.frames && ['A4', 'Letter'].includes(sheet.paper) &&
    Array.isArray(sheet.shots) && sheet.shots.length === 6 && new Set(sheet.shots.map(shot => shot.id)).size === 6 &&
    sheet.shots.every(shot => Number.isSafeInteger(shot.id) && typeof shot.note === 'string' &&
      (shot.image === undefined || (typeof shot.image === 'string' && /^data:image\/jpeg;base64,/.test(shot.image))) &&
      (shot.filename === undefined || typeof shot.filename === 'string') &&
      (shot.moveTo === undefined || typeof shot.moveTo === 'string') && (shot.recheck === undefined || typeof shot.recheck === 'string'));
}
export async function openLocal(owner: Member, row: Resource): Promise<LocalBoard> {
  await authorizeOpen(owner, row);
  const key = [await ownerKey(owner), row.id];
  requireAccess(owner);
  const db = await database();
  try {
    const local = await read<LocalBoard>(db.transaction('boards', 'readonly').objectStore('boards'), key);
    requireAccess(owner);
    if (!local) throw new LibraryError('local_missing');
    if (!validLocal(local, row)) throw new LibraryError('conflict');
    return local;
  } finally { db.close(); }
}

// The transactional revision check prevents a stale tab overwriting a newer
// local edit. Cross-device contents never sync through the metadata service.
export async function writeLocal(owner: Member, id: string, name: string | null, local?: LocalBoard, expectedRevision?: string): Promise<void> {
  const key = [await ownerKey(owner), id];
  const db = await database();
  try {
    requireAccess(owner);
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(['boards', 'labels'], 'readwrite');
      const boards = tx.objectStore('boards'), labels = tx.objectStore('labels');
      tx.oncomplete = () => resolve();
      tx.onabort = tx.onerror = () => reject(new LibraryError('storage_after_save'));
      const query = boards.get(key);
      query.onsuccess = () => {
        try {
          requireAccess(owner);
          if (expectedRevision && query.result?.revision !== expectedRevision) throw new LibraryError('conflict');
          if (name === null) { boards.delete(key); labels.delete(key); }
          else { labels.put(name, key); if (local) boards.put(local, key); }
        } catch (error) { reject(error); tx.abort(); }
      };
    });
  } finally { db.close(); }
}

export async function withProjectLock<T>(id: string, operation: () => Promise<T>): Promise<T> {
  if (!navigator.locks) return operation();
  return navigator.locks.request(`vst-project:${id}`, { ifAvailable: true }, async lock => {
    if (!lock) throw new LibraryError('conflict');
    return operation();
  });
}
