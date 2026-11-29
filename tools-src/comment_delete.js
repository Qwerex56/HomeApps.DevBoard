import { list, remove, findBoard, commentKey } from './lib.js'

export default async function (args, ctx) {
  const found = await findBoard(ctx, args.board)
  if (found.error) return found
  const doc = (await list(ctx, 'comments')).find((d) => d.value.boardId === found.board.id && d.value.id === String(args.comment_id).trim())
  if (!doc) return { error: 'not_found', message: `No comment ${args.comment_id} on this board.` }
  await remove(ctx, 'comments', commentKey(doc.value))
  return { deleted: true, id: doc.value.id }
}
