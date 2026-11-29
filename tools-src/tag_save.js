import { put, findBoard, validateText, validation, randomHex, nowIso, MAX_TAG } from './lib.js'

export default async function (args, ctx) {
  const problem = validateText(args.name, 'name', MAX_TAG, true)
  if (problem) return validation(problem)
  if (!/^#[0-9a-f]{6}$/i.test(String(args.color ?? '').trim())) return validation("'color' must be a hex colour like #3b82f6.")
  const found = await findBoard(ctx, args.board)
  if (found.error) return found
  const board = found.board
  const name = String(args.name).trim()
  const color = String(args.color).trim().toLowerCase()
  const tag = board.tags.find((t) => t.name.toLowerCase() === name.toLowerCase())
  if (tag) tag.color = color
  else board.tags.push({ id: `t${randomHex(7)}`, name, color })
  board.updatedAt = nowIso()
  await put(ctx, 'boards', board.id, board, found.doc.version)
  return { saved: true, name, color, created: !tag }
}
