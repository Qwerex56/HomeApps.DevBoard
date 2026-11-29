import { list, findBoard, sortedColumns, columnEntries } from './lib.js'

export default async function (args, ctx) {
  const found = await findBoard(ctx, args.board)
  if (found.error) return found
  const board = found.board
  const entries = (await list(ctx, 'entries')).map((d) => d.value).filter((e) => e.boardId === board.id)
  const comments = (await list(ctx, 'comments')).map((d) => d.value).filter((c) => c.boardId === board.id)
  const tagName = (id) => board.tags.find((t) => t.id === id)?.name ?? id
  const columns = sortedColumns(board).map((c) => ({
    id: c.id,
    name: c.name,
    entry: c.id === board.entryColumnId,
    entries: columnEntries(entries, c.id).map((e) => ({
      id: e.id,
      title: e.title,
      tags: e.tags.map(tagName),
      links: e.links.length,
      comments: comments.filter((x) => x.entryId === e.id).length,
    })),
  }))
  const result = {
    id: board.id,
    name: board.name,
    description: board.description ?? null,
    repo: board.repo ?? null,
    archived: board.archived,
    tags: board.tags.filter((t) => !t.hidden).map((t) => t.name),
    columns,
  }
  // Too big for one answer: leave out the last entries.
  let omitted = 0
  while (JSON.stringify(result).length > 3800) {
    const column = [...columns].reverse().find((c) => c.entries.length)
    if (!column) break
    column.entries.pop()
    omitted++
  }
  if (omitted) result.omitted = omitted
  return result
}
