import { list, resolveRef, parseSince, fitList, nowIso } from './lib.js'

export default async function (args, ctx) {
  const now = nowIso()
  const since = parseSince(args.since, Date.parse(now))
  let boardId = null
  if (args.board) {
    const boards = (await list(ctx, 'boards')).map((d) => d.value)
    const found = resolveRef(boards, args.board, (b) => b.id, (b) => b.name, 'board')
    if (found.error) return found
    boardId = found.item.id
  }
  const items = (await list(ctx, 'activities'))
    .map((d) => d.value)
    .filter((a) => a.at > since && (!boardId || a.boardId === boardId))
    .sort((a, b) => a.at.localeCompare(b.at))
    .map((a) => ({ at: a.at, type: a.type, boardId: a.boardId, entryId: a.entryId, title: a.title, details: a.details, by: a.by, assistant: a.isAssistant }))
  return fitList({ since, now, count: items.length, items }, 'items')
}
