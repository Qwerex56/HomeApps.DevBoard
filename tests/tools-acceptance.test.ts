import { describe, expect, it } from 'vitest'
import { createBoardDoc } from '../tools-src/lib.js'
import { makeCtx, tool } from './ctx'

// Acceptance scenarios from specs/devboard-adr.md 3.2 and specs/devboard.md 2.10 that tools.test.ts does not cover yet.
const NOW = '2026-11-29T10:00:00.000Z'
const board = createBoardDoc({ name: 'Projekt A' }, NOW)
const other = createBoardDoc({ name: 'Projekt B' }, NOW)
const [draft, ready, , done] = board.columns
const SECRET = 'ghp_SECRET_TOKEN_123'

function world(extra: Record<string, Record<string, unknown>> = {}) {
  return makeCtx({ boards: { [board.id]: board, [other.id]: other }, ...extra })
}
const entry = (id: string, columnId: string, order: number, title = id, extra: Record<string, unknown> = {}) => ({
  id, boardId: board.id, columnId, order, title, tags: [], links: [], history: [], createdAt: NOW, updatedAt: NOW, ...extra,
})
const text = (n: number, ch = 'a') => ch.repeat(n)

describe('text limits (spec 2.2-2.7, ADR 2.1.2)', () => {
  it('title: 120 characters are accepted, 121 are rejected with nothing written', async () => {
    const add = await tool('entry_add')
    const { ctx, values } = world()
    expect((await add({ board: board.id, title: text(120) }, ctx)).created).toBe(1)
    expect((await add({ board: board.id, title: text(121) }, ctx)).error).toBe('validation')
    expect(values('entries')).toHaveLength(1)
  })
  it('title in a batch: an item over 120 characters rejects the whole batch', async () => {
    const { ctx, values } = world()
    const batch = JSON.stringify([{ title: 'ok' }, { title: text(121) }])
    expect((await (await tool('entry_add'))({ board: board.id, batch_json: batch }, ctx)).error).toBe('validation')
    expect(values('entries')).toHaveLength(0)
  })
  it('entry_update: title over 120 characters is rejected and the entry stays unchanged', async () => {
    const { ctx, values } = world({ entries: { [`${board.id}_a`]: entry('a', draft.id, 0, 'Alfa') } })
    expect((await (await tool('entry_update'))({ board: board.id, entry: 'a', title: text(121) }, ctx)).error).toBe('validation')
    expect((values('entries')[0] as any).title).toBe('Alfa')
  })
  it('description: 2000 characters accepted, 2001 rejected (entry_add)', async () => {
    const add = await tool('entry_add')
    const { ctx, values } = world()
    expect((await add({ board: board.id, title: 't', description: text(2000) }, ctx)).created).toBe(1)
    expect((await add({ board: board.id, title: 't2', description: text(2001) }, ctx)).error).toBe('validation')
    expect(values('entries')).toHaveLength(1)
  })
  it('comment: 2000 characters accepted, 2001 rejected (comment_add)', async () => {
    const add = await tool('comment_add')
    const { ctx, values } = world({ entries: { [`${board.id}_a`]: entry('a', draft.id, 0) } })
    expect((await add({ board: board.id, entry: 'a', text: text(2000) }, ctx)).added).toBe(true)
    expect((await add({ board: board.id, entry: 'a', text: text(2001) }, ctx)).error).toBe('validation')
    expect(values('comments')).toHaveLength(1)
  })
  it('comment_edit: 2001 characters rejected, comment keeps its text', async () => {
    const { ctx, values } = world({
      comments: { a_c: { id: 'c', boardId: board.id, entryId: 'a', authorName: 'x', isAssistant: false, text: 'stary', createdAt: NOW, updatedAt: NOW } },
    })
    expect((await (await tool('comment_edit'))({ board: board.id, comment_id: 'c', text: text(2001) }, ctx)).error).toBe('validation')
    expect((values('comments')[0] as any).text).toBe('stary')
  })
  it('tag name: 24 characters accepted, 25 rejected (tag_save)', async () => {
    const save = await tool('tag_save')
    const { ctx, values } = world()
    expect((await save({ board: board.id, name: text(24), color: '#112233' }, ctx)).error).toBeUndefined()
    expect((await save({ board: board.id, name: text(25), color: '#112233' }, ctx)).error).toBe('validation')
    const tags = (values('boards') as any[]).find((b) => b.id === board.id).tags.filter((t: any) => !t.builtin)
    expect(tags).toHaveLength(1)
  })
  it('board name: 80 characters accepted, 81 rejected (board_save)', async () => {
    const save = await tool('board_save')
    const { ctx, values } = makeCtx()
    expect((await save({ name: text(80) }, ctx)).error).toBeUndefined()
    expect((await save({ name: text(81) }, ctx)).error).toBe('validation')
    expect(values('boards')).toHaveLength(1)
  })
  it('links: at most 10 are stored when 11 are given (entry_add)', async () => {
    const links = Array.from({ length: 11 }, (_, i) => `https://example.com/${i}`).join(' ')
    const { ctx, values } = world()
    await (await tool('entry_add'))({ board: board.id, title: 'L', links }, ctx)
    expect((values('entries')[0] as any).links).toHaveLength(10)
  })
})

describe('batch entry_move and entry_add (ADR 3.2 A.2, spec 2.10)', () => {
  it('entry_move fails with a conflict when the entry was edited after it was read', async () => {
    const key = `${board.id}_e0`
    const { ctx } = world({ entries: { [key]: entry('e0', draft.id, 0, 'Wpis 0') } })
    const list = ctx.data.list
    ctx.data.list = async (c: string, ...rest: any[]) => {
      const docs = await (list as any)(c, ...rest)
      if (c === 'entries') await ctx.data.put('entries', key, { ...docs[0].value, title: 'Edited' }, { scope: 'user' })
      return docs
    }
    expect(await (await tool('entry_move'))({ board: board.id, entry: 'e0', target_column: 'done' }, ctx)).toEqual({ error: 'conflict', message: 'Wpis zmienił się w międzyczasie.' })
  })
  it('entry_move moves 10 entries in one call', async () => {
    const seeded: Record<string, unknown> = {}
    for (let i = 0; i < 10; i++) seeded[`${board.id}_e${i}`] = entry(`e${i}`, draft.id, i, `Wpis ${i}`)
    const { ctx, values } = world({ entries: seeded })
    const batch = JSON.stringify(Array.from({ length: 10 }, (_, i) => ({ entry: `e${i}`, target_column: 'done' })))
    const res = await (await tool('entry_move'))({ board: board.id, batch_json: batch }, ctx)
    expect(res.moved).toBe(10)
    const all = values('entries') as any[]
    expect(all.every((e) => e.columnId === done.id)).toBe(true)
    expect(values('activities')).toHaveLength(10)
  })
  it('entry_move rejects 11 items in batch_json without moving anything', async () => {
    const seeded = { [`${board.id}_a`]: entry('a', draft.id, 0) }
    const { ctx, values } = world({ entries: seeded })
    const batch = JSON.stringify(Array.from({ length: 11 }, () => ({ entry: 'a', target_column: 'done' })))
    expect((await (await tool('entry_move'))({ board: board.id, batch_json: batch }, ctx)).error).toBe('validation')
    expect((values('entries')[0] as any).columnId).toBe(draft.id)
  })
  it('entry_add batch of 10 creates 10 entries and 10 activities in one call', async () => {
    const { ctx, values } = world()
    const batch = JSON.stringify(Array.from({ length: 10 }, (_, i) => ({ title: `B${i}` })))
    expect((await (await tool('entry_add'))({ board: board.id, batch_json: batch }, ctx)).created).toBe(10)
    expect((values('entries') as any[]).every((e) => e.columnId === draft.id)).toBe(true)
  })
})

describe('name resolution, ambiguous column and entry (spec 2.10, ADR 3.1 point 5)', () => {
  it('entry_move with an entry name matching two entries changes nothing', async () => {
    const { ctx, values } = world({
      entries: { [`${board.id}_a`]: entry('a', draft.id, 0, 'Plan API'), [`${board.id}_b`]: entry('b', draft.id, 1, 'Plan UI') },
    })
    const res = await (await tool('entry_move'))({ board: board.id, entry: 'plan', target_column: 'done' }, ctx)
    expect(res.error).toBe('ambiguous')
    expect(res.candidates.map((c: any) => c.name).sort()).toEqual(['Plan API', 'Plan UI'])
    expect((values('entries') as any[]).every((e) => e.columnId === draft.id)).toBe(true)
  })
  it('entry_move with an ambiguous target column changes nothing', async () => {
    const { ctx, values } = world({ entries: { [`${board.id}_a`]: entry('a', draft.id, 0, 'Alfa')} })
    const save = await tool('column_save')
    await save({ board: board.id, name: 'Bug alfa' }, ctx)
    await save({ board: board.id, name: 'Bug beta' }, ctx)
    const res = await (await tool('entry_move'))({ board: board.id, entry: 'a', target_column: 'bug' }, ctx)
    expect(res.error).toBe('ambiguous')
    expect((values('entries')[0] as any).columnId).toBe(draft.id)
  })
  it('board_delete without confirm_name deletes nothing', async () => {
    const { ctx, values } = world({ entries: { [`${board.id}_a`]: entry('a', draft.id, 0) } })
    const res = await (await tool('board_delete'))({ board: board.id }, ctx)
    expect(res.error).toBeDefined()
    expect(res.deleted).toBeUndefined()
    expect(values('boards')).toHaveLength(2)
    expect(values('entries')).toHaveLength(1)
  })
})

describe('document limit 1000 (spec 4, ADR 2.1.3)', () => {
  it('entry_add is refused when it would exceed 1000 entries', async () => {
    const seeded: Record<string, unknown> = {}
    for (let i = 0; i < 1000; i++) seeded[`${board.id}_e${i}`] = entry(`e${i}`, draft.id, i)
    const { ctx, values } = world({ entries: seeded })
    const res = await (await tool('entry_add'))({ board: board.id, title: 'ponad' }, ctx)
    expect(res.error).toBe('validation')
    expect(values('entries')).toHaveLength(1000)
  })
  it('board_save is refused at 1000 boards', async () => {
    const seeded: Record<string, unknown> = {}
    for (let i = 0; i < 1000; i++) seeded[`b${i}`] = { ...createBoardDoc({ name: `N${i}` }, NOW), id: `b${i}` }
    const { ctx, values } = makeCtx({ boards: seeded })
    expect((await (await tool('board_save'))({ name: 'Ponad' }, ctx)).error).toBe('validation')
    expect(values('boards')).toHaveLength(1000)
  })
})

describe('the GitHub token never leaves in tool output (spec 2.14, ADR 3.1 point 6)', () => {
  it('no read tool returns the token', async () => {
    const e = entry('a', draft.id, 0, 'Alfa', { description: 'opis', links: [{ url: 'https://github.com/o/r/pull/1', kind: 'pr' }] })
    const c = { id: 'c', boardId: board.id, entryId: 'a', authorName: 'Adrian', isAssistant: false, text: 'tekst', createdAt: NOW, updatedAt: NOW }
    const { ctx } = world({
      entries: { [`${board.id}_a`]: e },
      comments: { a_c: c },
      settings: { config: { githubToken: SECRET, authorName: 'Adrian', pushNotifications: true } },
      activities: { x: { id: 'x', boardId: board.id, type: 'comment_added', entryId: 'a', title: 'Alfa', details: 'd', by: 'Adrian', isAssistant: false, at: new Date().toISOString() } },
    })
    const outputs = [
      await (await tool('boards'))({}, ctx),
      await (await tool('board'))({ board: board.id }, ctx),
      await (await tool('entry'))({ board: board.id, entry: 'a' }, ctx),
      await (await tool('search'))({ query: 'Alfa' }, ctx),
      await (await tool('activity'))({ since: '2000-01-01T00:00:00Z' }, ctx),
      await (await tool('overview'))({ board: board.id }, ctx),
      await (await tool('export'))({ board: board.id }, ctx),
    ]
    for (const out of outputs) expect(JSON.stringify(out)).not.toContain(SECRET)
  })
})

describe('export parts (spec 2.10, ADR 2.1.3)', () => {
  it('a small board fits in part 1 and part 2 is refused or empty', async () => {
    const { ctx } = world({ entries: { [`${board.id}_a`]: entry('a', draft.id, 0, 'Krotki') } })
    const exp = await tool('export')
    const first = await exp({ board: board.id }, ctx)
    expect(first).toContain('Krotki')
    expect(first.length).toBeLessThanOrEqual(4000)
    const second = await exp({ board: board.id, part: 2 }, ctx)
    expect(typeof second === 'string' ? second.length : second.error).toBeTruthy()
  })
  it('a board over 4000 characters: every part is at most 4000 and reassembly holds every title', async () => {
    const entries: Record<string, unknown> = {}
    for (let i = 0; i < 80; i++) entries[`${board.id}_e${i}`] = { ...entry(`e${i}`, draft.id, i, `Tytul-${i}`), description: 'linia opisu. '.repeat(20) }
    const { ctx } = world({ entries })
    const exp = await tool('export')
    const first = await exp({ board: board.id }, ctx)
    const total = Number(/^Część 1\/(\d+)/.exec(first)![1])
    expect(total).toBeGreaterThan(1)
    let all = ''
    for (let p = 1; p <= total; p++) {
      const part = await exp({ board: board.id, part: p }, ctx)
      expect(part.length).toBeLessThanOrEqual(4000)
      expect(part).toMatch(new RegExp(`^Część ${p}/${total}`))
      all += part
    }
    for (let i = 0; i < 80; i++) expect(all).toContain(`Tytul-${i}`)
  })
})
