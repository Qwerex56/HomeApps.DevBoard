import { list, remove, findBoard, findEntry, commentKey, entryKey, validation, WRITE_BUDGET } from './lib.js'

export default async function (args, ctx) {
  const found = await findBoard(ctx, args.board)
  if (found.error) return found
  const e = await findEntry(ctx, found.board, args.entry)
  if (e.error) return e
  const comments = (await list(ctx, 'comments')).map((d) => d.value).filter((c) => c.entryId === e.entry.id)
  if (comments.length > WRITE_BUDGET) return validation('Too many comments to delete in one call.')
  for (const c of comments) await remove(ctx, 'comments', commentKey(c))
  await remove(ctx, 'entries', entryKey(e.entry))
  return { deleted: true, title: e.entry.title, comments: comments.length }
}
