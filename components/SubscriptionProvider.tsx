'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { accountNow, refreshAccount, verifyVisitor, type Member } from './AccountArea';
import { compose } from './native/paper';
import { reviewForPrint } from './native/TikTokReview';
import type { Sheet } from './native/Board';
import { billingWords as t, libraryWords as w, type UiStrings } from '@/lib/ui-strings';
import {
  LibraryError, authorizeOpen, checkStorage, listResources, mutate, openLocal, requireAccess, withProjectLock, writeLocal,
  type ListedResource, type LocalBoard, type OpenBoard, type Resource,
} from '@/lib/subscription-client';

const usageKeys = ['savedProjects', 'copiesPerMonth', 'usesPerMonth', 'folders', 'presets'] as const;
const label = (row: ListedResource) => row.name || `${w[row.kind]} · ${row.id.slice(0, 8)}`;
function reason(error: unknown): string {
  const code = error instanceof LibraryError ? error.reason : 'unavailable';
  return Object.hasOwn(w.errors, code) ? w.errors[code as keyof typeof w.errors] : w.errors.unavailable;
}

type Props = {
  owner: Member;
  ui: UiStrings;
  sheet: Sheet;
  review: boolean;
  busy: boolean;
  opened?: OpenBoard;
  onOpen: (value?: OpenBoard) => void;
  onPreset: (frames: number, paper: string) => void;
  onWorking: (value: boolean) => void;
};

/** A single account-scoped view of the Worker's library. No optimistically
 * granted quotas, in-memory project cache or automatic mutation retries. */
export function ProjectLibrary({ owner, ui, sheet, review, busy, opened, onOpen, onPreset, onWorking }: Props) {
  const [rows, setRows] = useState<ListedResource[] | null>(null);
  const [projectId, selectProject] = useState(opened?.resource.id ?? '');
  const [folderId, selectFolder] = useState(opened?.resource.folderId ?? '');
  const [presetId, selectPreset] = useState('');
  const [name, setName] = useState(opened?.local.name ?? '');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [working, setWorking] = useState(false);
  const alive = useRef(false), locked = useRef(false), sequence = useRef(0);
  const period = owner.billing?.period;
  const limits = period?.plan.limits;
  const pro = !!limits?.folders && !!limits.presets;
  const projects = rows?.filter(row => row.kind === 'project') ?? [];
  const folders = rows?.filter(row => row.kind === 'folder') ?? [];
  const presets = rows?.filter(row => row.kind === 'preset') ?? [];
  const selected = projects.find(row => row.id === projectId);
  const folder = folders.find(row => row.id === folderId);
  const preset = presets.find(row => row.id === presetId);

  const reload = useCallback(async (member: Member) => {
    const ticket = ++sequence.current;
    try {
      const result = await listResources(member);
      if (!alive.current || ticket !== sequence.current) return;
      setRows(result);
      selectProject(old => result.some(row => row.kind === 'project' && row.id === old) ? old : '');
      selectFolder(old => result.some(row => row.kind === 'folder' && row.id === old) ? old : '');
      selectPreset(old => result.some(row => row.kind === 'preset' && row.id === old) ? old : '');
    } catch (failure) {
      if (!alive.current || ticket !== sequence.current) return;
      setRows(null);
      setError(reason(failure));
      if (failure instanceof LibraryError && failure.reason === 'session_changed') void refreshAccount(true);
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; sequence.current++; };
  }, []);
  useEffect(() => {
    if (!locked.current) void reload(owner);
  }, [owner, reload]);

  if (!period || !limits) return null;
  const full = (key: typeof usageKeys[number]) => period.used[key] >= limits[key];
  const disabled = busy || working || !rows;
  const current = () => {
    if (!alive.current) throw new LibraryError('session_changed');
    return requireAccess(owner);
  };

  async function run(operation: () => Promise<void>) {
    if (locked.current || busy) return;
    locked.current = true;
    sequence.current++;
    setWorking(true); onWorking(true); setMessage(''); setError('');
    try {
      current();
      await operation();
    } catch (failure) {
      if (alive.current) setError(reason(failure));
    } finally {
      // A 409 may be a competing tab, a replay, a quota change or a deleted
      // resource. Only a new server snapshot can decide what is available.
      await refreshAccount(true);
      const latest = accountNow();
      if (alive.current && latest.status === 'signed-in' && latest.epoch === owner.epoch && latest.billing?.period) {
        await reload(latest);
      }
      locked.current = false;
      if (alive.current) { setWorking(false); onWorking(false); }
    }
  }

  async function save(update: boolean) {
    await checkStorage();
    const title = name.trim() || w.project;
    const local: LocalBoard = { name: title, sheet, revision: crypto.randomUUID(), review };
    const destination = pro && folder ? folder.id : null;
    const persist = async () => {
      if (update && opened) {
        const previous = await openLocal(owner, opened.resource);
        if (previous.revision !== opened.local.revision) throw new LibraryError('conflict');
      }
      current();
      const id = update && opened
        ? await mutate(owner, { action: 'update', id: opened.resource.id, frames: sheet.frames, folderId: destination })
        : await mutate(owner, { action: 'save', frames: sheet.frames, folderId: destination });
      await writeLocal(owner, id, title, local, update ? opened?.local.revision : undefined);
      current();
      selectProject(id);
      setMessage(w.saved);
      if (update) onOpen({ epoch: owner.epoch, resource: { id, kind: 'project', frames: sheet.frames, folderId: destination }, local });
    };
    if (update && opened) await withProjectLock(opened.resource.id, persist);
    else await persist();
  }

  async function reopen(row: Resource) {
    const local = await openLocal(owner, row);
    if (local.review !== review) throw new LibraryError('different_editor');
    current();
    if (!window.confirm(w.replace)) return;
    onOpen({ resource: row, local, epoch: owner.epoch });
  }

  async function copy(row: Resource) {
    await withProjectLock(row.id, async () => {
      const local = await openLocal(owner, row);
      current();
      const id = await mutate(owner, { action: 'copy', id: row.id, operationId: crypto.randomUUID() });
      const title = `${local.name.slice(0, 72)} ${w.copySuffix}`;
      await writeLocal(owner, id, title, { ...local, name: title, revision: crypto.randomUUID() });
      current(); selectProject(id); setMessage(w.copied);
    });
  }

  async function exportSaved(row: Resource) {
    await withProjectLock(row.id, async () => {
      const local = await openLocal(owner, row);
      const shots = local.sheet.shots.slice(0, local.sheet.frames);
      // Prepare before spending; never expose the blob until the Worker has
      // accepted this exact project and one-time export operation.
      const { blob } = await compose(local.review ? shots.map(reviewForPrint) : shots, ui, () => {}, local.sheet.paper);
      current();
      await mutate(owner, { action: 'export', id: row.id, operationId: crypto.randomUUID() });
      await refreshAccount(true);
      current();
      if (!await verifyVisitor(owner)) throw new LibraryError('session_changed');
      current();
      const url = URL.createObjectURL(blob);
      try {
        const a = document.createElement('a');
        a.href = url; a.download = `saved-storyboard-${local.sheet.frames}-${local.sheet.paper}.pdf`;
        document.body.append(a); a.click(); a.remove();
      } finally { window.setTimeout(() => URL.revokeObjectURL(url), 1500); }
      setMessage(w.exported);
    });
  }

  async function create(kind: 'folder' | 'preset') {
    if (!pro) throw new LibraryError('upgrade_required');
    await checkStorage();
    const title = name.trim() || w[kind];
    const id = kind === 'folder' ? await mutate(owner, { action: 'folder' }) : await mutate(owner, { action: 'preset', frames: sheet.frames });
    // Presets are layout settings, never a second store for saved boards.
    const local = kind === 'preset' ? { name: title, revision: crypto.randomUUID(), review,
      sheet: { frames: sheet.frames, paper: sheet.paper, shots: Array.from({ length: 6 }, (_, id) => ({ id, note: '' })) } } : undefined;
    await writeLocal(owner, id, title, local);
    current();
    if (kind === 'folder') selectFolder(id); else selectPreset(id);
    setMessage(w.saved);
  }

  async function remove(row: Resource) {
    if (!window.confirm(w.confirmDelete)) return;
    await withProjectLock(row.id, async () => {
      await authorizeOpen(owner, row);
      await mutate(owner, { action: 'delete', id: row.id });
      await writeLocal(owner, row.id, null);
      current(); setMessage(w.deleted);
      if (opened?.resource.id === row.id) onOpen();
    });
  }

  return <details className="project-library" open={opened ? true : undefined} data-clarity-mask="true">
    <summary>{w.library} · {period.plan.tier === 'pro' ? t.pro : t.solo}</summary>
    <div className="library-body">
      <p>{w.localNotice}</p>
      <div className="library-usage">
        <span>{t.framesLimit.replace('{count}', String(limits.framesPerBoard))}</span>
        {usageKeys.map(key => <span key={key}>{t[key]}: {period.used[key]} / {limits[key]}</span>)}
      </div>
      <p>{w.allowance} {new Date(period.allowanceStartMs).toLocaleDateString()}</p>
      <div className="library-controls">
        <button type="button" disabled={working || busy} onClick={() => void run(async () => {})}>{t.refresh}</button>
        <label>{w.name}<input value={name} maxLength={80} autoComplete="off" disabled={working} onChange={e => setName(e.target.value)} /></label>
        {pro && <label>{w.folder}<select value={folderId} disabled={disabled} onChange={e => selectFolder(e.target.value)}>
          <option value="">{w.noFolder}</option>{folders.map(row => <option key={row.id} value={row.id}>{label(row)}</option>)}
        </select></label>}
        <button type="button" disabled={disabled || full('savedProjects')} onClick={() => void run(() => save(false))}>{w.save}</button>
        {opened && <button type="button" disabled={disabled || !projects.some(row => row.id === opened.resource.id)} onClick={() => void run(() => save(true))}>{w.update}</button>}
      </div>
      {full('savedProjects') && <p>{w.slotsFull}</p>}
      <div className="library-controls">
        <label>{w.project}<select value={projectId} disabled={disabled} onChange={e => selectProject(e.target.value)}>
          <option value="">{w.choose}</option>{projects.map(row => {
            const parent = folders.find(item => item.id === row.folderId);
            return <option key={row.id} value={row.id}>{parent ? `${label(parent)} / ` : ''}{label(row)} · {row.frames} {ui.frames}</option>;
          })}
        </select></label>
        <button type="button" disabled={disabled || !selected} onClick={() => selected && void run(() => reopen(selected))}>{w.open}</button>
        <button type="button" disabled={disabled || !selected || full('copiesPerMonth') || full('savedProjects') || (!!selected?.folderId && !pro)} onClick={() => selected && void run(() => copy(selected))}>{w.copy}</button>
        <button type="button" disabled={disabled || !selected || full('usesPerMonth')} onClick={() => selected && void run(() => exportSaved(selected))}>{w.export}</button>
        <button type="button" disabled={disabled || !selected} onClick={() => selected && void run(() => remove(selected))}>{w.deleteProject}</button>
      </div>
      <p>{w.exportNotice}</p>
      {(full('copiesPerMonth') || full('usesPerMonth')) && <p>{w.monthFull}</p>}
      {pro && <div className="library-controls">
        <button type="button" disabled={disabled || full('folders')} onClick={() => void run(() => create('folder'))}>{w.createFolder}</button>
        <button type="button" disabled={disabled || !folder} onClick={() => folder && void run(() => remove(folder))}>{w.deleteFolder}</button>
        <label>{w.preset}<select value={presetId} disabled={disabled} onChange={e => selectPreset(e.target.value)}>
          <option value="">{w.choose}</option>{presets.map(row => <option key={row.id} value={row.id}>{label(row)} · {row.frames} {ui.frames}</option>)}
        </select></label>
        <button type="button" disabled={disabled || full('presets')} onClick={() => void run(() => create('preset'))}>{w.createPreset}</button>
        <button type="button" disabled={disabled || !preset} onClick={() => preset && void run(async () => {
          const local = await openLocal(owner, preset); current(); onPreset(local.sheet.frames, local.sheet.paper);
        })}>{w.apply}</button>
        <button type="button" disabled={disabled || !preset} onClick={() => preset && void run(() => remove(preset))}>{w.deletePreset}</button>
      </div>}
      <p role="status">{working ? t.checking : message}</p>
      {error && <p role="alert">{error}</p>}
    </div>
  </details>;
}
