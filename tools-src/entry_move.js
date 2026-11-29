import { list, put, findBoard, findColumn, resolveRef, columnEntries, orderAt, moveEntryDoc, createActivityDoc, columnName, parseBatch, validation, nowIso, authorLabel, settingsOf, entryKey, MAX_BATCH } from './lib.js'

// One entry ('entry' + 'target_column') or up to 10 in 'batch_json': [{ entry, target_column, target_order? }]. target_order is the 0-based place in the column, default the top.
export default async function (args, ctx) {
  let moves
  if (args.batch_json) {
    const batch = parseBatch(args.batch_json, MAX_BATCH)
    if (batch.error) return batch
    if (batch.items.some((m) => !m.entry || !m.target_column)) return validation("Every item of 'batch_json' needs 'entry' and 'target_column'.")
    moves = batch.items
  } else if (args.entry && args.target_column) moves = [{ entry: args.entry, target_column: args.target_column, target_order: args.target_order }]
  else return validation("Either 'entry' with 'target_column' or 'batch_json' must be provided")
  const found = await findBoard(ctx, args.board)
  if (found.error) return found
  const board = found.board
  const docs = (await list(ctx, 'entries')).filter((d) => d.value.boardId === board.id)
  const versions = new Map(docs.map((d) => [d.value.id, d.version]))
  let entries = docs.map((d) => d.value)
  const by = authorLabel(await settingsOf(ctx))
  const now = nowIso()
  const plan = []
  for (const m of moves) {
    const target = findColumn(board, m.target_column)
    if (target.error) return target
    const hit = resolveRef(entries, m.entry, (e) => e.id, (e) => e.title, 'entry')
    if (hit.error) return hit
    plan.push({ entry: hit.item, column: target.column, index: m.target_order == null ? 0 : Number(m.target_order) })
  }
  const moved = []
  for (const step of plan) {
    const current = entries.find((e) => e.id === step.entry.id)
    const siblings = columnEntries(entries, step.column.id).filter((e) => e.id !== current.id)
    const next = moveEntryDoc(current, step.column.id, orderAt(siblings, step.index), by, now)
    entries = entries.map((e) => (e.id === next.id ? next : e))
    const saved = await put(ctx, 'entries', entryKey(next), next, versions.get(next.id))
    if (saved && saved.version != null) versions.set(next.id, saved.version)
    else versions.delete(next.id)
    if (next.columnId !== current.columnId) {
      const a = createActivityDoc('entry_moved', board, next, `${columnName(board, current.columnId)} -> ${step.column.name}`, by, true, now)
      await put(ctx, 'activities', a.id, a)
    }
    moved.push({ id: next.id, title: next.title, column: step.column.name })
  }
  return { moved: moved.length, entries: moved }
}
