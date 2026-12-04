import { effectScope } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import manifest from '../public/homemix.json'
import { createBoardDoc, createEntryDoc } from '../tools-src/lib.js'
import { makeCtx, tool } from './ctx'

const state = vi.hoisted(() => ({ homemix: null as any, context: null as any, loaded: null as any }))
vi.mock('@home-apps/vue', () => ({
  useHomeMix: () => ({ homemix: state.homemix, context: state.context, ready: { value: true }, loaded: state.loaded }),
}))
const { createDevBoard } = await import('../src/composables/useDevBoard')

const NOW = '2026-12-04T10:00:00.000Z'
const board = createBoardDoc({ name: 'Tajny projekt' }, NOW)
const [draft, ready] = board.columns
const entry = createEntryDoc(board, { title: 'Sekretny tytuł' }, [], NOW)
const key = `${board.id}_${entry.id}`
const world = () => makeCtx({ boards: { [board.id]: board }, entries: { [key]: entry } })

/** Every announced event is declared, with exactly the declared data fields and types, and no user text. */
function expectDeclared(events: { type: string; summary: string; data?: Record<string, unknown> }[]) {
  for (const e of events) {
    const declared = manifest.events.publishes.find((p) => p.type === e.type)!
    expect(declared, e.type).toBeDefined()
    const types = Object.fromEntries(Object.entries(declared.data).map(([k, v]) => [k, v!.type]))
    expect(Object.fromEntries(Object.entries(e.data!).map(([k, v]) => [k, typeof v]))).toEqual(types)
    expect(e.summary.length).toBeLessThanOrEqual(256)
    expect(JSON.stringify(e)).not.toMatch(/Tajny|Sekretn|Poufn/)
  }
}

describe('events from the JARVIS tools', () => {
  it('announces add, move, update, comment and delete', async () => {
    const { ctx, published } = world()
    const on = { board: board.id, entry: entry.id }
    await (await tool('entry_add'))({ board: board.id, title: 'Poufne' }, ctx)
    await (await tool('entry_move'))({ ...on, target_column: ready.id }, ctx)
    await (await tool('entry_update'))({ ...on, description: 'Poufny opis' }, ctx)
    await (await tool('comment_add'))({ ...on, text: 'Poufny komentarz' }, ctx)
    await (await tool('entry_delete'))(on, ctx)
    expect(published.map((e) => e.type)).toEqual(['entry.added', 'entry.moved', 'entry.updated', 'comment.added', 'entry.deleted'])
    expect(published[1].data).toEqual({ boardId: board.id, entryId: entry.id, fromColumnId: draft.id, toColumnId: ready.id })
    expect(published[3].data).toMatchObject({ byAssistant: true })
    expectDeclared(published)
  })
  it('announces every entry of a batch, and nothing for a move within a column', async () => {
    const { ctx, published } = world()
    await (await tool('entry_add'))({ board: board.id, batch_json: JSON.stringify([{ title: 'a' }, { title: 'b' }]) }, ctx)
    await (await tool('entry_move'))({ board: board.id, entry: entry.id, target_column: draft.id, target_order: 1 }, ctx)
    expect(published.map((e) => e.type)).toEqual(['entry.added', 'entry.added'])
  })
  it('keeps the change when the announcement is refused', async () => {
    const { ctx, values } = world()
    ctx.events.publish = async () => {
      throw Object.assign(new Error('slow down'), { code: 'rate_limited' })
    }
    expect((await (await tool('entry_add'))({ board: board.id, title: 'x' }, ctx)).created).toBe(1)
    expect(values('entries')).toHaveLength(2)
  })
})

describe('events from the page', () => {
  async function page(publish: (...args: any[]) => Promise<void>) {
    const docs: Record<string, any[]> = {
      boards: [{ key: board.id, value: board, version: 1 }],
      entries: [{ key, value: entry, version: 1 }],
    }
    const context = { installation: { id: 'i', target: 'User' }, household: null, user: { id: 'u1', name: 'Ania' } }
    state.context = { value: context }
    state.loaded = Promise.resolve(context)
    state.homemix = {
      data: { list: async (name: string) => [...(docs[name] ?? [])], put: async () => ({ version: 2 }), delete: async () => undefined },
      members: async () => [],
      on: () => () => undefined,
      push: vi.fn(),
      toast: vi.fn(async () => undefined),
      events: { publish },
    }
    ;(globalThis as any).window = { location: { hash: `#/?board=${board.id}` }, fetch: vi.fn() }
    ;(globalThis as any).history = { replaceState: vi.fn() }
    const dev = effectScope().run(() => createDevBoard())!
    await new Promise((r) => setTimeout(r, 0))
    return dev
  }

  it('announces add, update, move, comment and delete', async () => {
    const published: any[] = []
    const dev = await page(async (type, summary, data) => void published.push({ type, summary, data }))
    expect(await dev.addEntry('Poufne')).toBe(true)
    expect(await dev.updateEntry(entry, { title: 'Poufne', description: '', tags: [], links: '' })).toBe(true)
    expect(await dev.moveEntry(entry, ready.id, 0)).toBe(true)
    expect(await dev.moveEntry(entry, draft.id, 0)).toBe(true)
    expect(await dev.addComment(entry, 'Poufny komentarz')).toBe(true)
    expect(await dev.deleteEntry(entry)).toBe(true)
    expect(published.map((e) => e.type)).toEqual(['entry.added', 'entry.updated', 'entry.moved', 'comment.added', 'entry.deleted'])
    expect(published[3].data).toMatchObject({ byAssistant: false })
    expectDeclared(published)
  })
  it('does not report an error when the announcement is refused', async () => {
    const dev = await page(async () => {
      throw new Error('rate_limited')
    })
    expect(await dev.addEntry('x')).toBe(true)
    expect(state.homemix.toast).not.toHaveBeenCalled()
  })
})
