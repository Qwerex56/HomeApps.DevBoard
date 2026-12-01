import { openToolEnv, list, put, findBoard, resolveRef, entryKey, validation, nowIso, WRITE_BUDGET, FORBIDDEN_BOARD } from './lib.js'

export default async function (args, ctx) {
  const env = await openToolEnv(ctx)
  const found = await findBoard(env, args.board)
  if (found.error) return found
  if (!found.access.canManage) return { ...FORBIDDEN_BOARD }
  const board = JSON.parse(JSON.stringify(found.board))
  const hit = resolveRef(board.tags, args.name, (t) => t.id, (t) => t.name, 'tag')
  if (hit.error) return hit
  const tag = hit.item
  if (tag.builtin) return validation('Built-in tags cannot be deleted (hide them in the board settings).')
  const tagged = (await list(env, 'entries')).filter((d) => d.value.boardId === board.id && d.value.tags.includes(tag.id))
  const now = nowIso()
  const pass = tagged.slice(0, WRITE_BUDGET - 1)
  for (const { value: e, version } of pass) {
    const savedEntry = await put(env, 'entries', entryKey(e), { ...e, tags: e.tags.filter((id) => id !== tag.id), updatedAt: now }, version)
    if (savedEntry?.error) return savedEntry
  }
  if (tagged.length > pass.length)
    return { deleted: false, partial: true, remaining: tagged.length - pass.length, message: 'Part of the entries was cleaned; call tag_delete again to finish.' }
  board.tags = board.tags.filter((t) => t.id !== tag.id)
  board.updatedAt = now
  const saved = await put(env, 'boards', board.id, board, found.doc.version)
  if (saved?.error) return saved
  return { deleted: true, name: tag.name, entries: tagged.length }
}
