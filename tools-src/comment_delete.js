import { openToolEnv, list, remove, findBoard, commentKey, canModifyComment, FORBIDDEN_BOARD, FORBIDDEN_COMMENT } from './lib.js'

export default async function (args, ctx) {
  const env = await openToolEnv(ctx)
  const found = await findBoard(env, args.board)
  if (found.error) return found
  if (!found.access.canEdit) return { ...FORBIDDEN_BOARD }
  const doc = (await list(env, 'comments')).find((d) => d.value.boardId === found.board.id && d.value.id === String(args.comment_id).trim())
  if (!doc) return { error: 'not_found', message: `No comment ${args.comment_id} on this board.` }
  if (!canModifyComment(doc.value, found.access, env.me.id, env.isHousehold)) return { ...FORBIDDEN_COMMENT }
  await remove(env, 'comments', commentKey(doc.value))
  return { deleted: true, id: doc.value.id }
}
