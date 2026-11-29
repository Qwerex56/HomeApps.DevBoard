import { list, resolveRef, nowIso } from './lib.js'

// "Nowe od JARVIS-a" = what the assistant did in the last 24 hours.
export default async function (args, ctx) {
  const boards = (await list(ctx, 'boards')).map((d) => d.value)
  let scope = boards.filter((b) => !b.archived)
  if (args.board) {
    const found = resolveRef(boards, args.board, (b) => b.id, (b) => b.name, 'board')
    if (found.error) return found
    scope = [found.item]
  }
  const entries = (await list(ctx, 'entries')).map((d) => d.value)
  const since = new Date(Date.parse(nowIso()) - 86400000).toISOString()
  const activities = (await list(ctx, 'activities')).map((d) => d.value).filter((a) => a.isAssistant && a.at > since)
  return {
    boards: scope.map((b) => ({
      id: b.id,
      name: b.name,
      draft: entries.filter((e) => e.boardId === b.id && e.columnId === b.entryColumnId).length,
      newFromAssistant: activities.filter((a) => a.boardId === b.id).length,
    })),
  }
}
