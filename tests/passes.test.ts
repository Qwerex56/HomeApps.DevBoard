import { describe, expect, it } from 'vitest'
import { createBoardDoc } from '../tools-src/lib.js'
import { makeCtx, tool } from './ctx'

const NOW = '2026-11-29T10:00:00.000Z'
const board: any = createBoardDoc({ name: 'Projekt A' }, NOW)
board.tags.push({ id: 'custom', name: 'wlasny', color: '#fff' })
const [draft, ready] = board.columns
const entry = (id: string, columnId: string, order: number, extra: Record<string, unknown> = {}) => ({
  id, boardId: board.id, columnId, order, title: id, tags: [], links: [], history: [], createdAt: NOW, updatedAt: NOW, ...extra,
})
const comment = (id: string, entryId: string) => ({ id, boardId: board.id, entryId, authorName: 'x', isAssistant: false, text: 't', createdAt: NOW, updatedAt: NOW })
const many = (n: number, f: (i: number) => any, key: (d: any) => string) => Object.fromEntries(Array.from({ length: n }, (_, i) => [key(f(i)), f(i)]))

describe('validation before the first write', () => {
  it('entry_add with a bad tag on item 2 writes nothing', async () => {
    const { ctx, values } = makeCtx({ boards: { [board.id]: board } })
    const res = await (await tool('entry_add'))({ board: board.id, batch_json: JSON.stringify([{ title: 'ok' }, { title: 'bad', tags: 'nope' }]) }, ctx)
    expect(res.error).toBe('validation')
    expect(values('entries')).toHaveLength(0)
    expect(values('activities')).toHaveLength(0)
  })
})

describe('comment_add limit', () => {
  it('is refused at 1000 comments', async () => {
    const comments = many(1000, (i) => comment(`c${i}`, 'a'), (c) => `a_${c.id}`)
    const { ctx, values } = makeCtx({ boards: { [board.id]: board }, entries: { [`${board.id}_a`]: entry('a', draft.id, 0) }, comments })
    const res = await (await tool('comment_add'))({ board: board.id, entry: 'a', text: 'Hej' }, ctx)
    expect(res.error).toBe('validation')
    expect(values('comments')).toHaveLength(1000)
  })
})

describe('deletes in passes', () => {
  it('column_delete moves 200 entries to the target over several calls, then removes the column', async () => {
    const entries = many(200, (i) => entry(`e${i}`, draft.id, i), (e) => `${board.id}_${e.id}`)
    const { ctx, values, store } = makeCtx({ boards: { [board.id]: board }, entries })
    const del = await tool('column_delete')
    const args = { board: board.id, column_id: draft.id, target_column_id: ready.id }
    const first = await del(args, ctx)
    expect(first).toMatchObject({ partial: true, moved: 79, remaining: 121 })
    expect(store.user.boards[board.id].value.columns).toHaveLength(4)
    expect((await del(args, ctx)).partial).toBe(true)
    expect(await del(args, ctx)).toMatchObject({ deleted: true, moved: 42 })
    const all = values('entries') as any[]
    expect(all).toHaveLength(200)
    expect(all.every((e) => e.columnId === ready.id)).toBe(true)
    expect(all.map((e) => e.id)).toHaveLength(new Set(all.map((e) => e.id)).size)
    expect(new Set(all.map((e) => e.order)).size).toBe(200)
    expect(store.user.boards[board.id].value.columns.map((c: any) => c.id)).not.toContain(draft.id)
  })
  it('tag_delete strips a tag from 150 entries over two calls', async () => {
    const entries = many(150, (i) => entry(`e${i}`, draft.id, i, { tags: ['custom'] }), (e) => `${board.id}_${e.id}`)
    const { ctx, values, store } = makeCtx({ boards: { [board.id]: board }, entries })
    const del = await tool('tag_delete')
    expect(await del({ board: board.id, name: 'wlasny' }, ctx)).toMatchObject({ partial: true, remaining: 71 })
    expect(store.user.boards[board.id].value.tags.some((t: any) => t.id === 'custom')).toBe(true)
    expect((await del({ board: board.id, name: 'wlasny' }, ctx)).deleted).toBe(true)
    expect((values('entries') as any[]).every((e) => e.tags.length === 0)).toBe(true)
    expect(store.user.boards[board.id].value.tags.some((t: any) => t.id === 'custom')).toBe(false)
  })
  it('entry_delete with 150 comments takes two calls and keeps the entry until the last', async () => {
    const comments = many(150, (i) => comment(`c${i}`, 'a'), (c) => `a_${c.id}`)
    const { ctx, values } = makeCtx({ boards: { [board.id]: board }, entries: { [`${board.id}_a`]: entry('a', draft.id, 0) }, comments })
    const del = await tool('entry_delete')
    expect(await del({ board: board.id, entry: 'a' }, ctx)).toMatchObject({ partial: true, remaining: 71 })
    expect(values('entries')).toHaveLength(1)
    expect((await del({ board: board.id, entry: 'a' }, ctx)).deleted).toBe(true)
    expect(values('entries')).toHaveLength(0)
    expect(values('comments')).toHaveLength(0)
  })
})

describe('bulk deletes keep the entry version', () => {
  const stale = (ctx: any) => {
    const list = ctx.data.list
    ctx.data.list = async (c: string, ...rest: any[]) => (await list(c, ...rest)).map((d: any) => (c === 'entries' ? { ...d, version: 99 } : d))
  }
  it('column_delete answers a conflict when an entry changed meanwhile', async () => {
    const { ctx, values } = makeCtx({ boards: { [board.id]: board }, entries: { [`${board.id}_a`]: entry('a', draft.id, 0) } })
    stale(ctx)
    const res = await (await tool('column_delete'))({ board: board.id, column_id: draft.id, target_column_id: ready.id }, ctx)
    expect(res.error).toBe('conflict')
    expect(values('boards')[0].columns).toHaveLength(board.columns.length)
  })
  it('tag_delete answers a conflict when an entry changed meanwhile', async () => {
    const { ctx, values } = makeCtx({ boards: { [board.id]: board }, entries: { [`${board.id}_a`]: entry('a', draft.id, 0, { tags: ['custom'] }) } })
    stale(ctx)
    const res = await (await tool('tag_delete'))({ board: board.id, name: 'custom' }, ctx)
    expect(res.error).toBe('conflict')
    expect(values('boards')[0].tags.some((t: any) => t.id === 'custom')).toBe(true)
  })
})
