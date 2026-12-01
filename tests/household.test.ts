import { describe, expect, it } from 'vitest'
import {
  FALLBACK_AUTHOR, assistantActorLabel, byOrder, canModifyComment, createBoardDoc, initialsOf, pruneDepartedMembers, renderMarkdown,
  resolveBoardAccess, resolvePersonName,
} from '../tools-src/lib.js'
import { makeCtx, tool, type CtxOptions } from './ctx'

const NOW = '2026-12-01T10:00:00.000Z'
const ania = { id: 'ania', name: 'Ania', avatarUrl: null, role: 'Member' as const }
const bartek = { id: 'bartek', name: 'Bartek', avatarUrl: null, role: 'Member' as const }
const celina = { id: 'celina', name: 'Celina', avatarUrl: null, role: 'Guest' as const }
const admin = { id: 'admin', name: 'Admin', avatarUrl: null, role: 'Admin' as const }
const people = [ania, bartek, celina, admin]

const member = (u: { id: string; name: string }, role: 'editor' | 'viewer') => ({ userId: u.id, role, name: u.name, avatarUrl: null, addedAt: NOW })
// Ania owns "Dom A": Bartek edits, Celina (guest) reads. "Dom B" is Bartek's alone.
const boardA = { ...createBoardDoc({ name: 'Dom A' }, NOW, { id: 'ania', name: 'Ania' }), members: [member(ania, 'editor'), member(bartek, 'editor'), member(celina, 'viewer')] }
const boardB = createBoardDoc({ name: 'Dom B' }, NOW, { id: 'bartek', name: 'Bartek' })
const entry = (id: string, board: any, extra: any = {}) => ({ id, boardId: board.id, columnId: board.entryColumnId, order: 0, title: id, tags: [], links: [], history: [], createdAt: NOW, updatedAt: NOW, ...extra })
const comment = (id: string, board: any, e: any, authorId: string, authorName: string) => ({ id, boardId: board.id, entryId: e.id, authorId, authorName, isAssistant: false, text: `tekst ${id}`, createdAt: NOW, updatedAt: NOW })

const eA = entry('wpisA', boardA, { authorId: 'ania', authorName: 'Ania' })
const eB = entry('wpisB', boardB)
const cAnia = comment('c1', boardA, eA, 'ania', 'Ania')
const cBartek = comment('c2', boardA, eA, 'bartek', 'Bartek')

function house(me: typeof ania | typeof celina | typeof admin | typeof bartek, extra: CtxOptions = {}) {
  return makeCtx(
    { settings: { config: { pushNotifications: true, githubToken: 'SECRET' } } },
    {
      target: 'Household',
      user: { id: me.id, name: me.name },
      household: { id: 'h1', name: 'Dom Test', myRole: me.role },
      members: people,
      householdSeed: {
        boards: { [boardA.id]: boardA, [boardB.id]: boardB },
        entries: { [`${boardA.id}_wpisA`]: eA, [`${boardB.id}_wpisB`]: eB },
        comments: { [`wpisA_c1`]: cAnia, [`wpisA_c2`]: cBartek },
      },
      ...extra,
    },
  )
}

describe('resolveBoardAccess', () => {
  const access = (who: string, role: any, live: any = people, b: any = boardA) => resolveBoardAccess(b, who, role, live, true)
  it('gives the account person everything', () => {
    expect(resolveBoardAccess(boardA, 'x', null, null, false)).toMatchObject({ effectiveRole: 'owner', canView: true, canEdit: true, canManage: true })
  })
  it('owner, editor, viewer and outsider', () => {
    expect(access('ania', 'Member')).toMatchObject({ effectiveRole: 'owner', canManage: true, canEdit: true })
    expect(access('bartek', 'Member')).toMatchObject({ effectiveRole: 'editor', canEdit: true, canManage: false, canView: true })
    expect(access('bartek', 'Member', people, boardB)).toMatchObject({ effectiveRole: 'owner' })
    expect(access('ania', 'Member', people, boardB)).toMatchObject({ canView: false, canEdit: false, canManage: false })
  })
  it('lets a household admin manage a board they are not on', () => {
    expect(access('admin', 'Admin')).toMatchObject({ effectiveRole: 'admin', canManage: true, managedAsAdmin: true, isMember: false })
  })
  it('a Guest sees only boards they were added to, as a viewer, even with a stale editor entry', () => {
    expect(access('celina', 'Guest', null)).toMatchObject({ effectiveRole: 'viewer', canView: true, canEdit: false })
    expect(access('celina', 'Guest', null, boardB).canView).toBe(false)
    const stale = { ...boardA, members: [member(celina, 'editor')] }
    expect(access('celina', 'Guest', null, stale)).toMatchObject({ effectiveRole: 'viewer', canEdit: false })
  })
  it('a Member demoted to Guest is a viewer', () => {
    const demoted = [{ ...bartek, role: 'Guest' as const }, ania]
    expect(access('bartek', 'Guest', null)).toMatchObject({ effectiveRole: 'viewer', canEdit: false })
    // seen by the owner: the demoted editor counts as viewer
    expect(resolveBoardAccess(boardA, 'ania', 'Member', demoted, true).canManage).toBe(true)
  })
  it('somebody who left the household sees nothing; an owner who left leaves the board ownerless', () => {
    expect(access('bartek', null, null)).toMatchObject({ canView: false })
    const live = [bartek, admin]
    expect(resolveBoardAccess(boardA, 'bartek', 'Member', live, true)).toMatchObject({ effectiveRole: 'editor', ownerDeparted: true, canManage: false })
    expect(resolveBoardAccess(boardA, 'admin', 'Admin', live, true)).toMatchObject({ canManage: true, ownerDeparted: true })
    expect(pruneDepartedMembers(boardA, live).members!.map((m: any) => m.userId)).toEqual(['bartek'])
  })
})

describe('helpers', () => {
  it('canModifyComment', () => {
    const editor = { canEdit: true, canManage: false }
    expect(canModifyComment(cAnia, editor, 'x', false)).toBe(true)
    expect(canModifyComment(cAnia, editor, 'ania', true)).toBe(true)
    expect(canModifyComment(cAnia, editor, 'bartek', true)).toBe(false)
    expect(canModifyComment(cAnia, { canEdit: true, canManage: true }, 'bartek', true)).toBe(true)
    expect(canModifyComment(cAnia, { canEdit: false, canManage: false }, 'ania', true)).toBe(false)
  })
  it('byOrder is deterministic on ties', () => {
    const a = { id: 'a', order: 1, updatedAt: '2026-01-01' }
    const b = { id: 'b', order: 1, updatedAt: '2026-01-02' }
    const c = { id: 'c', order: 1, updatedAt: '2026-01-02' }
    expect([a, c, b].sort(byOrder).map((x) => x.id)).toEqual(['b', 'c', 'a'])
    expect([b, c, a].sort(byOrder).map((x) => x.id)).toEqual(['b', 'c', 'a'])
  })
  it('names and initials', () => {
    expect(resolvePersonName({ authorName: ' Ola ' }, { name: 'Ania' }, true)).toBe('Ola')
    expect(resolvePersonName({}, { name: 'Ania' }, true)).toBe('Ania')
    expect(resolvePersonName(undefined, { name: '' }, true)).toBe('Domownik')
    expect(resolvePersonName(undefined, { name: '' }, false)).toBe(FALLBACK_AUTHOR)
    expect(assistantActorLabel('Ania')).toBe('JARVIS · w imieniu Ania')
    expect(assistantActorLabel(FALLBACK_AUTHOR)).toBe(FALLBACK_AUTHOR)
    expect(initialsOf('anna maria nowak')).toBe('AM')
  })
  it('the markdown shows the author of an entry', () => {
    expect(renderMarkdown(boardA, [eA], [], [])).toContain('### wpisA\nAutor: Ania')
  })
})

describe('tools in a household', () => {
  it('boards, board, entry, search, activity, export, overview show only boards the person is on', async () => {
    const { ctx } = house(ania)
    const boards = await (await tool('boards'))({}, ctx)
    expect(boards.boards.map((b: any) => b.name)).toEqual(['Dom A'])
    expect(boards.boards[0]).toMatchObject({ place: 'dom Dom Test', target: 'household', role: 'owner', managedAsAdmin: false })
    const hidden = await (await tool('board'))({ board: 'Dom B' }, ctx)
    expect(hidden).toMatchObject({ error: 'not_found', place: 'dom Dom Test' })
    expect(JSON.stringify(hidden)).not.toContain('Dom B"')
    expect((await (await tool('entry'))({ board: boardB.id, entry: 'wpisB' }, ctx)).error).toBe('not_found')
    expect((await (await tool('search'))({ query: 'wpis' }, ctx)).results.map((r: any) => r.title)).toEqual(['wpisA'])
    expect((await (await tool('search'))({ query: 'wpis', board: boardB.id }, ctx)).error).toBe('not_found')
    expect((await (await tool('export'))({ board: boardB.id }, ctx)).error).toBe('not_found')
    expect((await (await tool('overview'))({}, ctx)).boards.map((b: any) => b.name)).toEqual(['Dom A'])
    const o = await (await tool('overview'))({ board: 'Dom' }, ctx)
    expect(o.error).toBeUndefined()
  })
  it('an ambiguous board lists only visible candidates', async () => {
    const { ctx } = house(ania)
    const res = await (await tool('overview'))({ board: 'zzz' }, ctx)
    expect(res.candidates.map((c: any) => c.name)).toEqual(['Dom A'])
  })
  it('board returns members and the owner name; activity is filtered', async () => {
    const { ctx, store } = house(ania)
    store.household.activities = {
      a1: { value: { id: 'a1', boardId: boardA.id, type: 'entry_created', entryId: 'wpisA', title: 'wpisA', details: '', by: 'Ania', isAssistant: false, at: '2026-12-01T10:00:00.000Z' }, version: 1 },
      a2: { value: { id: 'a2', boardId: boardB.id, type: 'entry_created', entryId: 'wpisB', title: 'wpisB', details: '', by: 'Bartek', isAssistant: false, at: '2026-12-01T10:00:00.000Z' }, version: 1 },
    }
    const b = await (await tool('board'))({ board: 'Dom A' }, ctx)
    expect(b).toMatchObject({ ownerName: 'Ania', role: 'owner' })
    expect(b.members).toContainEqual({ name: 'Ania', role: 'editor', isOwner: true })
    const act = await (await tool('activity'))({ since: '2026-11-01T00:00:00Z' }, ctx)
    expect(act.items.map((i: any) => i.boardName)).toEqual(['Dom A'])
  })
  it('a guest reads without calling members() and can export', async () => {
    const { ctx, calls } = house(celina)
    expect((await (await tool('boards'))({}, ctx)).boards).toHaveLength(1)
    expect(calls.members).toBe(0)
    expect(await (await tool('export'))({ board: 'Dom A' }, ctx)).toContain('Autor: Ania')
  })
  it('a viewer, a guest and an editor are refused, and nothing is written', async () => {
    const guest = house(celina)
    const before = JSON.stringify(guest.store)
    for (const [name, args] of [
      ['entry_add', { board: 'Dom A', title: 'x' }],
      ['entry_update', { board: 'Dom A', entry: 'wpisA', title: 'y' }],
      ['entry_move', { board: 'Dom A', entry: 'wpisA', target_column: 'DONE' }],
      ['entry_delete', { board: 'Dom A', entry: 'wpisA' }],
      ['comment_add', { board: 'Dom A', entry: 'wpisA', text: 'x' }],
      ['comment_edit', { board: 'Dom A', comment_id: 'c1', text: 'x' }],
      ['comment_delete', { board: 'Dom A', comment_id: 'c1' }],
      ['board_save', { board: 'Dom A', name: 'Nowa' }],
      ['board_delete', { board: 'Dom A', confirm_name: 'Dom A' }],
      ['column_save', { board: 'Dom A', name: 'X' }],
      ['column_delete', { board: 'Dom A', column_id: 'DONE', target_column_id: 'READY' }],
      ['tag_save', { board: 'Dom A', name: 'x', color: '#aabbcc' }],
      ['tag_delete', { board: 'Dom A', name: 'x' }],
    ] as const)
      expect(await (await tool(name))(args, guest.ctx), name).toMatchObject({ error: 'forbidden', message: 'Brak uprawnień do tej tablicy.' })
    expect(JSON.stringify(guest.store)).toBe(before)

    const editor = house(bartek)
    const editorBefore = JSON.stringify(editor.store)
    for (const [name, args] of [
      ['board_save', { board: 'Dom A', name: 'Nowa' }],
      ['board_delete', { board: 'Dom A', confirm_name: 'Dom A' }],
      ['column_save', { board: 'Dom A', name: 'X' }],
      ['column_delete', { board: 'Dom A', column_id: 'DONE', target_column_id: 'READY' }],
      ['tag_save', { board: 'Dom A', name: 'x', color: '#aabbcc' }],
      ['tag_delete', { board: 'Dom A', name: 'x' }],
    ] as const)
      expect((await (await tool(name))(args, editor.ctx)).error, name).toBe('forbidden')
    expect(JSON.stringify(editor.store)).toBe(editorBefore)
  })
  it('a guest cannot create a board', async () => {
    const { ctx, values } = house(celina)
    expect(await (await tool('board_save'))({ name: 'Moja' }, ctx)).toEqual({ error: 'forbidden', message: 'Goście nie zakładają tablic.' })
    expect(values('boards')).toHaveLength(2)
  })
  it('a member creates a board owned by them; the household partition gets it, the account none', async () => {
    const { ctx, values, store } = house(bartek)
    const res = await (await tool('board_save'))({ name: 'Moja' }, ctx)
    expect(res).toMatchObject({ created: true, place: 'dom Dom Test' })
    const created = values('boards').find((b: any) => b.name === 'Moja') as any
    expect(created.ownerId).toBe('bartek')
    expect(created.members).toEqual([expect.objectContaining({ userId: 'bartek', role: 'editor', name: 'Bartek' })])
    expect(store.user.boards).toBeUndefined()
  })
  it('an owner edit keeps ownerId and drops people who left', async () => {
    const { ctx, values } = house(ania, { members: [ania, bartek] })
    await (await tool('board_save'))({ board: 'Dom A', name: 'Dom A+' }, ctx)
    const saved = values('boards').find((b: any) => b.id === boardA.id) as any
    expect(saved.ownerId).toBe('ania')
    expect(saved.members.map((m: any) => m.userId)).toEqual(['ania', 'bartek'])
  })
  it('a household admin manages a board they are not on', async () => {
    const { ctx, values } = house(admin)
    expect((await (await tool('boards'))({}, ctx)).boards.map((b: any) => [b.name, b.managedAsAdmin])).toEqual([['Dom A', true], ['Dom B', true]])
    expect((await (await tool('column_save'))({ board: 'Dom A', name: 'Review' }, ctx)).saved).toBe(true)
    expect((values('boards').find((b: any) => b.id === boardA.id) as any).columns.some((c: any) => c.name === 'Review')).toBe(true)
  })
  it('entries and comments carry who wrote them, signed per person', async () => {
    const a = house(ania)
    const b = house(bartek, { household: { id: 'h1', name: 'Dom Test', myRole: 'Member' } })
    await (await tool('entry_add'))({ board: 'Dom A', title: 'Od Ani' }, a.ctx)
    const added = a.values('entries').find((e: any) => e.title === 'Od Ani') as any
    expect(added).toMatchObject({ authorId: 'ania', authorName: 'Ania', createdByAssistant: true })
    expect(a.values('activities')[0]).toMatchObject({ actorId: 'ania', by: 'Ania', isAssistant: true })
    await (await tool('comment_add'))({ board: 'Dom A', entry: 'wpisA', text: 'hej' }, b.ctx)
    const c = b.values('comments').find((x: any) => x.text === 'hej') as any
    expect(c).toMatchObject({ authorId: 'bartek', authorName: 'Bartek', isAssistant: true })
    await (await tool('entry_move'))({ board: 'Dom A', entry: 'wpisA', target_column: 'DONE' }, a.ctx)
    expect((a.values('entries').find((e: any) => e.id === 'wpisA') as any).history[0]).toMatchObject({ by: 'JARVIS · w imieniu Ania', byUserId: 'ania' })
    // the settings name wins over the household name
    const named = house(ania)
    named.store.user.settings.config.value.authorName = 'Aneta'
    await (await tool('comment_add'))({ board: 'Dom A', entry: 'wpisA', text: 'x' }, named.ctx)
    expect(named.values('comments').some((x: any) => x.authorName === 'Aneta')).toBe(true)
  })
  it('an editor changes only their own comments; the owner and an admin any', async () => {
    const bart = house(bartek)
    const edit = await tool('comment_edit')
    expect(await edit({ board: 'Dom A', comment_id: 'c1', text: 'x' }, bart.ctx)).toMatchObject({ error: 'forbidden', message: expect.stringContaining('cudzego komentarza') })
    expect((await (await tool('comment_delete'))({ board: 'Dom A', comment_id: 'c1' }, bart.ctx)).error).toBe('forbidden')
    expect((await edit({ board: 'Dom A', comment_id: 'c2', text: 'moje' }, bart.ctx)).updated).toBe(true)
    expect((await (await tool('comment_delete'))({ board: 'Dom A', comment_id: 'c2' }, bart.ctx)).deleted).toBe(true)
    const an = house(ania)
    expect((await edit({ board: 'Dom A', comment_id: 'c2', text: 'poprawione' }, an.ctx)).updated).toBe(true)
    const ad = house(admin)
    expect((await (await tool('comment_delete'))({ board: 'Dom A', comment_id: 'c1' }, ad.ctx)).deleted).toBe(true)
  })
  it('board_delete also removes the board activities and stays in the call budget', async () => {
    const { ctx, store, values } = house(ania)
    store.household.activities = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`a${i}`, { value: { id: `a${i}`, boardId: boardA.id, at: NOW }, version: 1 }]))
    expect((await (await tool('board_delete'))({ board: 'Dom A', confirm_name: 'Dom A' }, ctx)).deleted).toBe(true)
    expect(values('activities')).toHaveLength(0)
    expect(values('boards').map((b: any) => b.name)).toEqual(['Dom B'])
  })
  it('a data conflict becomes a conflict answer', async () => {
    const { ctx, store } = house(ania)
    const list = ctx.data.list
    ctx.data.list = async (c: string, s: string) => {
      const docs = await list(c, s)
      if (c === 'boards') store.household.boards[boardA.id].version++
      return docs
    }
    expect(await (await tool('column_save'))({ board: 'Dom A', name: 'X' }, ctx)).toEqual({ error: 'conflict', message: 'Wpis zmienił się w międzyczasie.' })
  })
  it('settings are always read from the user partition', async () => {
    const { ctx } = house(ania)
    const spy: string[] = []
    const get = ctx.data.get
    ctx.data.get = async (c: string, k: string, s: string) => (spy.push(`${c}:${s}`), get(c, k, s))
    await (await tool('comment_add'))({ board: 'Dom A', entry: 'wpisA', text: 'x' }, ctx)
    expect(spy).toEqual(['settings:user'])
  })
})

describe('1.0 account installations keep working', () => {
  it('reads and writes the user partition with no ownerId or members', async () => {
    const old = createBoardDoc({ name: 'Stara' }, NOW)
    const { ctx, values, store } = makeCtx({ boards: { [old.id]: old }, entries: {} })
    expect((await (await tool('boards'))({}, ctx)).boards[0]).toMatchObject({ name: 'Stara', place: 'moje konto', target: 'user', role: 'owner' })
    await (await tool('entry_add'))({ board: 'Stara', title: 'Nowy' }, ctx)
    expect(values('entries')).toHaveLength(1)
    expect(store.household.boards).toBeUndefined()
    await (await tool('board_save'))({ board: 'Stara', name: 'Stara 2' }, ctx)
    const saved = values('boards')[0] as any
    expect(saved.name).toBe('Stara 2')
    expect(saved.ownerId).toBeUndefined()
    expect(saved.members).toBeUndefined()
  })
  it('a 1.0 comment without authorId can be edited on the account', async () => {
    const old = createBoardDoc({ name: 'Stara' }, NOW)
    const e = entry('e', old)
    const c = { id: 'c', boardId: old.id, entryId: 'e', authorName: 'Adrian', isAssistant: false, text: 'x', createdAt: NOW, updatedAt: NOW }
    const { ctx, values } = makeCtx({ boards: { [old.id]: old }, entries: { [`${old.id}_e`]: e }, comments: { e_c: c } })
    expect((await (await tool('comment_edit'))({ board: 'Stara', comment_id: 'c', text: 'y' }, ctx)).updated).toBe(true)
    expect((values('comments')[0] as any).text).toBe('y')
  })
})
