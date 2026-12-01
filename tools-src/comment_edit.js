import { openToolEnv, list, put, findBoard, commentKey, canModifyComment, validateText, validation, nowIso, MAX_COMMENT, FORBIDDEN_BOARD, FORBIDDEN_COMMENT } from './lib.js'

export default async function (args, ctx) {
  const problem = validateText(args.text, 'text', MAX_COMMENT, true)
  if (problem) return validation(problem)
  const env = await openToolEnv(ctx)
  const found = await findBoard(env, args.board)
  if (found.error) return found
  if (!found.access.canEdit) return { ...FORBIDDEN_BOARD }
  const doc = (await list(env, 'comments')).find((d) => d.value.boardId === found.board.id && d.value.id === String(args.comment_id).trim())
  if (!doc) return { error: 'not_found', message: `No comment ${args.comment_id} on this board.` }
  if (!canModifyComment(doc.value, found.access, env.me.id, env.isHousehold)) return { ...FORBIDDEN_COMMENT }
  const saved = await put(env, 'comments', commentKey(doc.value), { ...doc.value, text: String(args.text).trim(), updatedAt: nowIso() }, doc.version)
  if (saved?.error) return saved
  return { updated: true, id: doc.value.id }
}
