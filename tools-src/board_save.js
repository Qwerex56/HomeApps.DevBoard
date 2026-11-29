import { list, put, findBoard, createBoardDoc, validateText, validation, nowIso, MAX_BOARD_NAME, MAX_DOCS } from './lib.js'

export default async function (args, ctx) {
  const problem = validateText(args.name, 'name', MAX_BOARD_NAME, true) ?? validateText(args.description, 'description', 2000, false)
  if (problem) return validation(problem)
  const now = nowIso()
  if (!args.board) {
    if ((await list(ctx, 'boards')).length >= MAX_DOCS) return validation('Too many boards.')
    const board = createBoardDoc(args, now)
    await put(ctx, 'boards', board.id, board)
    return { created: true, id: board.id, name: board.name, columns: board.columns.map((c) => c.name) }
  }
  const found = await findBoard(ctx, args.board)
  if (found.error) return found
  const board = { ...found.board, name: String(args.name).trim(), updatedAt: now }
  if (args.description !== undefined) board.description = String(args.description).trim() || undefined
  if (args.repo !== undefined) board.repo = String(args.repo).trim() || undefined
  await put(ctx, 'boards', board.id, board, found.doc.version)
  return { updated: true, id: board.id, name: board.name }
}
