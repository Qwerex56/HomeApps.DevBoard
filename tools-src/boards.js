import { list, fitList } from './lib.js'

export default async function (args, ctx) {
  const boards = (await list(ctx, 'boards')).map((d) => d.value)
  const entries = (await list(ctx, 'entries')).map((d) => d.value)
  const items = boards.map((b) => ({
    id: b.id,
    name: b.name,
    repo: b.repo ?? null,
    archived: b.archived,
    entries: entries.filter((e) => e.boardId === b.id).length,
  }))
  return fitList({ boards: items }, 'boards')
}
