import { openToolEnv, list, remove, findBoard, findEntry, commentKey, entryKey, WRITE_BUDGET, FORBIDDEN_BOARD, announce, entryDeletedEvent } from './lib.js'

export default async function (args, ctx) {
  const env = await openToolEnv(ctx)
  const found = await findBoard(env, args.board)
  if (found.error) return found
  if (!found.access.canEdit) return { ...FORBIDDEN_BOARD }
  const e = await findEntry(env, found.board, args.entry)
  if (e.error) return e
  const comments = (await list(env, 'comments')).map((d) => d.value).filter((c) => c.entryId === e.entry.id)
  const pass = comments.slice(0, WRITE_BUDGET - 1)
  for (const c of pass) await remove(env, 'comments', commentKey(c))
  if (comments.length > pass.length)
    return { deleted: false, partial: true, remaining: comments.length - pass.length, message: 'Part of the comments was deleted; call entry_delete again to finish.' }
  await remove(env, 'entries', entryKey(e.entry))
  await announce(ctx, entryDeletedEvent(e.entry))
  return { deleted: true, title: e.entry.title, comments: comments.length }
}
