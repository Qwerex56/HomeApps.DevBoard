import { openToolEnv, visibleBoards, list, fitList } from './lib.js'

export default async function (args, ctx) {
  const env = await openToolEnv(ctx)
  const boards = await visibleBoards(env)
  const entries = (await list(env, 'entries')).map((d) => d.value)
  const items = boards.map(({ board: b, access }) => ({
    id: b.id,
    name: b.name,
    repo: b.repo ?? null,
    archived: b.archived,
    entries: entries.filter((e) => e.boardId === b.id).length,
    place: env.place,
    target: env.isHousehold ? 'household' : 'user',
    role: access.effectiveRole,
    managedAsAdmin: !!access.managedAsAdmin,
  }))
  return fitList({ boards: items }, 'boards')
}
