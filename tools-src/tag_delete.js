import { list, put, findBoard, resolveRef, entryKey, validation, nowIso, WRITE_BUDGET } from './lib.js'

export default async function (args, ctx) {
  const found = await findBoard(ctx, args.board)
  if (found.error) return found
  const board = found.board
  const hit = resolveRef(board.tags, args.name, (t) => t.id, (t) => t.name, 'tag')
  if (hit.error) return hit
  const tag = hit.item
  if (tag.builtin) return validation('Built-in tags cannot be deleted (hide them in the board settings).')
  const tagged = (await list(ctx, 'entries')).map((d) => d.value).filter((e) => e.boardId === board.id && e.tags.includes(tag.id))
  if (tagged.length > WRITE_BUDGET) return validation('Too many entries carry this tag to delete it in one call.')
  const now = nowIso()
  for (const e of tagged) await put(ctx, 'entries', entryKey(e), { ...e, tags: e.tags.filter((id) => id !== tag.id), updatedAt: now })
  board.tags = board.tags.filter((t) => t.id !== tag.id)
  board.updatedAt = now
  await put(ctx, 'boards', board.id, board, found.doc.version)
  return { deleted: true, name: tag.name, entries: tagged.length }
}
