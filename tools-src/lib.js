// Shared domain core: used by the tool scripts (inlined into public/tools/*.js by scripts/build-tools.mjs, because a
// script is a single module in HomeMix's Jint sandbox) and by the web UI (imported). Plain ES2020, no dependencies.

export const MAX_BOARD_NAME = 80
export const MAX_TITLE = 120
export const MAX_DESCRIPTION = 2000
export const MAX_COMMENT = 2000
export const MAX_TAG = 24
export const MAX_LINKS = 10
export const MAX_BATCH = 10
export const MAX_DOCS = 1000
/** Export part size: leaves room for the header under HomeMix's 4000 character answer limit. */
export const CHUNK = 3800
/** Budget for a JSON answer (HomeMix cuts everything at 4000 characters). */
export const ANSWER_BUDGET = 3800
/** A tool run may make 100 ctx calls: stop deleting or moving in bulk well before that. */
export const WRITE_BUDGET = 80
export const FALLBACK_AUTHOR = 'JARVIS · w Twoim imieniu'
export const FORBIDDEN_BOARD = { error: 'forbidden', message: 'Brak uprawnień do tej tablicy.' }
export const FORBIDDEN_GUEST_CREATE = { error: 'forbidden', message: 'Goście nie zakładają tablic.' }
export const FORBIDDEN_COMMENT = { error: 'forbidden', message: 'Brak uprawnień do tej tablicy: edytor nie może zmieniać cudzego komentarza.' }
export const CONFLICT = { error: 'conflict', message: 'Wpis zmienił się w międzyczasie.' }
export const DEFAULT_COLUMNS = ['DRAFT', 'READY', 'WORKING ON', 'DONE']
export const BUILTIN_TAGS = [
  { id: 'pomysl', name: 'pomysł', color: '#f59e0b' },
  { id: 'feature', name: 'feature', color: '#3b82f6' },
  { id: 'bug', name: 'bug', color: '#ef4444' },
  { id: 'dlug-tech', name: 'dług-tech', color: '#8b5cf6' },
  { id: 'pytanie', name: 'pytanie', color: '#06b6d4' },
  { id: 'ui-ux', name: 'ui-ux', color: '#ec4899' },
  { id: 'wydajnosc', name: 'wydajność', color: '#10b981' },
  { id: 'docs', name: 'docs', color: '#64748b' },
  { id: 'research', name: 'research', color: '#14b8a6' },
  { id: 'blokada', name: 'blokada', color: '#dc2626' },
]
export const TAG_PALETTE = ['#ef4444', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6', '#ec4899', '#14b8a6', '#64748b']

export function randomHex(length) {
  let out = ''
  while (out.length < length) out += Math.floor(Math.random() * 16).toString(16)
  return out
}
export const newId = () => randomHex(12)

// ---- SHA-256 (link_cache keys; the server has no crypto, the browser's one is async) ----

const K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01,
  0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc,
  0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08,
  0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]

function utf8Bytes(text) {
  const out = []
  for (const ch of String(text)) {
    const c = ch.codePointAt(0)
    if (c < 0x80) out.push(c)
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63))
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63))
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63))
  }
  return out
}

export function sha256Hex(text) {
  const bytes = utf8Bytes(text)
  const bitLength = bytes.length * 8
  bytes.push(0x80)
  while (bytes.length % 64 !== 56) bytes.push(0)
  const high = Math.floor(bitLength / 0x100000000)
  const low = bitLength >>> 0
  for (const word of [high, low]) bytes.push((word >>> 24) & 255, (word >>> 16) & 255, (word >>> 8) & 255, word & 255)
  const h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]
  const w = new Array(64)
  const rotr = (x, n) => (x >>> n) | (x << (32 - n))
  for (let offset = 0; offset < bytes.length; offset += 64) {
    for (let i = 0; i < 16; i++) {
      const j = offset + i * 4
      w[i] = ((bytes[j] << 24) | (bytes[j + 1] << 16) | (bytes[j + 2] << 8) | bytes[j + 3]) >>> 0
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3)
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10)
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0
    }
    let [a, b, c, d, e, f, g, hh] = h
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0
      hh = g
      g = f
      f = e
      e = (d + t1) >>> 0
      d = c
      c = b
      b = a
      a = (t1 + t2) >>> 0
    }
    const next = [a, b, c, d, e, f, g, hh]
    for (let i = 0; i < 8; i++) h[i] = (h[i] + next[i]) >>> 0
  }
  return h.map((x) => x.toString(16).padStart(8, '0')).join('')
}

// ---- GitHub links ----

const GITHUB = /^https?:\/\/(?:www\.)?github\.com\/([^/\s?#]+)\/([^/\s?#]+)(?:\/(pull|issues|commit)\/([^/\s?#]+))?/i

/** { kind: 'repo'|'pr'|'issue'|'commit', owner, repo, ref, api } for a GitHub address, null for anything else. */
export function parseGithubUrl(url) {
  const m = GITHUB.exec(String(url).trim())
  if (!m) return null
  const owner = m[1]
  const repo = m[2].replace(/\.git$/i, '')
  if (!repo) return null
  const base = `https://api.github.com/repos/${owner}/${repo}`
  if (!m[3]) return { kind: 'repo', owner, repo, ref: null, api: base }
  const ref = m[4]
  if (m[3] === 'commit') return /^[0-9a-f]{7,40}$/i.test(ref) ? { kind: 'commit', owner, repo, ref, api: `${base}/commits/${ref}` } : null
  if (!/^\d+$/.test(ref)) return null
  return m[3] === 'pull'
    ? { kind: 'pr', owner, repo, ref, api: `${base}/pulls/${ref}` }
    : { kind: 'issue', owner, repo, ref, api: `${base}/issues/${ref}` }
}

export const linkKind = (url) => parseGithubUrl(url)?.kind ?? 'link'

/** Links from a string (whitespace or comma separated, or a JSON array), deduplicated, at most MAX_LINKS; keeps the known state of `existing`. */
export function parseLinks(input, existing = []) {
  let urls = []
  if (Array.isArray(input)) urls = input.map((x) => (typeof x === 'string' ? x : x && x.url))
  else if (typeof input === 'string' && input.trim()) {
    const text = input.trim()
    if (text.startsWith('[')) {
      try {
        urls = parseLinks(JSON.parse(text)).map((l) => l.url)
      } catch {
        urls = text.split(/[\s,]+/)
      }
    } else urls = text.split(/[\s,]+/)
  }
  const out = []
  for (const raw of urls) {
    const url = String(raw ?? '').trim()
    if (!/^https?:\/\/\S+$/i.test(url) || out.some((l) => l.url === url)) continue
    const known = existing.find((l) => l.url === url)
    out.push(known ?? { url, kind: linkKind(url) })
  }
  return out.slice(0, MAX_LINKS)
}

/** Links with the last known state from link_cache docs (the server never fetches). */
export function overlayLinks(links, cacheDocs) {
  const byKey = {}
  for (const d of cacheDocs) byKey[d.key] = d.value
  return links.map((l) => {
    const c = byKey[sha256Hex(l.url)]
    return c ? { ...l, kind: c.kind ?? l.kind, state: c.state, summary: c.summary, checkedAt: c.checkedAt } : l
  })
}

const STATE_LABEL = {
  pr: { open: 'PR otwarty', draft: 'PR szkic', merged: 'PR scalony', closed: 'PR zamknięty' },
  issue: { open: 'issue otwarte', closed: 'issue zamknięte' },
}

export function linkLabel(link) {
  if (link.kind === 'commit') return link.summary ? `commit: ${link.summary}` : 'commit'
  if (link.kind === 'repo') return link.summary ? `repo: ${link.summary}` : 'repo'
  if (link.kind === 'link') return 'link'
  const state = STATE_LABEL[link.kind]?.[link.state]
  return state ?? (link.summary === 'niedostępny' ? `${link.kind === 'pr' ? 'PR' : 'issue'} niedostępny` : `${link.kind === 'pr' ? 'PR' : 'issue'}: stan nieznany`)
}

// ---- names, ids, ordering ----

/** Finds one item by id, then by exact name, then by name part (case-insensitive). { item } | { error, message, candidates }. */
export function resolveRef(items, ref, idOf, nameOf, what = 'item') {
  const text = String(ref ?? '').trim()
  const candidates = (list) => list.map((x) => ({ id: idOf(x), name: nameOf(x) }))
  if (!text) return { error: 'not_found', message: `No ${what} given.`, candidates: [] }
  const byId = items.find((x) => idOf(x) === text)
  if (byId) return { item: byId }
  const lower = text.toLowerCase()
  for (const matches of [items.filter((x) => nameOf(x).toLowerCase() === lower), items.filter((x) => nameOf(x).toLowerCase().includes(lower))]) {
    if (matches.length === 1) return { item: matches[0] }
    if (matches.length > 1)
      return { error: 'ambiguous', message: `More than one ${what} matches "${text}"; nothing was changed. Use an id.`, candidates: candidates(matches) }
  }
  return { error: 'not_found', message: `No ${what} matches "${text}".`, candidates: candidates(items).slice(0, 10) }
}

export const byOrder = (a, b) =>
  a.order - b.order || String(b.updatedAt ?? '').localeCompare(String(a.updatedAt ?? '')) || String(a.id).localeCompare(String(b.id))

export const sortedColumns = (board) => [...board.columns].sort(byOrder)

/** Entries of one column, top first. */
export const columnEntries = (entries, columnId) => entries.filter((e) => e.columnId === columnId).sort(byOrder)

/** An order that puts something at `index` (0 = top) among `siblings` (already without the moved one, top first). */
export function orderAt(siblings, index) {
  const i = Math.max(0, Math.min(index, siblings.length))
  if (!siblings.length) return 0
  if (i === 0) return siblings[0].order - 1
  if (i >= siblings.length) return siblings[siblings.length - 1].order + 1
  return (siblings[i - 1].order + siblings[i].order) / 2
}

// ---- documents ----

export function validateText(value, label, max, required) {
  const text = String(value ?? '').trim()
  if (required && !text) return `${label} is required.`
  if (text.length > max) return `${label} is at most ${max} characters.`
  return null
}

export function createBoardDoc(input, now, owner) {
  const columns = DEFAULT_COLUMNS.map((name, order) => ({ id: randomHex(8), name, order }))
  const name = String(input.name).trim()
  const doc = {
    id: newId(),
    name,
    archived: false,
    entryColumnId: columns[0].id,
    columns,
    tags: BUILTIN_TAGS.map((t) => ({ ...t, builtin: true })),
    createdAt: now,
    updatedAt: now,
  }
  if (input.description && String(input.description).trim()) doc.description = String(input.description).trim()
  if (input.repo && String(input.repo).trim()) doc.repo = String(input.repo).trim()
  if (owner) {
    doc.ownerId = owner.id
    doc.members = [{ userId: owner.id, role: 'editor', name: owner.name, avatarUrl: owner.avatarUrl ?? null, addedAt: now }]
  }
  return doc
}

/** Tag ids for names or ids (comma separated string or array): { ids } | { error, message }. */
export function resolveTags(board, input) {
  const names = Array.isArray(input) ? input : String(input ?? '').split(',')
  const ids = []
  for (const raw of names) {
    const text = String(raw).trim()
    if (!text) continue
    const lower = text.toLowerCase()
    const tag = board.tags.find((t) => t.id === text) ?? board.tags.find((t) => t.name.toLowerCase() === lower)
    if (!tag) return { error: 'validation', message: `Unknown tag "${text}" on this board.` }
    if (!ids.includes(tag.id)) ids.push(tag.id)
  }
  return { ids }
}

/** A new entry on top of its column. `siblings` are the column's entries. */
export function createEntryDoc(board, input, siblings, now, author) {
  const columnId = input.columnId ?? board.entryColumnId
  const entry = {
    id: newId(),
    boardId: board.id,
    columnId,
    order: orderAt(siblings, 0),
    title: String(input.title).trim(),
    tags: input.tags ?? [],
    links: input.links ?? [],
    history: [],
    createdAt: now,
    updatedAt: now,
  }
  if (input.description && String(input.description).trim()) entry.description = String(input.description).trim()
  if (author) {
    entry.authorId = author.id
    entry.authorName = author.name
    if (author.assistant) entry.createdByAssistant = true
  }
  return entry
}

export function moveEntryDoc(entry, toColumnId, order, by, now, byUserId) {
  const moved = { ...entry, columnId: toColumnId, order, updatedAt: now }
  if (toColumnId !== entry.columnId)
    moved.history = [...entry.history, { fromColumn: entry.columnId, toColumn: toColumnId, at: now, by, ...(byUserId ? { byUserId } : {}) }]
  return moved
}

export const entryKey = (entry) => `${entry.boardId}_${entry.id}`
export const commentKey = (comment) => `${comment.entryId}_${comment.id}`

export function createCommentDoc(entry, text, authorName, isAssistant, now, authorId) {
  const doc = { id: newId(), boardId: entry.boardId, entryId: entry.id, authorName, isAssistant, text: String(text).trim(), createdAt: now, updatedAt: now }
  if (authorId) doc.authorId = authorId
  return doc
}

/** What the assistant's comments are signed with: the name from settings, or the fallback. */
export const authorLabel = (settings) => (settings && String(settings.authorName ?? '').trim()) || FALLBACK_AUTHOR

/** Display label: "JARVIS · w imieniu Adrian" for an assistant comment, the name for a person. */
export function commentLabel(comment) {
  if (!comment.isAssistant) return comment.authorName
  return comment.authorName === FALLBACK_AUTHOR ? FALLBACK_AUTHOR : `JARVIS · w imieniu ${comment.authorName}`
}

export const activityKey = (now) => `${now.replace(/\D/g, '').slice(0, 14)}_${randomHex(6)}`

export function createActivityDoc(type, board, entry, details, by, isAssistant, now, actorId) {
  const doc = { id: activityKey(now), boardId: board.id, type, entryId: entry.id, title: entry.title, details, by, isAssistant, at: now }
  if (actorId) doc.actorId = actorId
  return doc
}

// ---- events on the HomeApps bus (homemix.json events.publishes) ----
// Members of a household see its events, also those who are not on the board: ids only, never titles, names or texts.

const entryIds = (entry) => ({ boardId: entry.boardId, entryId: entry.id })
export const entryAddedEvent = (entry) => ['entry.added', 'Dodano wpis na tablicy.', { ...entryIds(entry), columnId: entry.columnId }]
export const entryMovedEvent = (entry, fromColumnId) => ['entry.moved', 'Przeniesiono wpis na tablicy.', { ...entryIds(entry), fromColumnId, toColumnId: entry.columnId }]
export const entryUpdatedEvent = (entry) => ['entry.updated', 'Zmieniono wpis na tablicy.', entryIds(entry)]
export const entryDeletedEvent = (entry) => ['entry.deleted', 'Usunięto wpis z tablicy.', entryIds(entry)]
export const commentAddedEvent = (comment) => ['comment.added', 'Dodano komentarz na tablicy.', { boardId: comment.boardId, entryId: comment.entryId, commentId: comment.id, byAssistant: !!comment.isAssistant }]

/** Best effort: the change is already saved, so a refused announcement (limit, consent) does not fail it. */
export async function announce(ctx, [type, summary, data]) {
  try {
    await ctx.events.publish(type, summary, data)
  } catch {}
}

export const columnName = (board, id) => board.columns.find((c) => c.id === id)?.name ?? id

/** The ISO time to read activity from: `since` when valid, else 7 days before `nowMs`. */
export function parseSince(since, nowMs) {
  const t = since ? Date.parse(String(since)) : NaN
  return new Date(Number.isNaN(t) ? nowMs - 7 * 86400000 : t).toISOString()
}

/** A JSON array of at most `max` objects: { items } | { error: 'validation', message }. */
export function parseBatch(text, max) {
  let items
  try {
    items = JSON.parse(text)
  } catch {
    return { error: 'validation', message: "'batch_json' is not valid JSON." }
  }
  if (!Array.isArray(items) || !items.length || items.some((x) => !x || typeof x !== 'object' || Array.isArray(x)))
    return { error: 'validation', message: "'batch_json' must be a non-empty array of objects." }
  if (items.length > max) return { error: 'validation', message: `At most ${max} items in 'batch_json'.` }
  return { items }
}

/** Drops trailing items of result[key] until the JSON fits `budget`; says how many were left out. */
export function fitList(result, key, budget = ANSWER_BUDGET) {
  const list = [...result[key]]
  let out = { ...result, [key]: list }
  let omitted = 0
  while (list.length && JSON.stringify(out).length > budget) {
    list.pop()
    omitted++
    out = { ...result, [key]: list, omitted }
  }
  return out
}

// ---- export ----

/** Markdown for a board; never reads settings, so the GitHub token cannot get in. */
export function renderMarkdown(board, entries, comments, cacheDocs, options = {}) {
  const exclude = options.excludeColumns ?? []
  const lines = [`# ${board.name}`, '']
  if (board.description) lines.push(board.description, '')
  if (board.repo) lines.push(`Repo: ${board.repo}`, '')
  const visible = entries.filter((e) => !exclude.includes(e.columnId)).sort(byOrder)
  const tagName = (id) => board.tags.find((t) => t.id === id)?.name ?? id
  const date = (iso) => (iso ? iso.slice(0, 16).replace('T', ' ') : '')

  const entryLines = (e) => {
    const out = [`### ${e.title}`]
    if (e.authorName) out.push(`Autor: ${e.authorName}`)
    if (options.groupBy === 'tag') out.push(`Kolumna: ${columnName(board, e.columnId)}`)
    if (e.tags.length) out.push(`Tagi: ${e.tags.map(tagName).join(', ')}`)
    if (e.description) out.push('', e.description)
    const links = overlayLinks(e.links, cacheDocs)
    if (links.length) {
      out.push('', 'Linki:')
      for (const l of links) out.push(`- ${l.url} — ${linkLabel(l)}${l.checkedAt ? ` (sprawdzono ${date(l.checkedAt)})` : ''}`)
    }
    const own = options.noComments ? [] : comments.filter((c) => c.entryId === e.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    if (own.length) {
      out.push('', 'Komentarze:')
      for (const c of own) out.push(`- **${commentLabel(c)}** (${date(c.createdAt)}): ${c.text.replace(/\n+/g, ' ')}`)
    }
    out.push('')
    return out
  }

  if (options.groupBy === 'tag') {
    const groups = board.tags.map((t) => ({ title: t.name, items: visible.filter((e) => e.tags.includes(t.id)) }))
    groups.push({ title: 'bez tagu', items: visible.filter((e) => !e.tags.length) })
    for (const g of groups.filter((x) => x.items.length)) {
      lines.push(`## ${g.title}`, '')
      for (const e of g.items) lines.push(...entryLines(e))
    }
  } else {
    for (const col of sortedColumns(board).filter((c) => !exclude.includes(c.id))) {
      lines.push(`## ${col.name}`, '')
      const items = visible.filter((e) => e.columnId === col.id)
      if (!items.length) lines.push('_Brak wpisów._', '')
      for (const e of items) lines.push(...entryLines(e))
    }
  }
  return lines.join('\n').trimEnd() + '\n'
}

/** Splits text into parts of at most `size` characters, on line breaks when it can. */
export function chunkText(text, size = CHUNK) {
  const parts = []
  let current = ''
  const push = (line) => {
    while (line.length > size) {
      if (current) {
        parts.push(current)
        current = ''
      }
      parts.push(line.slice(0, size))
      line = line.slice(size)
    }
    if (current.length + line.length + 1 > size && current) {
      parts.push(current)
      current = ''
    }
    current += (current ? '\n' : '') + line
  }
  for (const line of text.split('\n')) push(line)
  if (current) parts.push(current)
  return parts.length ? parts : ['']
}

/** Part `part` (1-based) of the text with the "Część X/Y" header; an error object for a part out of range. */
export function pageOf(text, part = 1, size = CHUNK) {
  const parts = chunkText(text, size)
  const n = Math.floor(Number(part))
  if (!(n >= 1 && n <= parts.length)) return { error: 'validation', message: `part must be between 1 and ${parts.length}.` }
  const next = n < parts.length ? ` (wywołaj z part=${n + 1}, aby pobrać kolejną)` : ''
  return `Część ${n}/${parts.length}${next}:\n${parts[n - 1]}`
}

// ---- roles ----

const HOUSEHOLD_MANAGERS = ['Admin', 'Owner']
const NO_ACCESS = { effectiveRole: 'viewer', canView: false, canEdit: false, canManage: false, isMember: false, ownerDeparted: false }

/** Board members who are still in the household (everyone when `liveMembers` is unknown); a Guest of the household is a viewer at most. */
export function effectiveMembers(board, liveMembers) {
  const out = []
  for (const m of board.members ?? []) {
    if (!liveMembers) {
      out.push(m)
      continue
    }
    const live = liveMembers.find((l) => l.id === m.userId)
    if (live) out.push(live.role === 'Guest' && m.role !== 'viewer' ? { ...m, role: 'viewer' } : m)
  }
  return out
}

/** The board without members who left the household; a no-op when `liveMembers` is unknown. */
export function pruneDepartedMembers(board, liveMembers) {
  if (!liveMembers || !board.members) return board
  return { ...board, members: board.members.filter((m) => liveMembers.some((l) => l.id === m.userId)) }
}

/** What a person may do on a board: { effectiveRole, canView, canEdit, canManage, isMember, managedAsAdmin?, ownerDeparted }. The same for the UI and the tools. */
export function resolveBoardAccess(board, meId, myHouseholdRole, liveMembers, isHousehold) {
  if (!isHousehold) return { effectiveRole: 'owner', canView: true, canEdit: true, canManage: true, isMember: true, ownerDeparted: false }
  if (!myHouseholdRole) return { ...NO_ACCESS }
  if (myHouseholdRole === 'Guest') {
    if (!(board.members ?? []).some((m) => m.userId === meId)) return { ...NO_ACCESS }
    return { effectiveRole: 'viewer', canView: true, canEdit: false, canManage: false, isMember: true, ownerDeparted: false }
  }
  const active = effectiveMembers(board, liveMembers)
  const ownerActive = !!board.ownerId && (!liveMembers || liveMembers.some((l) => l.id === board.ownerId && l.role !== 'Guest'))
  const ownerDeparted = !ownerActive
  const own = active.find((m) => m.userId === meId)
  if (ownerActive && board.ownerId === meId) return { effectiveRole: 'owner', canView: true, canEdit: true, canManage: true, isMember: true, ownerDeparted }
  if (HOUSEHOLD_MANAGERS.includes(myHouseholdRole))
    return { effectiveRole: own ? own.role : 'admin', canView: true, canEdit: true, canManage: true, isMember: !!own, managedAsAdmin: !own, ownerDeparted }
  if (own) return { effectiveRole: own.role, canView: true, canEdit: own.role === 'editor', canManage: false, isMember: true, ownerDeparted }
  return { ...NO_ACCESS, ownerDeparted }
}

/** A person edits or deletes a comment: anyone on the account; in a household an editor only their own, a manager any. */
export function canModifyComment(comment, access, meId, isHousehold) {
  if (!isHousehold) return true
  return !!access.canEdit && (!!access.canManage || (!!comment.authorId && comment.authorId === meId))
}

/** The person's name: settings, then the household name, then a fallback. */
export const resolvePersonName = (settings, ctxUser, isHousehold) =>
  (settings && String(settings.authorName ?? '').trim()) || String(ctxUser?.name ?? '').trim() || (isHousehold ? 'Domownik' : FALLBACK_AUTHOR)

/** What an assistant's actions are signed with in a history: "JARVIS · w imieniu Ania". */
export const assistantActorLabel = (personName) => (personName === FALLBACK_AUTHOR ? FALLBACK_AUTHOR : `JARVIS · w imieniu ${personName}`)

/** 1-2 capital letters for an avatar. */
export function initialsOf(name) {
  const parts = String(name ?? '').trim().split(/\s+/).filter(Boolean)
  return parts.slice(0, 2).map((p) => p[0].toUpperCase()).join('')
}

// ---- helpers for tool scripts (ctx is the HomeMix tool context) ----

export const listIn = (ctx, collection, scope) => ctx.data.list(collection, scope)
export const getIn = (ctx, collection, key, scope) => ctx.data.get(collection, key, scope)
export async function putIn(ctx, collection, key, value, scope, version) {
  try {
    return await ctx.data.put(collection, key, value, version == null ? { scope } : { scope, version })
  } catch (e) {
    if (e && (e.code === 'homemix.conflict' || e.code === 'homemix.document_conflict')) return { ...CONFLICT }
    throw e
  }
}
export const removeIn = (ctx, collection, key, scope) => ctx.data.delete(collection, key, { scope })

/** Where the tool runs and who runs it: the account or a household, the person's role there and, for Member and above, the household's people. */
export async function openToolEnv(ctx) {
  const info = await ctx.context()
  const isHousehold = info.installation.target === 'Household'
  const myHouseholdRole = isHousehold ? (info.household?.myRole ?? null) : null
  const liveMembers = isHousehold && myHouseholdRole && myHouseholdRole !== 'Guest' ? await ctx.members() : null
  return {
    ctx,
    isHousehold,
    boardScope: isHousehold ? 'household' : 'user',
    myHouseholdRole,
    me: info.user,
    liveMembers,
    place: isHousehold ? `dom ${info.household.name}` : 'moje konto',
  }
}

export const list = (env, collection) => listIn(env.ctx, collection, env.boardScope)
export const get = (env, collection, key) => getIn(env.ctx, collection, key, env.boardScope)
export const put = (env, collection, key, value, version) => putIn(env.ctx, collection, key, value, env.boardScope, version)
export const remove = (env, collection, key) => removeIn(env.ctx, collection, key, env.boardScope)

export const accessOf = (env, board) => resolveBoardAccess(board, env.me.id, env.myHouseholdRole, env.liveMembers, env.isHousehold)

/** The boards the person may see: [{ board, doc, access }]. */
export async function visibleBoards(env) {
  const docs = await list(env, 'boards')
  return docs.map((doc) => ({ board: doc.value, doc, access: accessOf(env, doc.value) })).filter((x) => x.access.canView)
}

/** The board a tool names, among those the person can see: { board, doc, access } or the error object to return. */
export async function findBoard(env, ref) {
  const visible = await visibleBoards(env)
  const found = resolveRef(visible, ref, (x) => x.board.id, (x) => x.board.name, 'board')
  if (found.error) return { error: found.error, message: found.message, place: env.place, candidates: found.candidates }
  return found.item
}

/** The entry of a board a tool names: { entry, doc, docs } (docs: every entry doc of the board) or an error object. */
export async function findEntry(env, board, ref) {
  const docs = (await list(env, 'entries')).filter((d) => d.value.boardId === board.id)
  const found = resolveRef(docs, ref, (d) => d.value.id, (d) => d.value.title, 'entry')
  if (found.error) return { error: found.error, message: found.message, candidates: found.candidates }
  return { entry: found.item.value, doc: found.item, docs }
}

export function findColumn(board, ref) {
  const found = resolveRef(board.columns, ref, (c) => c.id, (c) => c.name, 'column')
  return found.error ? { error: found.error, message: found.message, candidates: found.candidates } : { column: found.item }
}

/** The person's private settings: always the account's `user` scope, never the household's. */
export async function settingsOf(env) {
  return (await getIn(env.ctx, 'settings', 'config', 'user'))?.value ?? { pushNotifications: true }
}

export const personNameOf = async (env) => resolvePersonName(await settingsOf(env), env.me, env.isHousehold)
export const authorOf = (env, name) => ({ id: env.me.id, name, assistant: true })

export const nowIso = () => new Date().toISOString()
export const validation = (message) => ({ error: 'validation', message })
export const brief = (e, board) => ({ id: e.id, title: e.title, column: columnName(board, e.columnId), tags: e.tags, links: e.links.length })
