import { openToolEnv, list, remove, findBoard, entryKey, commentKey, WRITE_BUDGET, FORBIDDEN_BOARD } from './lib.js'

// Deletes in passes of WRITE_BUDGET documents (a run may make 100 ctx calls); the board goes last.
export default async function (args, ctx) {
  const env = await openToolEnv(ctx)
  const found = await findBoard(env, args.board)
  if (found.error) return found
  if (!found.access.canManage) return { ...FORBIDDEN_BOARD }
  const board = found.board
  if (String(args.confirm_name ?? '').trim() !== board.name)
    return { error: 'confirmation', message: `'confirm_name' must equal the board's name exactly ("${board.name}"). Nothing was deleted.` }
  const comments = (await list(env, 'comments')).map((d) => d.value).filter((c) => c.boardId === board.id)
  const entries = (await list(env, 'entries')).map((d) => d.value).filter((e) => e.boardId === board.id)
  const activities = (await list(env, 'activities')).map((d) => d.value).filter((a) => a.boardId === board.id)
  const jobs = [...comments.map((c) => ['comments', commentKey(c)]), ...entries.map((e) => ['entries', entryKey(e)]), ...activities.map((a) => ['activities', a.id])]
  const batch = jobs.slice(0, WRITE_BUDGET)
  for (const [collection, key] of batch) await remove(env, collection, key)
  if (jobs.length > batch.length)
    return { deleted: false, partial: true, remaining: jobs.length - batch.length, message: 'Part of the board was deleted; call board_delete again to finish.' }
  await remove(env, 'boards', board.id)
  return { deleted: true, name: board.name, entries: entries.length, comments: comments.length }
}
