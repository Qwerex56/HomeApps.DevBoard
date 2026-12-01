import { openToolEnv, list, visibleBoards, findBoard, columnName, fitList } from './lib.js'

export default async function (args, ctx) {
  const query = String(args.query ?? '').trim().toLowerCase()
  if (!query) return { error: 'validation', message: "'query' is required." }
  const env = await openToolEnv(ctx)
  let scope
  if (args.board) {
    const found = await findBoard(env, args.board)
    if (found.error) return found
    scope = [found.board]
  } else scope = (await visibleBoards(env)).map((x) => x.board)
  const tag = args.tag ? String(args.tag).trim().toLowerCase() : ''
  const entries = (await list(env, 'entries')).map((d) => d.value)
  const comments = (await list(env, 'comments')).map((d) => d.value)
  const hits = []
  for (const board of scope) {
    for (const e of entries.filter((x) => x.boardId === board.id)) {
      if (tag && !e.tags.some((id) => id === tag || board.tags.find((t) => t.id === id)?.name.toLowerCase() === tag)) continue
      const inComment = comments.some((c) => c.entryId === e.id && c.text.toLowerCase().includes(query))
      const where = e.title.toLowerCase().includes(query) ? 'title' : (e.description ?? '').toLowerCase().includes(query) ? 'description' : inComment ? 'comment' : null
      if (where) hits.push({ board: board.name, boardId: board.id, place: env.place, id: e.id, title: e.title, author: e.authorName ?? null, column: columnName(board, e.columnId), match: where })
    }
  }
  return fitList({ count: hits.length, results: hits.slice(0, 30) }, 'results')
}
