import { describe, expect, it } from 'vitest'
import { createBoardDoc } from '../tools-src/lib.js'
import manifest from '../public/homemix.json'
import { makeCtx, RUN, tool, type CtxOptions } from './ctx'

// Spec 2.2-2.4, 2.8, 2.11 and ADR 2.3-2.4, 3.2 (scenarios 2-6): the role matrix over all 20 tools.
const NOW = '2026-12-01T10:00:00.000Z'
type Role = 'Guest' | 'Member' | 'Admin' | 'Owner'
const people = [
  { id: 'ania', name: 'Ania', avatarUrl: null, role: 'Member' as Role },
  { id: 'bartek', name: 'Bartek', avatarUrl: null, role: 'Member' as Role },
  { id: 'celina', name: 'Celina', avatarUrl: null, role: 'Guest' as Role },
  { id: 'ewa', name: 'Ewa', avatarUrl: null, role: 'Member' as Role },
  { id: 'dawid', name: 'Dawid', avatarUrl: null, role: 'Member' as Role },
  { id: 'admin', name: 'Admin', avatarUrl: null, role: 'Admin' as Role },
]
const member = (id: string, name: string, role: 'editor' | 'viewer') => ({ userId: id, role, name, avatarUrl: null, addedAt: NOW })
// Dom A: Ania owns it; Bartek edits, Celina (guest) and Ewa (member) read. Dom B: Bartek alone. Dawid and Admin are not on Dom A.
const boardA = { ...createBoardDoc({ name: 'Dom A' }, NOW, { id: 'ania', name: 'Ania' }), members: [member('ania', 'Ania', 'editor'), member('bartek', 'Bartek', 'editor'), member('celina', 'Celina', 'viewer'), member('ewa', 'Ewa', 'viewer')] }
const boardB = { ...createBoardDoc({ name: 'Dom B' }, NOW, { id: 'bartek', name: 'Bartek' }), members: [member('bartek', 'Bartek', 'editor')] }
const entry = (id: string, board: any, extra: any = {}) => ({ id, boardId: board.id, columnId: board.entryColumnId, order: 0, title: id, tags: [], links: [], history: [], createdAt: NOW, updatedAt: NOW, ...extra })
const eA = entry('wpisA', boardA, { authorId: 'ania', authorName: 'Ania' })
const cA = { id: 'c1', boardId: boardA.id, entryId: 'wpisA', authorId: 'ania', authorName: 'Ania', isAssistant: false, text: 'tekst', createdAt: NOW, updatedAt: NOW }

const seedHousehold = {
  boards: { [boardA.id]: boardA, [boardB.id]: boardB },
  entries: { [`${boardA.id}_wpisA`]: eA },
  comments: { wpisA_c1: cA },
}
function house(me: (typeof people)[number] | { id: string; name: string; role: null }, extra: CtxOptions = {}) {
  return makeCtx(
    { settings: { config: { pushNotifications: true, githubToken: 'SECRET' } } },
    {
      target: 'Household',
      user: { id: me.id, name: me.name },
      household: { id: 'h1', name: 'Dom Test', myRole: me.role as Role },
      members: people,
      householdSeed: seedHousehold,
      ...extra,
    },
  )
}

// Arguments that address Dom A (or its entry/comment) for every write tool; nothing else is changed by them.
const writes: [string, Record<string, unknown>][] = [
  ['board_save', { board: 'Dom A', name: 'Nowa' }],
  ['board_delete', { board: 'Dom A', confirm_name: 'Dom A' }],
  ['column_save', { board: 'Dom A', name: 'X' }],
  ['column_delete', { board: 'Dom A', column_id: 'DONE', target_column_id: 'READY' }],
  ['tag_save', { board: 'Dom A', name: 'x', color: '#aabbcc' }],
  ['tag_delete', { board: 'Dom A', name: 'x' }],
  ['entry_add', { board: 'Dom A', title: 'x' }],
  ['entry_update', { board: 'Dom A', entry: 'wpisA', title: 'y' }],
  ['entry_move', { board: 'Dom A', entry: 'wpisA', target_column: 'DONE' }],
  ['entry_delete', { board: 'Dom A', entry: 'wpisA' }],
  ['comment_add', { board: 'Dom A', entry: 'wpisA', text: 'x' }],
  ['comment_edit', { board: 'Dom A', comment_id: 'c1', text: 'x' }],
  ['comment_delete', { board: 'Dom A', comment_id: 'c1' }],
]
const reads: [string, Record<string, unknown>][] = [
  ['boards', {}], ['board', { board: 'Dom A' }], ['entry', { board: 'Dom A', entry: 'wpisA' }], ['search', { query: 'wpis' }],
  ['activity', { since: '2026-11-01T00:00:00Z' }], ['export', { board: 'Dom A' }], ['overview', {}],
]
const structural = ['board_save', 'board_delete', 'column_save', 'column_delete', 'tag_save', 'tag_delete']
const refusal = { error: 'forbidden', message: 'Brak uprawnień do tej tablicy.' }

describe('manifest 1.1.0 (spec 2.8, ADR 2.4)', () => {
  it('has the same 20 tools, 7 read-only and 13 writing, and no tool takes members, owner or settings', () => {
    expect(manifest.tools).toHaveLength(20)
    expect(manifest.tools.filter((t) => t.readOnly).map((t) => t.name).sort()).toEqual(reads.map(([n]) => n).sort())
    expect(manifest.tools.filter((t) => !t.readOnly).map((t) => t.name).sort()).toEqual(writes.map(([n]) => n).sort())
    for (const t of manifest.tools) {
      const fields = Object.keys((t as any).fields ?? {})
      expect(fields.filter((f) => /member|owner|setting/i.test(f)), t.name).toEqual([])
    }
  })
})

describe('the harness budget (per tool run, spec 4)', () => {
  it('a tool run gets its own 100 calls and a second context() in one run is refused', async () => {
    const { ctx, calls } = house(people[0])
    await (await tool('boards'))({}, ctx)
    await (await tool('boards'))({}, ctx)
    expect(calls.contexts).toBe(1)
    ctx[RUN].begin()
    await ctx.context()
    await ctx.context()
    expect(() => ctx[RUN].end()).toThrow(/context\(\) 2 times|calls context\(\) once/)
  })
  it('a run over 100 ctx calls throws like the host', async () => {
    const { ctx } = house(people[0])
    ctx[RUN].begin()
    for (let i = 0; i < 100; i++) await ctx.data.list('boards', 'household')
    await expect(ctx.data.list('boards', 'household')).rejects.toThrow('A tool run may make 100 ctx calls.')
  })
  it('every tool calls context() at most once per run', async () => {
    for (const [name, args] of [...reads, ...writes]) {
      const { ctx, calls } = house(people[0])
      await (await tool(name))(args, ctx)
      expect(calls.contexts, name).toBeLessThanOrEqual(1)
    }
  })
})

describe('visibility for a member outside the board (spec 2.4, 2.11)', () => {
  it('Dawid sees neither Dom A nor its name in any read tool', async () => {
    const { ctx } = house(people[4])
    expect((await (await tool('boards'))({}, ctx)).boards.map((b: any) => b.name)).toEqual([])
    for (const [name, args] of reads) {
      const out = JSON.stringify(await (await tool(name))(args, ctx))
      expect(out, name).not.toContain(boardA.id)
      expect(out, name).not.toContain('wpisA')
      expect(out, name).not.toContain('"Dom A",')
    }
  })
  it('Dawid gets not_found for every tool that names Dom A, and writes nothing', async () => {
    const { ctx, store } = house(people[4])
    const before = JSON.stringify(store)
    const named: [string, Record<string, unknown>][] = [...reads.filter(([n]) => ['board', 'entry', 'export'].includes(n)), ['overview', { board: 'Dom A' }], ...writes.filter(([n]) => n !== 'board_save')]
    for (const [name, args] of named) {
      const res = await (await tool(name))(args, ctx)
      expect(res.error, name).toBe('not_found')
      expect(res.place, name).toBe('dom Dom Test')
    }
    expect((await (await tool('search'))({ query: 'wpis' }, ctx)).results).toEqual([])
    expect((await (await tool('activity'))({ since: '2026-11-01T00:00:00Z' }, ctx)).items).toEqual([])
    expect(JSON.stringify(store)).toBe(before)
  })
  it('Dawid may create a board as a Member and is the only editor of it', async () => {
    const { ctx, values } = house(people[4])
    expect(await (await tool('board_save'))({ name: 'Dawida' }, ctx)).toMatchObject({ created: true, place: 'dom Dom Test' })
    const created = values('boards').find((b: any) => b.name === 'Dawida') as any
    expect(created.ownerId).toBe('dawid')
    expect(created.members.map((m: any) => m.userId)).toEqual(['dawid'])
  })
})

describe('the viewer, the guest and the editor (spec 2.3, 2.11)', () => {
  it('a Member viewer (Ewa) reads everything on Dom A and is refused every write, with nothing written', async () => {
    const { ctx, store } = house(people[3])
    const boards = await (await tool('boards'))({}, ctx)
    expect(boards.boards).toEqual([expect.objectContaining({ name: 'Dom A', role: 'viewer', managedAsAdmin: false })])
    expect((await (await tool('board'))({ board: 'Dom A' }, ctx)).role).toBe('viewer')
    expect(await (await tool('export'))({ board: 'Dom A' }, ctx)).toContain('Autor: Ania')
    const before = JSON.stringify(store)
    for (const [name, args] of writes) {
      expect(await (await tool(name))(args, ctx), name).toMatchObject(refusal)
    }
    expect(JSON.stringify(store)).toBe(before)
  })
  it('a Guest reader (Celina) is refused every write, cannot create a board, and reads without members()', async () => {
    const { ctx, store, calls } = house(people[2])
    const before = JSON.stringify(store)
    for (const [name, args] of writes) {
      expect(await (await tool(name))(args, ctx), name).toMatchObject(refusal)
    }
    expect(await (await tool('board_save'))({ name: 'Moja' }, ctx)).toEqual({ error: 'forbidden', message: 'Goście nie zakładają tablic.' })
    expect(JSON.stringify(store)).toBe(before)
    expect((await (await tool('boards'))({}, ctx)).boards.map((b: any) => b.name)).toEqual(['Dom A'])
    expect(calls.members).toBe(0)
  })
  it('an editor (Bartek) adds, edits, moves, deletes entries and comments but not the structure', async () => {
    const { ctx, values } = house(people[1])
    expect((await (await tool('entry_add'))({ board: 'Dom A', title: 'Od Bartka' }, ctx)).created).toBe(1)
    expect(values('entries').find((e: any) => e.title === 'Od Bartka')).toMatchObject({ authorId: 'bartek', authorName: 'Bartek' })
    expect((await (await tool('entry_update'))({ board: 'Dom A', entry: 'wpisA', title: 'nowy' }, ctx)).updated).toBe(true)
    expect((await (await tool('entry_move'))({ board: 'Dom A', entry: 'wpisA', target_column: 'DONE' }, ctx)).moved).toBe(1)
    expect((await (await tool('comment_add'))({ board: 'Dom A', entry: 'wpisA', text: 'hej' }, ctx)).added).toBe(true)
    expect((await (await tool('entry_delete'))({ board: 'Dom A', entry: 'wpisA' }, ctx)).deleted).toBe(true)
    for (const name of structural) {
      const args = writes.find(([n]) => n === name)![1]
      expect(await (await tool(name))(args, ctx), name).toMatchObject(refusal)
    }
  })
  it('an editor changes no members, owner or settings through any tool', async () => {
    const { ctx, values } = house(people[1])
    await (await tool('board_save'))({ board: 'Dom B', name: 'Dom B', members: [{ userId: 'dawid' }], ownerId: 'dawid' }, ctx)
    const b = values('boards').find((x: any) => x.id === boardB.id) as any
    expect(b.ownerId).toBe('bartek')
    expect(b.members.map((m: any) => m.userId)).toEqual(['bartek'])
  })
})

describe('admin of the household who is not on the board (spec 2.2, 2.4)', () => {
  it('sees Dom A and Dom B flagged as managed by admin and manages both', async () => {
    const { ctx, values } = house(people[5])
    const list = (await (await tool('boards'))({}, ctx)).boards
    expect(list.map((b: any) => [b.name, b.role, b.managedAsAdmin])).toEqual([['Dom A', 'admin', true], ['Dom B', 'admin', true]])
    expect((await (await tool('tag_save'))({ board: 'Dom A', name: 'pilne', color: '#aabbcc' }, ctx)).saved).toBe(true)
    expect((await (await tool('comment_delete'))({ board: 'Dom A', comment_id: 'c1' }, ctx)).deleted).toBe(true)
    expect(values('comments')).toHaveLength(0)
  })
})

describe('departed members (spec 2.3, 2.2, ADR 2.3)', () => {
  it('a person who left the household sees no board in any tool', async () => {
    const { ctx } = house({ id: 'bartek', name: 'Bartek', role: null }, { members: people.filter((p) => p.id !== 'bartek') })
    expect((await (await tool('boards'))({}, ctx)).boards).toEqual([])
    for (const [name, args] of [...reads.filter(([n]) => ['board', 'entry', 'export'].includes(n)), ['overview', { board: 'Dom A' }]] as [string, Record<string, unknown>][]) expect((await (await tool(name))(args, ctx)).error, name).toBe('not_found')
    expect((await (await tool('search'))({ query: 'wpis' }, ctx)).results).toEqual([])
    expect((await (await tool('board_save'))({ board: 'Dom B', name: 'x' }, ctx)).error).toBe('not_found')
  })
  it('when the owner left, the admin still manages Dom A and the list is pruned on save', async () => {
    const { ctx, values } = house(people[5], { members: people.filter((p) => p.id !== 'ania') })
    expect((await (await tool('board'))({ board: 'Dom A' }, ctx))).toMatchObject({ role: 'admin' })
    expect(await (await tool('column_save'))({ board: 'Dom A', name: 'Po odejściu' }, ctx)).toMatchObject({ saved: true })
    await (await tool('board_save'))({ board: 'Dom A', name: 'Dom A' }, ctx)
    const saved = values('boards').find((x: any) => x.id === boardA.id) as any
    expect(saved.ownerId).toBe('ania')
    expect(saved.members.map((m: any) => m.userId)).toEqual(['bartek', 'celina', 'ewa'])
  })
  // ADR 3.2 scenario 4: the board stays ownerless. The owner name is read from the stored snapshot, so this currently fails.
  it('an ownerless board does not name the person who left as its owner', async () => {
    const { ctx } = house(people[5], { members: people.filter((p) => p.id !== 'ania') })
    expect(await (await tool('board'))({ board: 'Dom A' }, ctx)).toMatchObject({ ownerName: null })
  })
  it('a Member demoted to Guest loses editing at once, a Member lost to Admin keeps no sight of others', async () => {
    const demoted = house(people[1], { members: people.map((p) => (p.id === 'bartek' ? { ...p, role: 'Guest' as Role } : p)) })
    expect((await (await tool('entry_add'))({ board: 'Dom A', title: 'x' }, demoted.ctx))).toMatchObject(refusal)
    const notAdmin = house(people[4], { household: { id: 'h1', name: 'Dom Test', myRole: 'Member' } })
    expect((await (await tool('boards'))({}, notAdmin.ctx)).boards).toEqual([])
  })
})

describe('names and places (spec 2.1, 2.4, ADR 2.4 and 3.2 scenario 6)', () => {
  it('an ambiguous board name in the household lists only visible candidates with the place', async () => {
    const twin = { ...createBoardDoc({ name: 'Dom A' }, NOW, { id: 'bartek', name: 'Bartek' }), members: [member('bartek', 'Bartek', 'editor')] }
    const { ctx } = house(people[1], { householdSeed: { boards: { ...seedHousehold.boards, [twin.id]: twin } } })
    // Bartek is on both boards named Dom A, so both are offered; the answer names the household.
    const res = await (await tool('overview'))({ board: 'Dom A' }, ctx)
    expect(res.error).toBeDefined()
    expect(res.place).toBe('dom Dom Test')
    expect(res.candidates.map((c: any) => c.name)).toEqual(['Dom A', 'Dom A'])
  })
  it('the same name on the account and in the household is two boards, each answered with its place', async () => {
    const acc = createBoardDoc({ name: 'Dom A' }, NOW)
    const account = makeCtx({ boards: { [acc.id]: acc } }, { user: { id: 'ania', name: 'Ania' } })
    const onAccount = await (await tool('boards'))({}, account.ctx)
    expect(onAccount.boards).toEqual([expect.objectContaining({ name: 'Dom A', place: 'moje konto', target: 'user' })])
    const { ctx } = house(people[0])
    const onHousehold = await (await tool('boards'))({}, ctx)
    expect(onHousehold.boards).toEqual([expect.objectContaining({ name: 'Dom A', place: 'dom Dom Test', target: 'household' })])
  })
})

describe('authors and the assistant (spec 2.5, 2.8, ADR 2.4)', () => {
  it('the JARVIS comment of each person is signed with that person, read back by entry', async () => {
    const bart = house(people[1])
    expect((await (await tool('comment_add'))({ board: 'Dom A', entry: 'wpisA', text: 'od Bartka' }, bart.ctx)).author).toBe('Bartek')
    const read = await (await tool('entry'))({ board: 'Dom A', entry: 'wpisA' }, bart.ctx)
    expect(JSON.stringify(read.comments)).toContain('JARVIS · w imieniu Bartek')
    expect(JSON.stringify(read.comments)).toContain('tekst')
  })
  it('a tool cannot change the owner or the members, even when the owner calls it', async () => {
    const { ctx, values } = house(people[0])
    await (await tool('board_save'))({ board: 'Dom A', name: 'Dom A', ownerId: 'dawid', members: [{ userId: 'dawid', role: 'editor' }] }, ctx)
    const saved = values('boards').find((x: any) => x.id === boardA.id) as any
    expect(saved.ownerId).toBe('ania')
    expect(saved.members.map((m: any) => m.userId)).toEqual(['ania', 'bartek', 'celina', 'ewa'])
  })
})

describe('batch validation before the first write (spec 2.10, ADR 3.2 scenario 5)', () => {
  it('entry_move with one unknown entry in the batch moves nothing', async () => {
    const { ctx, store } = house(people[1])
    const before = JSON.stringify(store)
    const batch = JSON.stringify([{ entry: 'wpisA', target_column: 'DONE' }, { entry: 'nie ma', target_column: 'DONE' }])
    const res = await (await tool('entry_move'))({ board: 'Dom A', batch_json: batch }, ctx)
    expect(res.error).toBe('not_found')
    expect(JSON.stringify(store)).toBe(before)
  })
  it('entry_add with a batch whose second item is an unknown tag writes nothing', async () => {
    const { ctx, store } = house(people[1])
    const before = JSON.stringify(store)
    const batch = JSON.stringify([{ title: 'ok' }, { title: 'bad', tags: ['nie-ma'] }])
    expect((await (await tool('entry_add'))({ board: 'Dom A', batch_json: batch }, ctx)).error).toBeDefined()
    expect(JSON.stringify(store)).toBe(before)
  })
})
