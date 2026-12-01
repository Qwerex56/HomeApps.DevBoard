import { openToolEnv, list, put, findBoard, createBoardDoc, pruneDepartedMembers, validateText, validation, nowIso, MAX_BOARD_NAME, MAX_DOCS, FORBIDDEN_BOARD, FORBIDDEN_GUEST_CREATE } from './lib.js'

export default async function (args, ctx) {
  const problem = validateText(args.name, 'name', MAX_BOARD_NAME, true) ?? validateText(args.description, 'description', 2000, false)
  if (problem) return validation(problem)
  const env = await openToolEnv(ctx)
  const now = nowIso()
  if (!args.board) {
    if (env.isHousehold && (!env.myHouseholdRole || env.myHouseholdRole === 'Guest')) return { ...FORBIDDEN_GUEST_CREATE }
    if ((await list(env, 'boards')).length >= MAX_DOCS) return validation('Too many boards.')
    const me = env.liveMembers?.find((m) => m.id === env.me.id)
    const owner = env.isHousehold ? { id: env.me.id, name: me?.name || env.me.name || 'Domownik', avatarUrl: me?.avatarUrl ?? null } : undefined
    const board = createBoardDoc(args, now, owner)
    await put(env, 'boards', board.id, board)
    return { created: true, id: board.id, name: board.name, place: env.place, columns: board.columns.map((c) => c.name) }
  }
  const found = await findBoard(env, args.board)
  if (found.error) return found
  if (!found.access.canManage) return { ...FORBIDDEN_BOARD }
  const board = pruneDepartedMembers({ ...found.board, name: String(args.name).trim(), updatedAt: now }, env.liveMembers)
  if (args.description !== undefined) board.description = String(args.description).trim() || undefined
  if (args.repo !== undefined) board.repo = String(args.repo).trim() || undefined
  const saved = await put(env, 'boards', board.id, board, found.doc.version)
  if (saved?.error) return saved
  return { updated: true, id: board.id, name: board.name }
}
