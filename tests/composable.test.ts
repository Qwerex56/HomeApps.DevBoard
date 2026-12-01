import { effectScope, nextTick, shallowRef } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createBoardDoc } from '../tools-src/lib.js'

const NOW = '2026-12-01T10:00:00.000Z'
const state = vi.hoisted(() => ({ homemix: null as any, context: null as any, loaded: null as any }))

vi.mock('@home-apps/vue', () => ({
  useHomeMix: () => ({ homemix: state.homemix, context: state.context, ready: { value: true }, loaded: state.loaded }),
}))

const { createDevBoard, useDevData } = await import('../src/composables/useDevBoard')

const ania = { id: 'ania', name: 'Ania', avatarUrl: null, role: 'Member' as const }
const bartek = { id: 'bartek', name: 'Bartek', avatarUrl: null, role: 'Member' as const }
const celina = { id: 'celina', name: 'Celina', avatarUrl: null, role: 'Guest' as const }
const member = (u: { id: string; name: string }, role: 'editor' | 'viewer') => ({ userId: u.id, role, name: u.name, avatarUrl: null, addedAt: NOW })

function setup(opts: { target?: 'Household' | 'User'; role?: 'Guest' | 'Member' | 'Admin' | 'Owner'; me?: { id: string; name: string }; boards?: any[]; entries?: any[]; members?: any[]; slowContext?: boolean }) {
  const target = opts.target ?? 'Household'
  const me = opts.me ?? { id: 'ania', name: 'Ania' }
  const ctx = { installation: { id: 'i', target }, household: target === 'Household' ? { id: 'h', name: 'Dom', myRole: opts.role ?? 'Member' } : null, user: me }
  const docs = (opts.boards ?? []).map((b) => ({ key: b.id, value: b, version: 1, updatedBy: '', updatedAt: '' }))
  const calls: { list: [string, string | undefined][]; put: any[] } = { list: [], put: [] }
  state.context = shallowRef(opts.slowContext ? null : ctx)
  let release: () => void = () => undefined
  state.loaded = opts.slowContext ? new Promise<void>((r) => (release = () => ((state.context.value = ctx), r()))) : Promise.resolve(ctx)
  const members = vi.fn(async () => opts.members ?? [ania, bartek, celina])
  state.homemix = {
    data: {
      list: async (name: string, scope?: string) => (calls.list.push([name, scope]), name === 'boards' ? [...docs] : name === 'entries' ? (opts.entries ?? []).map((e) => ({ key: `${e.boardId}_${e.id}`, value: e, version: 1, updatedBy: '', updatedAt: '' })) : []),
      put: async (...args: any[]) => {
        calls.put.push(args)
        if (args[0] === 'boards') {
          const at = docs.findIndex((d) => d.key === args[1])
          docs[at] = { ...docs[at], value: JSON.parse(JSON.stringify(args[2])), version: docs[at].version + 1 }
        }
        return { version: 2 }
      },
      delete: async () => undefined,
    },
    members,
    on: () => () => undefined,
    push: vi.fn(),
    toast: vi.fn(async () => undefined),
  }
  return { calls, members, release }
}
const flush = async () => {
  for (let i = 0; i < 6; i++) await Promise.resolve()
  await nextTick()
}
const inScope = <T>(fn: () => T) => effectScope().run(fn)!

beforeEach(() => {
  ;(globalThis as any).window = { location: { hash: '' }, fetch: vi.fn() }
  ;(globalThis as any).history = { replaceState: vi.fn() }
})

describe('useDevData scopes', () => {
  it('waits for the context, then reads the household partition (and settings from user)', async () => {
    const w = setup({ slowContext: true })
    inScope(() => useDevData())
    await flush()
    expect(w.calls.list).toEqual([])
    w.release()
    await flush()
    const scopes = Object.fromEntries(w.calls.list.map(([n, s]) => [n + (n === 'settings' ? `:${s}` : ''), s]))
    expect(scopes.boards).toBe('household')
    expect(scopes.entries).toBe('household')
    expect(scopes.link_cache).toBe('household')
    expect(scopes['settings:user']).toBe('user')
    expect(scopes['settings:household']).toBe('household')
  })
  it('an account reads user only and never asks for household settings or members', async () => {
    const w = setup({ target: 'User' })
    inScope(() => useDevData())
    await flush()
    expect(w.calls.list.every(([, s]) => s === 'user')).toBe(true)
    expect(w.members).not.toHaveBeenCalled()
  })
  it('never asks a Guest for members; a Member does', async () => {
    const guest = setup({ role: 'Guest', me: { id: 'celina', name: 'Celina' } })
    const g = inScope(() => useDevData())!
    await flush()
    expect(guest.members).not.toHaveBeenCalled()
    expect(g.liveMembers.value).toBeNull()
    const member = setup({ role: 'Member' })
    const m = inScope(() => useDevData())!
    await flush()
    expect(member.members).toHaveBeenCalledTimes(1)
    expect(m.liveMembers.value).toHaveLength(3)
  })
})

describe('household board operations', () => {
  const board = () => ({ ...createBoardDoc({ name: 'Dom A' }, NOW, { id: 'ania', name: 'Ania' }), members: [member(ania, 'editor'), member(bartek, 'viewer')] })

  async function open(extra: Parameters<typeof setup>[0] = {}) {
    const b = board()
    const w = setup({ boards: [b], ...extra })
    const dev = inScope(() => createDevBoard())!
    await flush()
    dev.selectBoard(b.id)
    await flush()
    return { w, dev, b }
  }
  const saved = (w: ReturnType<typeof setup>) => w.calls.put.filter((p) => p[0] === 'boards').at(-1)![2]

  it('promotes a viewer to editor when ownership moves, in one write with the version', async () => {
    const { w, dev, b } = await open()
    expect(await dev.transferBoardOwnership('bartek')).toBe(true)
    const doc = saved(w)
    expect(doc.ownerId).toBe('bartek')
    expect(doc.members.find((m: any) => m.userId === 'bartek').role).toBe('editor')
    expect(doc.members.find((m: any) => m.userId === 'ania').role).toBe('editor')
    expect(w.calls.put.at(-1)![3]).toMatchObject({ scope: 'household', version: 1 })
    expect(b.ownerId).toBe('ania')
  })
  it('refuses to hand the board to the owner again or to a guest', async () => {
    const { w, dev } = await open()
    expect(await dev.transferBoardOwnership('ania')).toBe(false)
    expect(await dev.transferBoardOwnership('celina')).toBe(false)
    expect(w.calls.put.filter((p) => p[0] === 'boards')).toHaveLength(0)
  })
  it('refuses to remove the active owner, forces a guest to be a viewer', async () => {
    const { w, dev } = await open()
    expect(await dev.removeBoardMember('ania')).toBe(false)
    expect(await dev.addBoardMember('celina', 'editor')).toBe(true)
    expect(saved(w).members.find((m: any) => m.userId === 'celina').role).toBe('viewer')
    expect(await dev.setBoardMemberRole('celina', 'editor')).toBe(true)
    expect(saved(w).members.find((m: any) => m.userId === 'celina').role).toBe('viewer')
  })
  it('lets an editor member see but not manage', async () => {
    const b = { ...board(), ownerId: 'ania', members: [member(ania, 'editor'), member(bartek, 'editor')] }
    const w = setup({ boards: [b], me: { id: 'bartek', name: 'Bartek' } })
    const dev = inScope(() => createDevBoard())!
    await flush()
    dev.selectBoard(b.id)
    await flush()
    expect(dev.boardAccess.value).toMatchObject({ canView: true, canEdit: true, canManage: false })
    expect(await dev.addBoardMember('celina', 'viewer')).toBe(false)
    expect(w.calls.put.filter((p) => p[0] === 'boards')).toHaveLength(0)
  })
  it('a person outside the board sees "no access" for its address and nothing else', async () => {
    const b = board()
    setup({ boards: [b], me: { id: 'dorota', name: 'Dorota' }, members: [ania, bartek, { id: 'dorota', name: 'Dorota', avatarUrl: null, role: 'Member' }] })
    ;(globalThis as any).window.location.hash = `#/?board=${b.id}`
    const dev = inScope(() => createDevBoard())!
    await flush()
    await flush()
    expect(dev.board.value).toBeNull()
    expect(dev.visibleBoards.value).toHaveLength(0)
    expect(dev.inaccessibleBoardId.value).toBe(b.id)
  })
  it('shows no entries of a board the person cannot open', async () => {
    const b = board()
    const e = { id: 'e1', boardId: b.id, columnId: b.columns[0].id, order: 0, title: 't', tags: [], links: [], history: [], createdAt: NOW, updatedAt: NOW }
    const outsider = { id: 'dorota', name: 'Dorota', avatarUrl: null, role: 'Member' as const }
    setup({ boards: [b], entries: [e], me: { id: 'dorota', name: 'Dorota' }, members: [ania, bartek, outsider] })
    ;(globalThis as any).window.location.hash = `#/?board=${b.id}`
    const dev = inScope(() => createDevBoard())!
    await flush()
    await flush()
    expect(dev.board.value).toBeNull()
    expect(dev.boardEntries.value).toEqual([])
  })
  it('a Guest keeps GitHub states of the session in memory and never writes link_cache', async () => {
    const b = { ...board(), members: [member(celina, 'viewer')] }
    const w = setup({ boards: [b], role: 'Guest', me: { id: 'celina', name: 'Celina' } })
    const dev = inScope(() => createDevBoard())!
    await flush()
    expect(dev.cacheDocs.value).toEqual([])
    expect(w.calls.put).toEqual([])
    expect(dev.canCreateBoard.value).toBe(false)
  })
})

describe('write guards of the composable', () => {
  const refused = 'Brak uprawnień do tej tablicy.'
  async function as(role: 'viewer' | 'editor', userId = 'bartek') {
    const b = { ...createBoardDoc({ name: 'Dom A' }, NOW, { id: 'ania', name: 'Ania' }), members: [member(ania, 'editor'), member(bartek, role)] }
    const w = setup({ boards: [b], me: { id: userId, name: 'Bartek' } })
    const dev = inScope(() => createDevBoard())!
    await flush()
    dev.selectBoard(b.id)
    await flush()
    return { w, dev, b }
  }
  const writes = (w: ReturnType<typeof setup>) => w.calls.put.filter((p) => ['boards', 'entries', 'comments', 'settings'].includes(p[0]))

  it('a viewer cannot change anything', async () => {
    const { w, dev, b } = await as('viewer')
    const e: any = { id: 'e1', boardId: b.id, columnId: b.columns[0].id, order: 0, title: 't', tags: [], links: [], history: [], createdAt: NOW, updatedAt: NOW }
    const col = b.columns[0].id
    const results = [
      await dev.addEntry('Nowy'), await dev.updateEntry(e, { title: 'x', description: '', tags: [], links: '' }), await dev.moveEntry(e, col, 0), await dev.deleteEntry(e),
      await dev.addComment(e, 'hej'), await dev.updateBoard({ name: 'Inna' }), await dev.deleteBoard(b), await dev.addColumn('K'), await dev.renameColumn(col, 'K'),
      await dev.moveColumn(col, 1), await dev.setEntryColumn(col), await dev.deleteColumn(col, b.columns[1].id), await dev.addTag('x', '#fff'), await dev.toggleTagHidden('x'),
      await dev.deleteTag('x'), await dev.saveHouseholdWidget(b.id),
    ]
    expect(results.every((r) => r === false)).toBe(true)
    expect(writes(w)).toHaveLength(0)
  })
  it('an editor works on entries but cannot manage the board', async () => {
    const { w, dev, b } = await as('editor')
    expect(await dev.addEntry('Nowy')).toBe(true)
    expect(writes(w).filter((p) => p[0] === 'entries')).toHaveLength(1)
    expect(await dev.addColumn('K')).toBe(false)
    expect(await dev.updateBoard({ name: 'Inna' })).toBe(false)
    expect(await dev.deleteBoard(b)).toBe(false)
    expect(await dev.deleteTag('x')).toBe(false)
    expect(await dev.saveHouseholdWidget(b.id)).toBe(false)
    expect(writes(w).filter((p) => p[0] !== 'entries')).toHaveLength(0)
  })
  it.each(['viewer', 'editor'] as const)('a %s is refused every member and ownership action', async (role) => {
    const { w, dev } = await as(role)
    const results = [
      await dev.addBoardMember('celina', 'viewer'),
      await dev.setBoardMemberRole('ania', 'viewer'),
      await dev.removeBoardMember('bartek'),
      await dev.transferBoardOwnership('bartek'),
    ]
    expect(results).toEqual([false, false, false, false])
    expect(writes(w)).toHaveLength(0)
    expect(state.homemix.toast).toHaveBeenCalledWith(refused, 'error')
  })
  it('an editor is refused member actions on the board even on her own row', async () => {
    const { w, dev } = await as('editor')
    expect(await dev.setBoardMemberRole('bartek', 'viewer')).toBe(false)
    expect(await dev.removeBoardMember('bartek')).toBe(false)
    expect(writes(w)).toHaveLength(0)
  })
  describe('comment rights', () => {
    const comment = (authorId: string) => ({ id: `c-${authorId}`, boardId: 'b', entryId: 'e', authorId, authorName: authorId, isAssistant: false, text: 'stary', createdAt: NOW, updatedAt: NOW }) as any
    it("an editor cannot edit or delete another person's comment", async () => {
      const { w, dev } = await as('editor')
      const theirs = comment('ania')
      expect(dev.canModifyComment(theirs)).toBe(false)
      expect(await dev.editComment(theirs, 'nowy')).toBe(false)
      expect(await dev.deleteComment(theirs)).toBe(false)
      expect(writes(w)).toHaveLength(0)
      expect(state.homemix.toast).toHaveBeenCalledWith('Brak uprawnień do tej tablicy: edytor nie może zmieniać cudzego komentarza.', 'error')
    })
    it('an editor can edit and delete their own comment', async () => {
      const { w, dev } = await as('editor')
      const own = comment('bartek')
      expect(dev.canModifyComment(own)).toBe(true)
      expect(await dev.editComment(own, 'nowy')).toBe(true)
      expect(await dev.deleteComment(own)).toBe(true)
      expect(writes(w).filter((p) => p[0] === 'comments')).toHaveLength(1)
    })
    it('the board manager can edit and delete any comment', async () => {
      const b = { ...createBoardDoc({ name: 'Dom A' }, NOW, { id: 'ania', name: 'Ania' }), members: [member(ania, 'editor'), member(bartek, 'viewer')] }
      const w = setup({ boards: [b], me: { id: 'ania', name: 'Ania' } })
      const dev = inScope(() => createDevBoard())!
      await flush()
      dev.selectBoard(b.id)
      await flush()
      expect(dev.boardAccess.value.canManage).toBe(true)
      const theirs = comment('bartek')
      expect(dev.canModifyComment(theirs)).toBe(true)
      expect(await dev.editComment(theirs, 'poprawka')).toBe(true)
      expect(await dev.deleteComment(theirs)).toBe(true)
      expect(writes(w).filter((p) => p[0] === 'comments')).toHaveLength(1)
    })
  })
  it('the owner of a 1.0 account board still does everything', async () => {
    const b = createBoardDoc({ name: 'Moja' }, NOW)
    const w = setup({ target: 'User', boards: [b] })
    const dev = inScope(() => createDevBoard())!
    await flush()
    dev.selectBoard(b.id)
    await flush()
    expect(await dev.addEntry('Nowy')).toBe(true)
    expect(await dev.addColumn('K')).toBe(true)
    expect(await dev.updateBoard({ name: 'Inna' })).toBe(true)
    expect(writes(w).length).toBeGreaterThanOrEqual(3)
  })
})
