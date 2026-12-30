// Library data is intentionally metadata only: the existing editor promises
// that images and notes stay in the browser. IDs identify local board records;
// no image, note, PDF, account name or client-supplied quota enters D1.
const key = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(value);
const reply = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
const refused = (error, status) => reply({ error }, status);
const changed = result => result.meta?.changes === 1;
const active = `EXISTS (SELECT 1 FROM verified_paid_periods p WHERE p.scope = ? AND p.user_id = ?
  AND p.event_id = ? AND p.start_ms <= ? AND p.end_ms > ?)`;
const fields = {
  save: ['frames', 'folderId'], update: ['id', 'frames', 'folderId'], folder: [], preset: ['frames'],
  open: ['id'], copy: ['id', 'operationId'], export: ['id', 'operationId'], delete: ['id'],
};

async function command(request) {
  if (!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type') ?? '') || !request.body ||
      Number(request.headers.get('Content-Length')) > 2048) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let text = '', size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 2048) { await reader.cancel(); return null; }
    text += decoder.decode(value, { stream: true });
  }
  const body = JSON.parse(text + decoder.decode());
  if (!body || typeof body.action !== 'string' || !Object.hasOwn(fields, body.action)) return null;
  const allowed = fields[body.action];
  if (Object.keys(body).some(name => name !== 'action' && !allowed.includes(name)) ||
      (allowed.includes('id') && !key(body.id)) || (allowed.includes('operationId') && !key(body.operationId)) ||
      (body.folderId != null && !key(body.folderId))) return null;
  return body;
}

export async function library(request, ctx, userId, period, plan, bucket, now) {
  if (!period || !plan) return refused('subscription_required', 403);
  const db = ctx.db, owner = [ctx.key, userId], permit = [...owner, period.event_id, now, now];
  const limits = plan.limits;
  if (request.method === 'GET') {
    const rows = await db.prepare(`SELECT resource_id AS id, kind, frames, folder_id AS folderId, created_ms AS createdAtMs
      FROM subscription_resources WHERE scope = ? AND user_id = ? AND ${active}
      ORDER BY created_ms, resource_id`).bind(...owner, ...permit).all();
    return reply({ resources: rows.results });
  }
  if (request.headers.get('Origin') !== ctx.scope.origin) return refused('forbidden', 403);
  const body = await command(request).catch(() => null);
  if (!body) return refused('invalid_command', 400);
  const { action, id, operationId } = body;
  if (fields[action].includes('frames') && (!Number.isSafeInteger(body.frames) || body.frames < 1 || body.frames > limits.framesPerBoard)) {
    return refused('invalid_frames', 400);
  }
  const folder = body.folderId ?? null;
  if (folder && !limits.folders) return refused('upgrade_required', 403);
  const folderExists = `(? IS NULL OR EXISTS (SELECT 1 FROM subscription_resources f
    WHERE f.scope = ? AND f.user_id = ? AND f.kind = 'folder' AND f.resource_id = ?))`;
  const folderArgs = [folder, ...owner, folder];
  if (action === 'open') {
    const row = await db.prepare(`SELECT resource_id AS id, kind, frames, folder_id AS folderId FROM subscription_resources
      WHERE scope = ? AND user_id = ? AND resource_id = ? AND ${active}`).bind(...owner, id, ...permit).first();
    return row ? reply(row) : refused('not_found', 404);
  }
  if (action === 'delete') {
    const result = await db.prepare(`DELETE FROM subscription_resources WHERE scope = ? AND user_id = ? AND resource_id = ?
      AND ${active} AND NOT EXISTS (SELECT 1 FROM subscription_resources child WHERE child.scope = ? AND child.user_id = ? AND child.folder_id = ?)`)
      .bind(...owner, id, ...permit, ...owner, id).run();
    return changed(result) ? reply({ ok: true }) : refused('missing_or_not_empty', 409);
  }
  if (action === 'update') {
    const result = await db.prepare(`UPDATE subscription_resources SET frames = ?, folder_id = ? WHERE scope = ? AND user_id = ?
      AND kind = 'project' AND resource_id = ? AND ${active} AND ${folderExists}`)
      .bind(body.frames, folder, ...owner, id, ...permit, ...folderArgs).run();
    return changed(result) ? reply({ id }) : refused('not_found', 404);
  }
  if (action === 'export') {
    // Only an existing, owned project can spend a saved-project export. The
    // ordinary local PDF path neither calls this route nor spends this quota.
    const result = await db.prepare(`INSERT INTO subscription_usage(scope,user_id,kind,operation_id,bucket_ms,recorded_ms)
      SELECT ?,?,'use',?,?,? WHERE ${active} AND EXISTS (SELECT 1 FROM subscription_resources
        WHERE scope = ? AND user_id = ? AND resource_id = ? AND kind = 'project' AND frames BETWEEN 1 AND ?)
      AND (SELECT COUNT(*) FROM subscription_usage WHERE scope = ? AND user_id = ? AND kind = 'use' AND bucket_ms = ?) < ?
      ON CONFLICT DO NOTHING`).bind(...owner, operationId, bucket, now, ...permit, ...owner, id, limits.framesPerBoard,
        ...owner, bucket, limits.usesPerMonth).run();
    return changed(result) ? reply({ ok: true, id, operationId }) : refused('missing_replayed_or_limit', 409);
  }
  const resourceId = crypto.randomUUID();
  if (action === 'folder' || action === 'preset') {
    const limit = action === 'folder' ? limits.folders : limits.presets;
    if (!limit) return refused('upgrade_required', 403);
    const result = await db.prepare(`INSERT INTO subscription_resources(scope,user_id,resource_id,kind,frames,created_ms)
      SELECT ?,?,?,?,?,? WHERE ${active} AND (SELECT COUNT(*) FROM subscription_resources
        WHERE scope = ? AND user_id = ? AND kind = ?) < ?`)
      .bind(...owner, resourceId, action, body.frames ?? null, now, ...permit, ...owner, action, limit).run();
    return changed(result) ? reply({ id: resourceId }, 201) : refused('limit', 409);
  }
  const slot = `(SELECT COUNT(*) FROM subscription_usage WHERE scope = ? AND user_id = ? AND kind = 'save') < ?`;
  // AFTER INSERT triggers debit the slot and, for a copy, its monthly quota
  // inside this same statement. There is no read/check/write race or partial
  // copy if either uniqueness constraint fails.
  let result;
  if (action === 'copy') {
    result = await db.prepare(`INSERT INTO subscription_resources(scope,user_id,resource_id,kind,frames,folder_id,created_ms,copy_key,copy_bucket_ms)
      SELECT ?,?,?,'project',s.frames,s.folder_id,?,?,? FROM subscription_resources s
      WHERE s.scope = ? AND s.user_id = ? AND s.resource_id = ? AND s.kind = 'project' AND s.frames BETWEEN 1 AND ?
      AND ${active} AND ${slot} AND (s.folder_id IS NULL OR ? > 0)
      AND (SELECT COUNT(*) FROM subscription_usage WHERE scope = ? AND user_id = ? AND kind = 'copy' AND bucket_ms = ?) < ?
      AND NOT EXISTS (SELECT 1 FROM subscription_usage WHERE scope = ? AND user_id = ? AND kind = 'copy' AND operation_id = ?)`)
      .bind(...owner, resourceId, now, operationId, bucket, ...owner, id, limits.framesPerBoard, ...permit,
        ...owner, limits.savedProjects, limits.folders, ...owner, bucket, limits.copiesPerMonth, ...owner, operationId).run();
  } else {
    result = await db.prepare(`INSERT INTO subscription_resources(scope,user_id,resource_id,kind,frames,folder_id,created_ms)
      SELECT ?,?,?,'project',?,?,? WHERE ${active} AND ${slot} AND ${folderExists}`)
      .bind(...owner, resourceId, body.frames, folder, now, ...permit, ...owner, limits.savedProjects, ...folderArgs).run();
  }
  return changed(result) ? reply({ id: resourceId }, 201) : refused('missing_replayed_or_limit', 409);
}
