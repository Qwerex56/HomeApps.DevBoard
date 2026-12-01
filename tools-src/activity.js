import { openToolEnv, list, visibleBoards, findBoard, parseSince, fitList, nowIso } from './lib.js'

export default async function (args, ctx) {
  const env = await openToolEnv(ctx)
  const now = nowIso()
  const since = parseSince(args.since, Date.parse(now))
  let visible
  if (args.board) {
    const found = await findBoard(env, args.board)
    if (found.error) return found
    visible = [found]
  } else visible = await visibleBoards(env)
  const byId = new Map(visible.map((x) => [x.board.id, x]))
  const items = (await list(env, 'activities'))
    .map((d) => d.value)
    .filter((a) => a.at > since && byId.has(a.boardId))
    .sort((a, b) => a.at.localeCompare(b.at))
    .map((a) => ({
      at: a.at, type: a.type, boardId: a.boardId, boardName: byId.get(a.boardId).board.name, place: env.place, boardRole: byId.get(a.boardId).access.effectiveRole,
      entryId: a.entryId, title: a.title, details: a.details, by: a.by, assistant: a.isAssistant,
    }))
  return fitList({ since, now, count: items.length, items }, 'items')
}
