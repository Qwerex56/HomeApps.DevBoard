import { openToolEnv, put, findBoard, findEntry, resolveTags, parseLinks, validateText, validation, nowIso, MAX_TITLE, MAX_DESCRIPTION, FORBIDDEN_BOARD, announce, entryUpdatedEvent } from './lib.js'

export default async function (args, ctx) {
  const problem = (args.title !== undefined ? validateText(args.title, 'title', MAX_TITLE, true) : null) ?? validateText(args.description, 'description', MAX_DESCRIPTION, false)
  if (problem) return validation(problem)
  const env = await openToolEnv(ctx)
  const found = await findBoard(env, args.board)
  if (found.error) return found
  if (!found.access.canEdit) return { ...FORBIDDEN_BOARD }
  const e = await findEntry(env, found.board, args.entry)
  if (e.error) return e
  const entry = { ...e.entry, updatedAt: nowIso() }
  if (args.title !== undefined) entry.title = String(args.title).trim()
  if (args.description !== undefined) entry.description = String(args.description).trim() || undefined
  if (args.tags !== undefined) {
    const tags = resolveTags(found.board, args.tags)
    if (tags.error) return tags
    entry.tags = tags.ids
  }
  if (args.links !== undefined) entry.links = parseLinks(args.links, entry.links)
  const saved = await put(env, 'entries', `${entry.boardId}_${entry.id}`, entry, e.doc.version)
  if (saved?.error) return saved
  await announce(ctx, entryUpdatedEvent(entry))
  return { updated: true, id: entry.id, title: entry.title }
}
