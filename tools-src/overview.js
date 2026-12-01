import { openToolEnv, list, visibleBoards, findBoard, nowIso } from './lib.js'

// "Nowe od JARVIS-a" = what the assistant did in the last 24 hours.
export default async function (args, ctx) {
  const env = await openToolEnv(ctx)
  let scope
  if (args.board) {
    const found = await findBoard(env, args.board)
    if (found.error) return found
    scope = [found]
  } else scope = (await visibleBoards(env)).filter((x) => !x.board.archived)
  const entries = (await list(env, 'entries')).map((d) => d.value)
  const since = new Date(Date.parse(nowIso()) - 86400000).toISOString()
  const activities = (await list(env, 'activities')).map((d) => d.value).filter((a) => a.isAssistant && a.at > since)
  return {
    boards: scope.map(({ board: b, access }) => ({
      id: b.id,
      name: b.name,
      place: env.place,
      target: env.isHousehold ? 'household' : 'user',
      role: access.effectiveRole,
      draft: entries.filter((e) => e.boardId === b.id && e.columnId === b.entryColumnId).length,
      newFromAssistant: activities.filter((a) => a.boardId === b.id).length,
    })),
  }
}
