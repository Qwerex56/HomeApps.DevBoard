import { openToolEnv, list, findBoard, sortedColumns, columnEntries, effectiveMembers } from './lib.js'

export default async function (args, ctx) {
  const env = await openToolEnv(ctx)
  const found = await findBoard(env, args.board)
  if (found.error) return found
  const { board, access } = found
  const entries = (await list(env, 'entries')).map((d) => d.value).filter((e) => e.boardId === board.id)
  const comments = (await list(env, 'comments')).map((d) => d.value).filter((c) => c.boardId === board.id)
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
      author: e.authorName ?? null,
    })),
  }))
  const result = {
    id: board.id,
    name: board.name,
    place: env.place,
    role: access.effectiveRole,
    description: board.description ?? null,
    repo: board.repo ?? null,
    archived: board.archived,
    tags: board.tags.filter((t) => !t.hidden).map((t) => t.name),
    columns,
  }
  if (env.isHousehold) {
    result.ownerName = access.ownerDeparted ? null : ((board.members ?? []).find((m) => m.userId === board.ownerId)?.name ?? null)
    if (access.ownerDeparted) result.ownerNote = 'Bez właściciela (zarządza admin domu)'
    result.members = effectiveMembers(board, env.liveMembers).map((m) => ({ name: m.name, role: m.role, isOwner: !access.ownerDeparted && m.userId === board.ownerId }))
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
