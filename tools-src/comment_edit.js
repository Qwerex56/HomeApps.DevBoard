import { list, put, findBoard, commentKey, validateText, validation, nowIso, MAX_COMMENT } from './lib.js'

export default async function (args, ctx) {
  const problem = validateText(args.text, 'text', MAX_COMMENT, true)
  if (problem) return validation(problem)
  const found = await findBoard(ctx, args.board)
  if (found.error) return found
  const doc = (await list(ctx, 'comments')).find((d) => d.value.boardId === found.board.id && d.value.id === String(args.comment_id).trim())
  if (!doc) return { error: 'not_found', message: `No comment ${args.comment_id} on this board.` }
  await put(ctx, 'comments', commentKey(doc.value), { ...doc.value, text: String(args.text).trim(), updatedAt: nowIso() }, doc.version)
  return { updated: true, id: doc.value.id }
}
