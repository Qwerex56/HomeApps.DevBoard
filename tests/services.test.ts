import { describe, expect, it, vi } from 'vitest'
import { BACKOFF_MS, backoffActive, cacheKey, interpret, isFresh, refreshLinks, type LinkCacheDoc } from '../src/services/github'
import { renderSafe } from '../src/services/markdown'
import { watchAssistant } from '../src/services/assistantWatch'

const NOW = Date.parse('2026-11-29T10:00:00Z')

describe('github state', () => {
  it('interprets PRs, issues, commits and repos', () => {
    expect(interpret('pr', { state: 'closed', merged: true, title: 'T' })).toEqual({ state: 'merged', summary: 'T' })
    expect(interpret('pr', { state: 'open', draft: true, title: 'T' }).state).toBe('draft')
    expect(interpret('pr', { state: 'closed', title: 'T' }).state).toBe('closed')
    expect(interpret('issue', { state: 'open', title: 'I' }).state).toBe('open')
    expect(interpret('commit', { commit: { message: 'first\nsecond' } }).summary).toBe('first')
    expect(interpret('repo', { description: 'desc' }).summary).toBe('desc')
  })
  it('knows what is fresh and what is backed off', () => {
    expect(isFresh(new Date(NOW - 9 * 60_000).toISOString(), NOW)).toBe(true)
    expect(isFresh(new Date(NOW - 11 * 60_000).toISOString(), NOW)).toBe(false)
    expect(isFresh(undefined, NOW)).toBe(false)
    expect(backoffActive(new Date(NOW + 1000).toISOString(), NOW)).toBe(true)
    expect(backoffActive(new Date(NOW - 1000).toISOString(), NOW)).toBe(false)
  })

  const url = 'https://github.com/o/r/pull/1'
  const base = () => {
    const saved: LinkCacheDoc[] = []
    const setBackoff = vi.fn(async () => undefined)
    return { saved, setBackoff, input: { urls: [url, 'https://example.com'], cache: new Map<string, LinkCacheDoc>(), now: NOW, save: async (d: LinkCacheDoc) => void saved.push(d), setBackoff } }
  }
  it('fetches stale links with the token and saves them', async () => {
    const { saved, input } = base()
    const fetchFn = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ state: 'open', title: 'T' }) }))
    const res = await refreshLinks({ ...input, token: 'tok', fetchFn })
    expect(res.checked).toBe(1)
    expect(fetchFn).toHaveBeenCalledWith('https://api.github.com/repos/o/r/pulls/1', { headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer tok' } })
    expect(saved[0]).toMatchObject({ url, kind: 'pr', state: 'open', summary: 'T' })
  })
  it('skips fresh links unless forced', async () => {
    const { input } = base()
    input.cache.set(cacheKey(url), { url, kind: 'pr', state: 'open', checkedAt: new Date(NOW - 60_000).toISOString() })
    const fetchFn = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ state: 'closed' }) }))
    expect((await refreshLinks({ ...input, fetchFn })).checked).toBe(0)
    expect((await refreshLinks({ ...input, fetchFn, force: true })).checked).toBe(1)
  })
  it('starts a 15 minute backoff on 403 and sends no more requests while it lasts', async () => {
    const { input, setBackoff } = base()
    const fetchFn = vi.fn(async () => ({ ok: false, status: 403, json: async () => ({}) }))
    const res = await refreshLinks({ ...input, fetchFn })
    expect(res.rateLimited).toBe(true)
    expect(setBackoff).toHaveBeenCalledWith(new Date(NOW + BACKOFF_MS).toISOString())
    fetchFn.mockClear()
    const again = await refreshLinks({ ...input, fetchFn, backoffUntil: new Date(NOW + BACKOFF_MS).toISOString(), force: true })
    expect(again.skipped).toBe(true)
    expect(fetchFn).not.toHaveBeenCalled()
  })
  it('marks 404 as unavailable', async () => {
    const { saved, input } = base()
    await refreshLinks({ ...input, fetchFn: async () => ({ ok: false, status: 404, json: async () => ({}) }) })
    expect(saved[0].summary).toBe('niedostępny')
  })
})

describe('renderSafe', () => {
  it('escapes HTML and drops images and non-http links', () => {
    const html = renderSafe('<script>alert(1)</script> ![x](https://e.com/a.png) [a](javascript:alert(1))')
    expect(html).not.toContain('<script>')
    expect(html).not.toContain('<img')
    expect(html).not.toContain('href="javascript')
  })
  it('renders bold, code, lists and links', () => {
    const html = renderSafe('**b** `c`\n- one\n- two\n[l](https://e.com)')
    expect(html).toContain('<strong>b</strong>')
    expect(html).toContain('<code>c</code>')
    expect(html).toContain('<ul><li>one</li><li>two</li></ul>')
    expect(html).toContain('<a href="https://e.com"')
  })
})

describe('watchAssistant', () => {
  function setup(activity: any, pushEnabled: boolean) {
    let listener: (e: any) => Promise<void> = async () => undefined
    const push = vi.fn(async () => 1)
    const markNew = vi.fn()
    const homemix = {
      on: (_: string, l: any) => ((listener = l), () => undefined),
      push,
      data: { get: async () => (activity ? { key: 'k', value: activity, version: 1, updatedBy: '', updatedAt: '' } : null) },
    } as any
    watchAssistant({ homemix, pushEnabled: () => pushEnabled, markNew })
    return { fire: (e: any) => listener(e), push, markNew }
  }
  const comment = { id: 'k', boardId: 'b1', type: 'comment_added', entryId: 'e1', title: 'Wpis', details: 'Tekst', by: 'A', isAssistant: true, at: '' }

  it('marks new and pushes with the board tag when enabled', async () => {
    const { fire, push, markNew } = setup(comment, true)
    await fire({ scope: 'user', collection: 'activities', key: 'k' })
    expect(markNew).toHaveBeenCalledWith('e1')
    expect(push).toHaveBeenCalledWith({ title: 'JARVIS skomentował: Wpis', body: 'Tekst', tag: 'devboard-b1' })
  })
  it('does not push when disabled, but still marks new', async () => {
    const { fire, push, markNew } = setup(comment, false)
    await fire({ scope: 'user', collection: 'activities', key: 'k' })
    expect(markNew).toHaveBeenCalled()
    expect(push).not.toHaveBeenCalled()
  })
  it('ignores activity of a person and other collections', async () => {
    const mine = setup({ ...comment, isAssistant: false }, true)
    await mine.fire({ scope: 'user', collection: 'activities', key: 'k' })
    expect(mine.markNew).not.toHaveBeenCalled()
    const other = setup(comment, true)
    await other.fire({ scope: 'user', collection: 'entries', key: 'k' })
    expect(other.markNew).not.toHaveBeenCalled()
  })
})
