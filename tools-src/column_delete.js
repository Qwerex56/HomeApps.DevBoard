import { openToolEnv, list, put, findBoard, findColumn, sortedColumns, columnEntries, orderAt, moveEntryDoc, entryKey, personNameOf, assistantActorLabel, validation, nowIso, WRITE_BUDGET, FORBIDDEN_BOARD } from './lib.js'

export default async function (args, ctx) {
  const env = await openToolEnv(ctx)
  const found = await findBoard(env, args.board)
  if (found.error) return found
  if (!found.access.canManage) return { ...FORBIDDEN_BOARD }
  const board = JSON.parse(JSON.stringify(found.board))
  const col = findColumn(board, args.column_id)
  if (col.error) return col
  if (board.columns.length <= 1) return validation('The last column cannot be deleted.')
  const all = (await list(env, 'entries')).filter((d) => d.value.boardId === board.id)
  const inside = columnEntries(all.map((d) => d.value), col.column.id)
  const versionOf = (e) => all.find((d) => d.value.id === e.id)?.version
  const now = nowIso()
  if (inside.length) {
    if (!args.target_column_id) return validation(`The column has ${inside.length} entries: give 'target_column_id' for them.`)
    const to = findColumn(board, args.target_column_id)
    if (to.error) return to
    if (to.column.id === col.column.id) return validation('The target column is the deleted one.')
    const by = assistantActorLabel(await personNameOf(env))
    // Passes: the board document is written last (one write reserved), so a big column takes several calls.
    const pass = inside.slice(0, WRITE_BUDGET - 1)
    let tail = columnEntries(all.map((d) => d.value), to.column.id)
    for (const e of pass) {
      const moved = moveEntryDoc(e, to.column.id, orderAt(tail, tail.length), by, now, env.me.id)
      tail = [...tail, moved]
      const savedEntry = await put(env, 'entries', entryKey(moved), moved, versionOf(e))
      if (savedEntry?.error) return savedEntry
    }
    if (inside.length > pass.length)
      return { deleted: false, partial: true, moved: pass.length, remaining: inside.length - pass.length, message: 'Part of the entries was moved; call column_delete again to finish.' }
  }
  board.columns = sortedColumns(board).filter((c) => c.id !== col.column.id)
  board.columns.forEach((c, i) => (c.order = i))
  if (board.entryColumnId === col.column.id) board.entryColumnId = board.columns[0].id
  board.updatedAt = now
  const saved = await put(env, 'boards', board.id, board, found.doc.version)
  if (saved?.error) return saved
  return { deleted: true, moved: inside.length, entryColumn: board.columns.find((c) => c.id === board.entryColumnId).name }
}
