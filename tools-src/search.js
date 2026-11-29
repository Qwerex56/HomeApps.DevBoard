import { list, resolveRef, columnName, fitList } from './lib.js'

export default async function (args, ctx) {
  const query = String(args.query ?? '').trim().toLowerCase()
  if (!query) return { error: 'validation', message: "'query' is required." }
  const boards = (await list(ctx, 'boards')).map((d) => d.value)
  let scope = boards
  if (args.board) {
    const found = resolveRef(boards, args.board, (b) => b.id, (b) => b.name, 'board')
    if (found.error) return found
    scope = [found.item]
  }
  const tag = args.tag ? String(args.tag).trim().toLowerCase() : ''
  const entries = (await list(ctx, 'entries')).map((d) => d.value)
  const comments = (await list(ctx, 'comments')).map((d) => d.value)
  const hits = []
  for (const board of scope) {
    for (const e of entries.filter((x) => x.boardId === board.id)) {
      if (tag && !e.tags.some((id) => id === tag || board.tags.find((t) => t.id === id)?.name.toLowerCase() === tag)) continue
      const inComment = comments.some((c) => c.entryId === e.id && c.text.toLowerCase().includes(query))
      const where = e.title.toLowerCase().includes(query) ? 'title' : (e.description ?? '').toLowerCase().includes(query) ? 'description' : inComment ? 'comment' : null
      if (where) hits.push({ board: board.name, boardId: board.id, id: e.id, title: e.title, column: columnName(board, e.columnId), match: where })
    }
  }
  return fitList({ count: hits.length, results: hits.slice(0, 30) }, 'results')
}
