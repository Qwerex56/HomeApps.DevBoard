import { openToolEnv, list, put, findBoard, columnEntries, createEntryDoc, createActivityDoc, resolveTags, parseLinks, parseBatch, validateText, validation, nowIso, personNameOf, authorOf, MAX_BATCH, MAX_DOCS, MAX_TITLE, MAX_DESCRIPTION, FORBIDDEN_BOARD, announce, entryAddedEvent } from './lib.js'

// One entry (title, ...) or up to 10 in 'batch_json': [{ title, description?, tags?, links? }]. They land on top of the entry column.
export default async function (args, ctx) {
  let inputs
  if (args.batch_json) {
    const batch = parseBatch(args.batch_json, MAX_BATCH)
    if (batch.error) return batch
    inputs = batch.items
  } else if (args.title) inputs = [args]
  else return validation("Either 'title' or 'batch_json' must be provided")
  for (let i = 0; i < inputs.length; i++) {
    const input = inputs[i]
    const problem = validateText(input.title, 'title', MAX_TITLE, true) ?? validateText(input.description, 'description', MAX_DESCRIPTION, false)
    if (problem) return validation(`Item ${i + 1}: ${problem}`)
  }
  const env = await openToolEnv(ctx)
  const found = await findBoard(env, args.board)
  if (found.error) return found
  if (!found.access.canEdit) return { ...FORBIDDEN_BOARD }
  const board = found.board
  const all = (await list(env, 'entries')).map((d) => d.value)
  if (all.length + inputs.length > MAX_DOCS) return validation('The entry limit (1000) would be exceeded.')
  const resolved = []
  for (let i = 0; i < inputs.length; i++) {
    const tags = resolveTags(board, inputs[i].tags)
    if (tags.error) return validation(`Item ${i + 1}: ${tags.message}`)
    resolved.push(tags.ids)
  }
  const by = await personNameOf(env)
  const now = nowIso()
  let siblings = columnEntries(all.filter((e) => e.boardId === board.id), board.entryColumnId)
  const created = []
  for (let i = 0; i < inputs.length; i++) {
    const input = inputs[i]
    const entry = createEntryDoc(board, { title: input.title, description: input.description, tags: resolved[i], links: parseLinks(input.links) }, siblings, now, authorOf(env, by))
    siblings = [entry, ...siblings]
    await put(env, 'entries', `${board.id}_${entry.id}`, entry)
    const activity = createActivityDoc('entry_created', board, entry, 'Dodano wpis', by, true, now, env.me.id)
    await put(env, 'activities', activity.id, activity)
    await announce(ctx, entryAddedEvent(entry))
    created.push({ id: entry.id, title: entry.title })
  }
  return { created: created.length, entries: created }
}
