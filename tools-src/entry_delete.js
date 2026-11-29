import { list, remove, findBoard, findEntry, commentKey, entryKey, WRITE_BUDGET } from './lib.js'

export default async function (args, ctx) {
  const found = await findBoard(ctx, args.board)
  if (found.error) return found
  const e = await findEntry(ctx, found.board, args.entry)
  if (e.error) return e
  const comments = (await list(ctx, 'comments')).map((d) => d.value).filter((c) => c.entryId === e.entry.id)
  const pass = comments.slice(0, WRITE_BUDGET - 1)
  for (const c of pass) await remove(ctx, 'comments', commentKey(c))
  if (comments.length > pass.length)
    return { deleted: false, partial: true, remaining: comments.length - pass.length, message: 'Part of the comments was deleted; call entry_delete again to finish.' }
  await remove(ctx, 'entries', entryKey(e.entry))
  return { deleted: true, title: e.entry.title, comments: comments.length }
}
