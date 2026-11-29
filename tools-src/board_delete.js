import { list, remove, findBoard, entryKey, commentKey, WRITE_BUDGET } from './lib.js'

// Deletes in passes of WRITE_BUDGET documents (a run may make 100 ctx calls); the board goes last.
export default async function (args, ctx) {
  const found = await findBoard(ctx, args.board)
  if (found.error) return found
  const board = found.board
  if (String(args.confirm_name ?? '').trim() !== board.name)
    return { error: 'confirmation', message: `'confirm_name' must equal the board's name exactly ("${board.name}"). Nothing was deleted.` }
  const comments = (await list(ctx, 'comments')).map((d) => d.value).filter((c) => c.boardId === board.id)
  const entries = (await list(ctx, 'entries')).map((d) => d.value).filter((e) => e.boardId === board.id)
  const jobs = [...comments.map((c) => ['comments', commentKey(c)]), ...entries.map((e) => ['entries', entryKey(e)])]
  const batch = jobs.slice(0, WRITE_BUDGET)
  for (const [collection, key] of batch) await remove(ctx, collection, key)
  if (jobs.length > batch.length)
    return { deleted: false, partial: true, remaining: jobs.length - batch.length, message: 'Part of the board was deleted; call board_delete again to finish.' }
  await remove(ctx, 'boards', board.id)
  return { deleted: true, name: board.name, entries: entries.length, comments: comments.length }
}
