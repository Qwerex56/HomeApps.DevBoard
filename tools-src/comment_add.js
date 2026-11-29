import { list, put, findBoard, findEntry, createCommentDoc, createActivityDoc, commentKey, validateText, validation, nowIso, authorLabel, settingsOf, MAX_COMMENT, MAX_DOCS } from './lib.js'

// Signed with authorName from settings/config; "JARVIS · w Twoim imieniu" when there is none.
export default async function (args, ctx) {
  const problem = validateText(args.text, 'text', MAX_COMMENT, true)
  if (problem) return validation(problem)
  const found = await findBoard(ctx, args.board)
  if (found.error) return found
  const e = await findEntry(ctx, found.board, args.entry)
  if (e.error) return e
  if ((await list(ctx, 'comments')).length >= MAX_DOCS) return validation('The comment limit (1000) is reached; delete some comments first.')
  const author = authorLabel(await settingsOf(ctx))
  const now = nowIso()
  const comment = createCommentDoc(e.entry, args.text, author, true, now)
  await put(ctx, 'comments', commentKey(comment), comment)
  const a = createActivityDoc('comment_added', found.board, e.entry, comment.text.slice(0, 120), author, true, now)
  await put(ctx, 'activities', a.id, a)
  return { added: true, id: comment.id, author }
}
