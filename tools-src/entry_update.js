import { put, findBoard, findEntry, resolveTags, parseLinks, validateText, validation, nowIso, MAX_TITLE, MAX_DESCRIPTION } from './lib.js'

export default async function (args, ctx) {
  const problem = (args.title !== undefined ? validateText(args.title, 'title', MAX_TITLE, true) : null) ?? validateText(args.description, 'description', MAX_DESCRIPTION, false)
  if (problem) return validation(problem)
  const found = await findBoard(ctx, args.board)
  if (found.error) return found
  const e = await findEntry(ctx, found.board, args.entry)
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
  await put(ctx, 'entries', `${entry.boardId}_${entry.id}`, entry, e.doc.version)
  return { updated: true, id: entry.id, title: entry.title }
}
