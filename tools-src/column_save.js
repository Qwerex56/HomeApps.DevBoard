import { openToolEnv, put, findBoard, findColumn, sortedColumns, validateText, validation, randomHex, nowIso, FORBIDDEN_BOARD } from './lib.js'

export default async function (args, ctx) {
  const problem = validateText(args.name, 'name', 40, true)
  if (problem) return validation(problem)
  const env = await openToolEnv(ctx)
  const found = await findBoard(env, args.board)
  if (found.error) return found
  if (!found.access.canManage) return { ...FORBIDDEN_BOARD }
  const board = JSON.parse(JSON.stringify(found.board))
  let target
  if (args.column_id) {
    const col = findColumn(board, args.column_id)
    if (col.error) return col
    target = col.column
    target.name = String(args.name).trim()
  } else {
    target = { id: randomHex(8), name: String(args.name).trim(), order: board.columns.length }
    board.columns.push(target)
  }
  // Place it: `order` is the 0-based position, otherwise it stays (or goes last when new).
  const others = sortedColumns(board).filter((c) => c.id !== target.id)
  const index = args.order == null ? (args.column_id ? sortedColumns(board).findIndex((c) => c.id === target.id) : others.length) : Math.max(0, Math.min(Number(args.order), others.length))
  others.splice(index, 0, target)
  others.forEach((c, i) => (c.order = i))
  board.columns = others
  if (args.is_entry === true) board.entryColumnId = target.id
  board.updatedAt = nowIso()
  const saved = await put(env, 'boards', board.id, board, found.doc.version)
  if (saved?.error) return saved
  return { saved: true, column: { id: target.id, name: target.name, order: target.order }, entryColumn: board.entryColumnId === target.id }
}
