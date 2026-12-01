import { describe, expect, it, vi } from 'vitest'
import { BACKOFF_MS, backoffActive, cacheKey, interpret, isFresh, refreshLinks, type LinkCacheDoc } from '../src/services/github'
import { renderSafe } from '../src/services/markdown'
import { watchLive, type WatchDeps } from '../src/services/liveWatch'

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

describe('refreshLinks in a household', () => {
  const url = 'https://github.com/o/r/pull/7'
  it('keeps a known state when a person without a token gets 404', async () => {
    const saved: LinkCacheDoc[] = []
    const cache = new Map<string, LinkCacheDoc>([[cacheKey(url), { url, kind: 'pr', state: 'merged', summary: 'T', checkedAt: new Date(NOW - 11 * 60_000).toISOString() }]])
    const input = { urls: [url], cache, now: NOW, save: async (d: LinkCacheDoc) => void saved.push(d), setBackoff: async () => undefined, fetchFn: async () => ({ ok: false, status: 404, json: async () => ({}) }) }
    await refreshLinks(input)
    expect(saved).toHaveLength(0)
    await refreshLinks({ ...input, token: 'tok' })
    expect(saved[0].summary).toBe('niedostępny')
  })
})

describe('watchLive', () => {
  const activity = (over: any = {}) => ({ id: 'k', boardId: 'b1', type: 'comment_added', entryId: 'e1', title: 'Wpis', details: 'Tekst', actorId: 'ania', by: 'Ania', isAssistant: true, at: '', ...over })

  function setup(doc: any, options: { household?: boolean; recipients?: string[][]; push?: any; canView?: boolean } = {}) {
    let listener: (e: any) => Promise<void> = async () => undefined
    const household = options.household ?? true
    const push = options.push ?? vi.fn(async () => 1)
    const markNew = vi.fn()
    const reloadMembers = vi.fn(async () => undefined)
    const recipients = [...(options.recipients ?? [['bartek']])]
    const getRecipients = vi.fn(() => (recipients.length > 1 ? recipients.shift()! : recipients[0]))
    const get = vi.fn(async () => (doc ? { key: 'k', value: doc, version: 1, updatedBy: '', updatedAt: '' } : null))
    const deps: WatchDeps = {
      homemix: { on: (_: string, l: any) => ((listener = l), () => undefined), push, data: { get } } as any,
      getScope: () => (household ? 'household' : 'user'),
      isHousehold: () => household,
      meId: () => 'ania',
      pushEnabled: () => true,
      canViewBoard: () => options.canView ?? true,
      resolveEntryBoardId: (id) => (id === 'e1' ? 'b1' : null),
      getRecipients,
      reloadMembers,
      markNew,
      boardName: () => 'Dom A',
    }
    const live = watchLive(deps)
    return { fire: (e: any) => listener(e), push, markNew, reloadMembers, getRecipients, get, live }
  }
  const fire = (t: ReturnType<typeof setup>, e: any = {}) => t.fire({ scope: 'household', collection: 'activities', key: 'k', ...e })
  const flush = () => vi.advanceTimersByTimeAsync(2600)

  it('household: the author tab pushes to the other members once, with the board tag', async () => {
    vi.useFakeTimers()
    const t = setup(activity())
    await fire(t)
    expect(t.markNew).toHaveBeenCalledWith('e1')
    await flush()
    expect(t.push).toHaveBeenCalledTimes(1)
    expect(t.push).toHaveBeenCalledWith({ userIds: ['bartek'], title: 'Dom A', body: 'JARVIS (Ania) skomentował: Wpis', tag: 'devboard-b1' })
    vi.useRealTimers()
  })
  it('household: another person\'s tab marks new but does not push', async () => {
    vi.useFakeTimers()
    const t = setup(activity({ actorId: 'bartek', by: 'Bartek' }))
    await fire(t)
    await flush()
    expect(t.markNew).toHaveBeenCalled()
    expect(t.push).not.toHaveBeenCalled()
    vi.useRealTimers()
  })
  it('household: a person\'s own activity does not push from the watcher (the UI does) and a human change by someone else marks new', async () => {
    vi.useFakeTimers()
    const t = setup(activity({ isAssistant: false, actorId: 'bartek' }))
    await fire(t)
    await flush()
    expect(t.markNew).toHaveBeenCalledWith('e1')
    expect(t.push).not.toHaveBeenCalled()
    vi.useRealTimers()
  })
  it('household: nobody to tell, no push', async () => {
    vi.useFakeTimers()
    const t = setup(activity(), { recipients: [[]] })
    await fire(t)
    await flush()
    expect(t.push).not.toHaveBeenCalled()
    vi.useRealTimers()
  })
  it('household: retries once after not_a_recipient with fresh members', async () => {
    vi.useFakeTimers()
    const push = vi.fn().mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'homemix.not_a_recipient' })).mockResolvedValue(1)
    const t = setup(activity(), { recipients: [['bartek', 'celina'], ['bartek']], push })
    await fire(t)
    await flush()
    expect(t.reloadMembers).toHaveBeenCalledTimes(1)
    expect(push).toHaveBeenCalledTimes(2)
    expect(push.mock.calls[1][0].userIds).toEqual(['bartek'])
    vi.useRealTimers()
  })
  it('household: does not retry when nobody is left, and swallows 429', async () => {
    vi.useFakeTimers()
    const gone = vi.fn().mockRejectedValue(Object.assign(new Error('x'), { code: 'homemix.not_a_recipient' }))
    const a = setup(activity(), { recipients: [['celina'], []], push: gone })
    await fire(a)
    await flush()
    expect(gone).toHaveBeenCalledTimes(1)
    const limited = vi.fn().mockRejectedValue(Object.assign(new Error('x'), { code: 'homemix.rate_limited' }))
    const b = setup(activity(), { push: limited })
    await fire(b)
    await flush()
    expect(limited).toHaveBeenCalledTimes(1)
    expect(b.reloadMembers).not.toHaveBeenCalled()
    vi.useRealTimers()
  })
  it('merges changes of one board within 2.5 s into one push with a count', async () => {
    vi.useFakeTimers()
    const t = setup(activity())
    for (const key of ['k1', 'k2', 'k3']) await fire(t, { key })
    await flush()
    expect(t.push).toHaveBeenCalledTimes(1)
    expect(t.push.mock.calls[0][0].body).toBe('JARVIS (Ania): 3 zmian na tablicy')
    vi.useRealTimers()
  })
  it('the UI can announce a change of the person themself', async () => {
    vi.useFakeTimers()
    const t = setup(null)
    t.live.notifyBoardChange({ boardId: 'b1', boardName: 'Dom A', actorLabel: 'Ania', singleBody: 'Ania dodał(a): X' })
    await flush()
    expect(t.push).toHaveBeenCalledWith({ userIds: ['bartek'], title: 'Dom A', body: 'Ania dodał(a): X', tag: 'devboard-b1' })
    vi.useRealTimers()
  })
  it('ignores boards the person cannot see, other scopes and other collections', async () => {
    vi.useFakeTimers()
    const hidden = setup(activity(), { canView: false })
    await fire(hidden)
    await flush()
    expect(hidden.markNew).not.toHaveBeenCalled()
    expect(hidden.push).not.toHaveBeenCalled()
    const other = setup(activity())
    await other.fire({ scope: 'user', collection: 'activities', key: 'k' })
    expect(other.get).not.toHaveBeenCalled()
    vi.useRealTimers()
  })
  it('household: entries and comments of other people mark new, with the board resolved from the key', async () => {
    const t = setup(null)
    await t.fire({ scope: 'household', collection: 'entries', key: 'b1_e9', by: 'bartek' })
    expect(t.markNew).toHaveBeenLastCalledWith('e9')
    await t.fire({ scope: 'household', collection: 'comments', key: 'e1_c1', by: 'bartek' })
    expect(t.markNew).toHaveBeenLastCalledWith('e1')
    t.markNew.mockClear()
    await t.fire({ scope: 'household', collection: 'entries', key: 'b1_e9', by: 'ania' })
    await t.fire({ scope: 'household', collection: 'comments', key: 'zzz_c1', by: 'bartek' })
    expect(t.markNew).not.toHaveBeenCalled()
    const blocked = setup(null, { canView: false })
    await blocked.fire({ scope: 'household', collection: 'entries', key: 'b1_e9', by: 'bartek' })
    expect(blocked.markNew).not.toHaveBeenCalled()
  })
  it('household: a comment of an unloaded entry is resolved through the comment document', async () => {
    const t = setup({ boardId: 'b1' })
    await t.fire({ scope: 'household', collection: 'comments', key: 'e7_c1', by: 'bartek' })
    expect(t.get).toHaveBeenCalledWith('comments', 'e7_c1', 'household')
    expect(t.markNew).toHaveBeenCalledWith('e7')
  })
  it('account: assistant changes push to the owner when enabled, with the board name and no userIds', async () => {
    vi.useFakeTimers()
    const t = setup(activity({ by: 'JARVIS · w Twoim imieniu', type: 'entry_moved' }), { household: false })
    await t.fire({ scope: 'user', collection: 'activities', key: 'k' })
    expect(t.markNew).toHaveBeenCalledWith('e1')
    await flush()
    expect(t.push).toHaveBeenCalledWith({ title: 'Dom A', body: 'JARVIS przeniósł: Wpis', tag: 'devboard-b1' })
    vi.useRealTimers()
  })
  it('account: ignores a person\'s own activity', async () => {
    vi.useFakeTimers()
    const t = setup(activity({ isAssistant: false }), { household: false })
    await t.fire({ scope: 'user', collection: 'activities', key: 'k' })
    await flush()
    expect(t.markNew).not.toHaveBeenCalled()
    expect(t.push).not.toHaveBeenCalled()
    vi.useRealTimers()
  })
})
