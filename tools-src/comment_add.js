import { openToolEnv, list, put, findBoard, findEntry, createCommentDoc, createActivityDoc, commentKey, validateText, validation, nowIso, personNameOf, MAX_COMMENT, MAX_DOCS, FORBIDDEN_BOARD, announce, commentAddedEvent } from './lib.js'

// Signed with the person's name (settings/config, else the household name); "JARVIS · w Twoim imieniu" on an account with none.
export default async function (args, ctx) {
  const problem = validateText(args.text, 'text', MAX_COMMENT, true)
  if (problem) return validation(problem)
  const env = await openToolEnv(ctx)
  const found = await findBoard(env, args.board)
  if (found.error) return found
  if (!found.access.canEdit) return { ...FORBIDDEN_BOARD }
  const e = await findEntry(env, found.board, args.entry)
  if (e.error) return e
  if ((await list(env, 'comments')).length >= MAX_DOCS) return validation('The comment limit (1000) is reached; delete some comments first.')
  const author = await personNameOf(env)
  const now = nowIso()
  const comment = createCommentDoc(e.entry, args.text, author, true, now, env.me.id)
  await put(env, 'comments', commentKey(comment), comment)
  const a = createActivityDoc('comment_added', found.board, e.entry, comment.text.slice(0, 120), author, true, now, env.me.id)
  await put(env, 'activities', a.id, a)
  await announce(ctx, commentAddedEvent(comment))
  return { added: true, id: comment.id, author }
}
