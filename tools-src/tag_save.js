import { openToolEnv, put, findBoard, validateText, validation, randomHex, nowIso, MAX_TAG, FORBIDDEN_BOARD } from './lib.js'

export default async function (args, ctx) {
  const problem = validateText(args.name, 'name', MAX_TAG, true)
  if (problem) return validation(problem)
  if (!/^#[0-9a-f]{6}$/i.test(String(args.color ?? '').trim())) return validation("'color' must be a hex colour like #3b82f6.")
  const env = await openToolEnv(ctx)
  const found = await findBoard(env, args.board)
  if (found.error) return found
  if (!found.access.canManage) return { ...FORBIDDEN_BOARD }
  const board = JSON.parse(JSON.stringify(found.board))
  const name = String(args.name).trim()
  const color = String(args.color).trim().toLowerCase()
  const tag = board.tags.find((t) => t.name.toLowerCase() === name.toLowerCase())
  if (tag) tag.color = color
  else board.tags.push({ id: `t${randomHex(7)}`, name, color })
  board.updatedAt = nowIso()
  const saved = await put(env, 'boards', board.id, board, found.doc.version)
  if (saved?.error) return saved
  return { saved: true, name, color, created: !tag }
}
