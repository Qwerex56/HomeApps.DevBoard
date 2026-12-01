import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
  CHUNK, authorLabel, chunkText, commentLabel, createBoardDoc, fitList, linkKind, orderAt, pageOf, parseBatch, parseGithubUrl,
  parseLinks, parseSince, putIn, renderMarkdown, resolveRef, resolveTags, sha256Hex, FALLBACK_AUTHOR,
} from '../tools-src/lib.js'

const NOW = '2026-11-29T10:00:00.000Z'

describe('sha256Hex', () => {
  it('matches the known vectors, UTF-8 included', () => {
    expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
    expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855')
    for (const text of ['zażółć gęślą jaźń 😀', 'a'.repeat(55), 'a'.repeat(56), 'a'.repeat(1000), 'https://github.com/o/r/pull/1'])
      expect(sha256Hex(text)).toBe(createHash('sha256').update(text).digest('hex'))
  })
})

describe('parseGithubUrl', () => {
  it('recognises repo, pull request, issue and commit', () => {
    expect(parseGithubUrl('https://github.com/o/r')).toMatchObject({ kind: 'repo', api: 'https://api.github.com/repos/o/r' })
    expect(parseGithubUrl('https://github.com/o/r.git')?.repo).toBe('r')
    expect(parseGithubUrl('https://github.com/o/r/pull/12/files')).toMatchObject({ kind: 'pr', ref: '12', api: 'https://api.github.com/repos/o/r/pulls/12' })
    expect(parseGithubUrl('https://github.com/o/r/issues/3')).toMatchObject({ kind: 'issue', api: 'https://api.github.com/repos/o/r/issues/3' })
    expect(parseGithubUrl('https://github.com/o/r/commit/abcdef1234')).toMatchObject({ kind: 'commit' })
  })
  it('treats other hosts and malformed refs as plain links', () => {
    expect(linkKind('https://gitlab.com/o/r/-/merge_requests/1')).toBe('link')
    expect(linkKind('https://github.com/o/r/pull/abc')).toBe('link')
    expect(linkKind('https://github.com/o/r/commit/zzz')).toBe('link')
    expect(linkKind('https://example.com')).toBe('link')
  })
})

describe('parseLinks', () => {
  it('splits, dedupes, drops non-http and caps at 10', () => {
    const links = parseLinks('https://github.com/o/r/pull/1, https://github.com/o/r/pull/1 ftp://x.y not-a-url https://example.com')
    expect(links.map((l: any) => l.kind)).toEqual(['pr', 'link'])
    const many = parseLinks(Array.from({ length: 15 }, (_, i) => `https://example.com/${i}`))
    expect(many).toHaveLength(10)
  })
  it('accepts a JSON array and keeps known state', () => {
    const known = [{ url: 'https://example.com/a', kind: 'link', summary: 'x' }]
    expect(parseLinks('["https://example.com/a"]', known)[0].summary).toBe('x')
  })
})

describe('resolveRef', () => {
  const items = [
    { id: 'a1', name: 'Projekt A' },
    { id: 'b2', name: 'Projekt B' },
    { id: 'c3', name: 'Inne' },
  ]
  const r = (ref: string) => resolveRef(items, ref, (x: any) => x.id, (x: any) => x.name, 'board')
  it('prefers id, then exact name, then a unique part', () => {
    expect(r('b2').item.name).toBe('Projekt B')
    expect(r('projekt a').item.id).toBe('a1')
    expect(r('inn').item.id).toBe('c3')
  })
  it('lists candidates when several match', () => {
    const res = r('Projekt')
    expect(res.error).toBe('ambiguous')
    expect(res.candidates).toEqual([{ id: 'a1', name: 'Projekt A' }, { id: 'b2', name: 'Projekt B' }])
  })
  it('reports not_found', () => {
    expect(r('zzz').error).toBe('not_found')
    expect(r('').error).toBe('not_found')
  })
})

describe('ordering', () => {
  const s = [{ order: 1 }, { order: 2 }, { order: 5 }]
  it('places at the top, middle and end', () => {
    expect(orderAt(s, 0)).toBe(0)
    expect(orderAt(s, 1)).toBe(1.5)
    expect(orderAt(s, 3)).toBe(6)
    expect(orderAt([], 0)).toBe(0)
  })
})

describe('board and tags', () => {
  it('creates the default columns, tags and entry column', () => {
    const b = createBoardDoc({ name: ' X ' }, NOW)
    expect(b.name).toBe('X')
    expect(b.columns.map((c: any) => c.name)).toEqual(['DRAFT', 'READY', 'WORKING ON', 'DONE'])
    expect(b.entryColumnId).toBe(b.columns[0].id)
    expect(b.tags).toHaveLength(10)
  })
  it('resolves tag names and rejects unknown ones', () => {
    const b = createBoardDoc({ name: 'X' }, NOW)
    expect(resolveTags(b, 'bug, Pomysł').ids).toEqual(['bug', 'pomysl'])
    expect(resolveTags(b, 'nope').error).toBe('validation')
  })
})

describe('signatures', () => {
  it('uses authorName or the fallback', () => {
    expect(authorLabel({ authorName: 'Adrian' })).toBe('Adrian')
    expect(authorLabel({ authorName: '  ' })).toBe(FALLBACK_AUTHOR)
    expect(authorLabel(undefined)).toBe(FALLBACK_AUTHOR)
  })
  it('labels assistant comments', () => {
    expect(commentLabel({ isAssistant: true, authorName: 'Adrian' })).toBe('JARVIS · w imieniu Adrian')
    expect(commentLabel({ isAssistant: true, authorName: FALLBACK_AUTHOR })).toBe(FALLBACK_AUTHOR)
    expect(commentLabel({ isAssistant: false, authorName: 'Ola' })).toBe('Ola')
  })
})

describe('export', () => {
  const board = createBoardDoc({ name: 'Proj', description: 'Opis', repo: 'https://github.com/o/r' }, NOW)
  const [draft, , , done] = board.columns
  const entries = [
    { id: 'e1', boardId: board.id, columnId: draft.id, order: 0, title: 'Pierwszy', description: 'Treść', tags: ['bug'], links: [{ url: 'https://github.com/o/r/pull/1', kind: 'pr' }], history: [], createdAt: NOW, updatedAt: NOW },
    { id: 'e2', boardId: board.id, columnId: done.id, order: 0, title: 'Zrobione', tags: [], links: [], history: [], createdAt: NOW, updatedAt: NOW },
  ]
  const comments = [{ id: 'c1', boardId: board.id, entryId: 'e1', authorName: 'Adrian', isAssistant: true, text: 'Uwaga', createdAt: NOW, updatedAt: NOW }]
  const cache = [{ key: sha256Hex('https://github.com/o/r/pull/1'), value: { url: 'https://github.com/o/r/pull/1', kind: 'pr', state: 'merged', checkedAt: NOW } }]

  it('renders columns, links with state and comments with authors', () => {
    const md = renderMarkdown(board, entries, comments, cache)
    expect(md).toContain('# Proj')
    expect(md).toContain('## DRAFT')
    expect(md).toContain('PR scalony (sprawdzono 2026-11-29 10:00)')
    expect(md).toContain('**JARVIS · w imieniu Adrian**')
    expect(md).toContain('Tagi: bug')
  })
  it('can exclude columns and comments, and group by tag', () => {
    const md = renderMarkdown(board, entries, comments, cache, { excludeColumns: [done.id], noComments: true })
    expect(md).not.toContain('Zrobione')
    expect(md).not.toContain('Uwaga')
    const byTag = renderMarkdown(board, entries, comments, cache, { groupBy: 'tag' })
    expect(byTag).toContain('## bug')
    expect(byTag).toContain('## bez tagu')
  })
  it('chunks above 3800 characters with a page header', () => {
    const text = Array.from({ length: 400 }, (_, i) => `linia numer ${i} ${'x'.repeat(20)}`).join('\n')
    const parts = chunkText(text)
    expect(parts.length).toBeGreaterThan(2)
    expect(parts.every((p) => p.length <= CHUNK)).toBe(true)
    expect(parts.join('\n')).toBe(text)
    const first = pageOf(text, 1) as string
    expect(first.startsWith(`Część 1/${parts.length} (wywołaj z part=2, aby pobrać kolejną):`)).toBe(true)
    expect((pageOf(text, parts.length) as string).startsWith(`Część ${parts.length}/${parts.length}:`)).toBe(true)
    expect((pageOf(text, 99) as any).error).toBe('validation')
  })
  it('splits a single huge line', () => {
    expect(chunkText('y'.repeat(9000)).map((p) => p.length)).toEqual([3800, 3800, 1400])
  })
})

describe('small helpers', () => {
  it('parseSince defaults to seven days', () => {
    const now = Date.parse(NOW)
    expect(parseSince(undefined, now)).toBe('2026-11-22T10:00:00.000Z')
    expect(parseSince('garbage', now)).toBe('2026-11-22T10:00:00.000Z')
    expect(parseSince('2026-11-28T00:00:00Z', now)).toBe('2026-11-28T00:00:00.000Z')
  })
  it('parseBatch validates JSON, shape and size', () => {
    expect((parseBatch('nope', 10) as any).error).toBe('validation')
    expect((parseBatch('[]', 10) as any).error).toBe('validation')
    expect((parseBatch('[1]', 10) as any).error).toBe('validation')
    expect((parseBatch(JSON.stringify(Array(11).fill({ a: 1 })), 10) as any).error).toBe('validation')
    expect((parseBatch('[{"a":1}]', 10) as any).items).toHaveLength(1)
  })
  it('fitList drops trailing items to fit the budget', () => {
    const out = fitList({ items: Array.from({ length: 50 }, (_, i) => ({ i, t: 'x'.repeat(100) })) }, 'items', 1000)
    expect(JSON.stringify(out).length).toBeLessThanOrEqual(1000)
    expect(out.omitted).toBeGreaterThan(0)
  })
})

describe('putIn conflict codes', () => {
  for (const code of ['homemix.conflict', 'homemix.document_conflict']) {
    it(`answers a conflict for ${code}`, async () => {
      const ctx = { data: { put: async () => { throw Object.assign(new Error('x'), { code }) } } }
      expect(await putIn(ctx, 'boards', 'b', {}, 'household', 1)).toMatchObject({ error: 'conflict' })
    })
  }
})
