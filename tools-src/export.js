import { openToolEnv, list, findBoard, resolveRef, renderMarkdown, pageOf } from './lib.js'

export default async function (args, ctx) {
  const env = await openToolEnv(ctx)
  const found = await findBoard(env, args.board)
  if (found.error) return found
  const board = found.board
  const exclude = []
  for (const ref of String(args.exclude_columns ?? '').split(',').map((x) => x.trim()).filter(Boolean)) {
    const col = resolveRef(board.columns, ref, (c) => c.id, (c) => c.name, 'column')
    if (col.error) return col
    exclude.push(col.item.id)
  }
  const entries = (await list(env, 'entries')).map((d) => d.value).filter((e) => e.boardId === board.id)
  const comments = args.no_comments ? [] : (await list(env, 'comments')).map((d) => d.value).filter((c) => c.boardId === board.id)
  const cache = await list(env, 'link_cache')
  const text = renderMarkdown(board, entries, comments, cache, { excludeColumns: exclude, noComments: !!args.no_comments, groupBy: args.group_by === 'tag' ? 'tag' : 'column' })
  return pageOf(text, args.part ?? 1)
}
