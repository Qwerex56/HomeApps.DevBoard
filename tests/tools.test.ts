import { describe, expect, it } from 'vitest'
import { FALLBACK_AUTHOR, createBoardDoc, sha256Hex } from '../tools-src/lib.js'
import { makeCtx, tool } from './ctx'

const NOW = '2026-11-29T10:00:00.000Z'
const board = createBoardDoc({ name: 'Projekt A' }, NOW)
const other = createBoardDoc({ name: 'Projekt B' }, NOW)
const [draft, ready] = board.columns

function world(extra: Record<string, Record<string, unknown>> = {}) {
  return makeCtx({ boards: { [board.id]: board, [other.id]: other }, ...extra })
}
const entry = (id: string, columnId: string, order: number, title = id) => ({
  id, boardId: board.id, columnId, order, title, tags: [], links: [], history: [], createdAt: NOW, updatedAt: NOW,
})

describe('entry_add', () => {
  it('adds one entry on top of the entry column and logs an activity', async () => {
    const { ctx, values } = world({ entries: { [`${board.id}_old`]: entry('old', draft.id, 0) } })
    const res = await (await tool('entry_add'))({ board: 'Projekt A', title: 'Nowy', tags: 'bug', links: 'https://github.com/o/r/pull/1' }, ctx)
    expect(res.created).toBe(1)
    const added = values('entries').find((e: any) => e.title === 'Nowy')
    expect(added.columnId).toBe(draft.id)
    expect(added.order).toBeLessThan(0)
    expect(added.tags).toEqual(['bug'])
    expect(added.links[0].kind).toBe('pr')
    const [activity] = values('activities') as any[]
    expect(activity).toMatchObject({ type: 'entry_created', isAssistant: true, title: 'Nowy' })
  })
  it('adds a batch of up to 10 in one call', async () => {
    const { ctx, values } = world()
    const batch = JSON.stringify(Array.from({ length: 10 }, (_, i) => ({ title: `T${i}` })))
    expect((await (await tool('entry_add'))({ board: board.id, batch_json: batch }, ctx)).created).toBe(10)
    expect(values('entries')).toHaveLength(10)
    expect(values('activities')).toHaveLength(10)
  })
  it('rejects neither title nor batch, and more than 10', async () => {
    const { ctx, values } = world()
    const add = await tool('entry_add')
    expect(await add({ board: board.id }, ctx)).toEqual({ error: 'validation', message: "Either 'title' or 'batch_json' must be provided" })
    const eleven = JSON.stringify(Array.from({ length: 11 }, (_, i) => ({ title: `T${i}` })))
    expect((await add({ board: board.id, batch_json: eleven }, ctx)).error).toBe('validation')
    expect(values('entries')).toHaveLength(0)
  })
  it('rejects an unknown tag and writes nothing', async () => {
    const { ctx, values } = world()
    expect((await (await tool('entry_add'))({ board: board.id, title: 'x', tags: 'nope' }, ctx)).error).toBe('validation')
    expect(values('entries')).toHaveLength(0)
  })
})

describe('entry_move', () => {
  const seeded = () => world({ entries: { [`${board.id}_a`]: entry('a', draft.id, 0, 'Alfa'), [`${board.id}_b`]: entry('b', ready.id, 0, 'Beta') } })
  it('moves one entry by name, records history and activity', async () => {
    const { ctx, values } = seeded()
    const res = await (await tool('entry_move'))({ board: board.id, entry: 'alfa', target_column: 'ready' }, ctx)
    expect(res.moved).toBe(1)
    const moved = values('entries').find((e: any) => e.id === 'a') as any
    expect(moved.columnId).toBe(ready.id)
    expect(moved.order).toBeLessThan(0)
    expect(moved.history).toHaveLength(1)
    expect((values('activities')[0] as any).type).toBe('entry_moved')
  })
  it('honours target_order and batch_json', async () => {
    const { ctx, values } = seeded()
    const batch = JSON.stringify([{ entry: 'a', target_column: ready.id, target_order: 1 }])
    await (await tool('entry_move'))({ board: board.id, batch_json: batch }, ctx)
    const a = values('entries').find((e: any) => e.id === 'a') as any
    const b = values('entries').find((e: any) => e.id === 'b') as any
    expect(a.order).toBeGreaterThan(b.order)
  })
  it('validates parameters', async () => {
    const { ctx } = seeded()
    const move = await tool('entry_move')
    expect((await move({ board: board.id, entry: 'a' }, ctx)).error).toBe('validation')
    expect((await move({ board: board.id, batch_json: '[{"entry":"a"}]' }, ctx)).error).toBe('validation')
    expect((await move({ board: board.id, entry: 'a', target_column: 'nie ma' }, ctx)).error).toBe('not_found')
  })
})

describe('board_delete', () => {
  it('refuses a wrong confirm_name and deletes nothing', async () => {
    const { ctx, values } = world({ entries: { [`${board.id}_a`]: entry('a', draft.id, 0) } })
    const res = await (await tool('board_delete'))({ board: board.id, confirm_name: 'inna' }, ctx)
    expect(res.error).toBe('confirmation')
    expect(values('boards')).toHaveLength(2)
    expect(values('entries')).toHaveLength(1)
  })
  it('deletes the board with its entries and comments', async () => {
    const { ctx, values } = world({
      entries: { [`${board.id}_a`]: entry('a', draft.id, 0) },
      comments: { a_c: { id: 'c', boardId: board.id, entryId: 'a', authorName: 'x', isAssistant: false, text: 't', createdAt: NOW, updatedAt: NOW } },
    })
    const res = await (await tool('board_delete'))({ board: board.id, confirm_name: 'Projekt A' }, ctx)
    expect(res).toMatchObject({ deleted: true, entries: 1, comments: 1 })
    expect(values('boards')).toHaveLength(1)
    expect(values('entries')).toHaveLength(0)
    expect(values('comments')).toHaveLength(0)
  })
  it('finishes in passes when the board is large', async () => {
    const entries = Object.fromEntries(Array.from({ length: 120 }, (_, i) => [`${board.id}_e${i}`, entry(`e${i}`, draft.id, i)]))
    const { ctx, values } = world({ entries })
    const del = await tool('board_delete')
    const first = await del({ board: board.id, confirm_name: 'Projekt A' }, ctx)
    expect(first).toMatchObject({ partial: true, remaining: 40 })
    expect(values('boards')).toHaveLength(2)
    expect((await del({ board: board.id, confirm_name: 'Projekt A' }, ctx)).deleted).toBe(true)
  })
})

describe('name resolution in tools', () => {
  it('board with a name matching two boards returns candidates', async () => {
    const { ctx } = world()
    const res = await (await tool('board'))({ board: 'Projekt' }, ctx)
    expect(res.error).toBe('ambiguous')
    expect(res.candidates.map((c: any) => c.name)).toEqual(['Projekt A', 'Projekt B'])
  })
  it('a change on an ambiguous name changes nothing', async () => {
    const { ctx, values } = world()
    const res = await (await tool('entry_add'))({ board: 'Projekt', title: 'x' }, ctx)
    expect(res.error).toBe('ambiguous')
    expect(values('entries')).toHaveLength(0)
  })
})

describe('entry (cache only)', () => {
  it('serves link state from link_cache with checkedAt and never fetches', async () => {
    const url = 'https://github.com/o/r/pull/7'
    const e = { ...entry('a', draft.id, 0, 'Alfa'), links: [{ url, kind: 'pr' }] }
    const { ctx, calls } = world({
      entries: { [`${board.id}_a`]: e },
      link_cache: { [sha256Hex(url)]: { url, kind: 'pr', state: 'merged', summary: 'Fix', checkedAt: NOW } },
    })
    const res = await (await tool('entry'))({ board: board.id, entry: 'a' }, ctx)
    expect(res.links).toEqual([{ url, kind: 'pr', state: 'merged', summary: 'Fix', checkedAt: NOW }])
    expect(calls.fetch).toBe(0)
  })
  it('shows at most 5 links, unknown ones without state', async () => {
    const links = Array.from({ length: 8 }, (_, i) => ({ url: `https://example.com/${i}`, kind: 'link' }))
    const { ctx } = world({ entries: { [`${board.id}_a`]: { ...entry('a', draft.id, 0), links } } })
    const res = await (await tool('entry'))({ board: board.id, entry: 'a' }, ctx)
    expect(res.links).toHaveLength(5)
    expect(res.links[0].checkedAt).toBeNull()
  })
})

describe('comment_add', () => {
  const seeded = (settings?: unknown) => world({ entries: { [`${board.id}_a`]: entry('a', draft.id, 0) }, ...(settings ? { settings: { config: settings } } : {}) })
  it('signs with authorName from settings', async () => {
    const { ctx, values } = seeded({ authorName: 'Adrian', githubToken: 'secret', pushNotifications: true })
    const res = await (await tool('comment_add'))({ board: board.id, entry: 'a', text: 'Hej' }, ctx)
    expect(res.author).toBe('Adrian')
    expect(values('comments')[0]).toMatchObject({ authorName: 'Adrian', isAssistant: true, text: 'Hej' })
    expect(JSON.stringify([res, values('activities')])).not.toContain('secret')
  })
  it('falls back when authorName is missing or empty', async () => {
    for (const settings of [undefined, { authorName: '' }, { pushNotifications: true }]) {
      const { ctx, values } = seeded(settings)
      await (await tool('comment_add'))({ board: board.id, entry: 'a', text: 'Hej' }, ctx)
      expect((values('comments')[0] as any).authorName).toBe(FALLBACK_AUTHOR)
    }
  })
})

describe('export', () => {
  it('chunks a big board and never contains the token', async () => {
    const entries = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`${board.id}_e${i}`, { ...entry(`e${i}`, draft.id, i, `Wpis ${i}`), description: 'opis '.repeat(60) }]))
    const { ctx } = world({ entries, settings: { config: { githubToken: 'ghp_SECRET', authorName: 'A' } } })
    const exp = await tool('export')
    const first = await exp({ board: board.id }, ctx)
    expect(first).toMatch(/^Część 1\/\d+ \(wywołaj z part=2, aby pobrać kolejną\):/)
    expect(first.length).toBeLessThanOrEqual(4000)
    const total = Number(/^Część 1\/(\d+)/.exec(first)![1])
    let all = ''
    for (let p = 1; p <= total; p++) all += await exp({ board: board.id, part: p }, ctx)
    expect(all).not.toContain('ghp_SECRET')
    expect(all).toContain('Wpis 59')
  })
  it('excludes columns by name', async () => {
    const { ctx } = world({ entries: { [`${board.id}_a`]: entry('a', draft.id, 0, 'Szkic'), [`${board.id}_b`]: entry('b', board.columns[3].id, 0, 'Gotowe') } })
    const md = await (await tool('export'))({ board: board.id, exclude_columns: 'done', no_comments: true }, ctx)
    expect(md).toContain('Szkic')
    expect(md).not.toContain('Gotowe')
  })
})

describe('activity and overview', () => {
  it('returns activity since a time with a now marker, default seven days', async () => {
    const recent = new Date(Date.now() - 3600_000).toISOString()
    const old = new Date(Date.now() - 20 * 86400_000).toISOString()
    const act = (id: string, at: string, isAssistant = true) => ({ id, boardId: board.id, type: 'entry_created', entryId: 'a', title: id, details: '', by: 'x', isAssistant, at })
    const { ctx } = world({ activities: { r: act('recent', recent), o: act('old', old) } })
    const res = await (await tool('activity'))({}, ctx)
    expect(res.items.map((i: any) => i.title)).toEqual(['recent'])
    expect(typeof res.now).toBe('string')
    const all = await (await tool('activity'))({ since: '2000-01-01T00:00:00Z' }, ctx)
    expect(all.count).toBe(2)
    const o = await (await tool('overview'))({ board: board.id }, ctx)
    expect(o.boards[0]).toMatchObject({ draft: 0, newFromAssistant: 1 })
  })
})

describe('structure tools', () => {
  it('column_save adds, renames and sets the entry column; column_delete moves entries and keeps one column', async () => {
    const { ctx, values } = world({ entries: { [`${board.id}_a`]: entry('a', draft.id, 0) } })
    const save = await tool('column_save')
    await save({ board: board.id, name: 'REVIEW', order: 1, is_entry: true }, ctx)
    const b = (values('boards') as any[]).find((x) => x.id === board.id)
    expect(b.columns.map((c: any) => c.name)).toEqual(['DRAFT', 'REVIEW', 'READY', 'WORKING ON', 'DONE'])
    expect(b.entryColumnId).toBe(b.columns[1].id)
    const del = await tool('column_delete')
    expect((await del({ board: board.id, column_id: 'draft' }, ctx)).error).toBe('validation')
    expect((await del({ board: board.id, column_id: 'draft', target_column_id: 'done' }, ctx)).moved).toBe(1)
    expect((values('entries')[0] as any).columnId).toBe(board.columns[3].id)
  })
  it('tag_save and tag_delete strip the tag from entries; built-in tags stay', async () => {
    const { ctx, values } = world({ entries: { [`${board.id}_a`]: { ...entry('a', draft.id, 0), tags: ['bug'] } } })
    await (await tool('tag_save'))({ board: board.id, name: 'moj', color: '#112233' }, ctx)
    const id = (values('boards') as any[]).find((x) => x.id === board.id).tags.find((t: any) => t.name === 'moj').id
    await (await tool('entry_update'))({ board: board.id, entry: 'a', tags: 'bug,moj' }, ctx)
    expect((values('entries')[0] as any).tags).toEqual(['bug', id])
    const del = await tool('tag_delete')
    expect((await del({ board: board.id, name: 'bug' }, ctx)).error).toBe('validation')
    expect((await del({ board: board.id, name: 'moj' }, ctx)).deleted).toBe(true)
    expect((values('entries')[0] as any).tags).toEqual(['bug'])
  })
  it('comment_edit, comment_delete and entry_delete', async () => {
    const { ctx, values } = world({
      entries: { [`${board.id}_a`]: entry('a', draft.id, 0) },
      comments: { a_c: { id: 'c', boardId: board.id, entryId: 'a', authorName: 'x', isAssistant: false, text: 't', createdAt: NOW, updatedAt: NOW } },
    })
    await (await tool('comment_edit'))({ board: board.id, comment_id: 'c', text: 'nowy' }, ctx)
    expect((values('comments')[0] as any).text).toBe('nowy')
    expect((await (await tool('comment_edit'))({ board: board.id, comment_id: 'zz', text: 'x' }, ctx)).error).toBe('not_found')
    await (await tool('entry_delete'))({ board: board.id, entry: 'a' }, ctx)
    expect(values('entries')).toHaveLength(0)
    expect(values('comments')).toHaveLength(0)
  })
  it('board_save creates with default columns and updates by name', async () => {
    const { ctx, values } = makeCtx()
    const save = await tool('board_save')
    const created = await save({ name: 'Nowa', repo: 'https://github.com/o/r' }, ctx)
    expect(created.columns).toEqual(['DRAFT', 'READY', 'WORKING ON', 'DONE'])
    await save({ board: 'nowa', name: 'Nowa 2', description: 'opis' }, ctx)
    expect(values('boards')[0]).toMatchObject({ name: 'Nowa 2', description: 'opis' })
    expect((await save({ name: 'x'.repeat(81) }, ctx)).error).toBe('validation')
  })
})
