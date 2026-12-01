import { openToolEnv, list, findBoard, findEntry, overlayLinks, columnName, fitList, commentLabel } from './lib.js'

// Link state comes from link_cache only (the browser fills it); nothing is fetched here.
export default async function (args, ctx) {
  const env = await openToolEnv(ctx)
  const found = await findBoard(env, args.board)
  if (found.error) return found
  const { board, access } = found
  const e = await findEntry(env, board, args.entry)
  if (e.error) return e
  const entry = e.entry
  const cache = await list(env, 'link_cache')
  const comments = (await list(env, 'comments'))
    .map((d) => d.value)
    .filter((c) => c.entryId === entry.id)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((c) => ({ id: c.id, author: commentLabel(c), assistant: c.isAssistant, at: c.createdAt, text: c.text }))
  const result = {
    id: entry.id,
    board: board.name,
    place: env.place,
    role: access.effectiveRole,
    title: entry.title,
    author: entry.authorName ?? null,
    column: columnName(board, entry.columnId),
    description: entry.description ?? null,
    tags: entry.tags.map((id) => board.tags.find((t) => t.id === id)?.name ?? id),
    links: overlayLinks(entry.links.slice(0, 5), cache).map((l) => ({ url: l.url, kind: l.kind, state: l.state ?? null, summary: l.summary ?? null, checkedAt: l.checkedAt ?? null })),
    history: entry.history.map((h) => ({ from: columnName(board, h.fromColumn), to: columnName(board, h.toColumn), at: h.at, by: h.by })),
    comments,
    updatedAt: entry.updatedAt,
  }
  return fitList(result, 'comments')
}
