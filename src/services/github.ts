// GitHub link state, browser only: HomeMix's server `fetch` is not used (decision of the owner), so tools read link_cache.
import { parseGithubUrl, sha256Hex } from '../../tools-src/lib.js'

export type LinkKind = 'repo' | 'pr' | 'issue' | 'commit' | 'link'
export type LinkStateName = 'open' | 'closed' | 'merged' | 'draft'

/** link_cache/{sha256(url)} */
export interface LinkCacheDoc {
  url: string
  kind: LinkKind
  state?: LinkStateName
  summary?: string
  checkedAt: string
}

export const FRESH_MS = 10 * 60_000
export const BACKOFF_MS = 15 * 60_000
export const UNAVAILABLE = 'niedostępny'

export const cacheKey = (url: string): string => sha256Hex(url) as string

export function isFresh(checkedAt: string | undefined, now: number): boolean {
  return !!checkedAt && now - Date.parse(checkedAt) < FRESH_MS
}

export function backoffActive(until: string | undefined, now: number): boolean {
  return !!until && Date.parse(until) > now
}

/** State and summary of a GitHub API answer for a link kind. */
export function interpret(kind: LinkKind, json: Record<string, any>): Pick<LinkCacheDoc, 'state' | 'summary'> {
  if (kind === 'pr') {
    const state: LinkStateName = json.merged || json.merged_at ? 'merged' : json.draft ? 'draft' : json.state === 'closed' ? 'closed' : 'open'
    return { state, summary: json.title }
  }
  if (kind === 'issue') return { state: json.state === 'closed' ? 'closed' : 'open', summary: json.title }
  if (kind === 'commit') return { summary: String(json.commit?.message ?? '').split('\n')[0] }
  return { summary: json.description ?? json.full_name }
}

export type FetchLike = (url: string, init?: { headers?: Record<string, string> }) => Promise<{ ok: boolean; status: number; json(): Promise<any> }>

export interface RefreshInput {
  urls: string[]
  cache: Map<string, LinkCacheDoc>
  token?: string
  backoffUntil?: string
  force?: boolean
  now: number
  fetchFn: FetchLike
  save(doc: LinkCacheDoc): Promise<void>
  setBackoff(until: string): Promise<void>
}

export interface RefreshResult {
  checked: number
  rateLimited: boolean
  /** The backoff was already on: nothing was asked. */
  skipped: boolean
}

/** Asks GitHub about the links that are stale (all with `force`); on 403/429 starts a 15 minute backoff and stops. */
export async function refreshLinks(input: RefreshInput): Promise<RefreshResult> {
  const result: RefreshResult = { checked: 0, rateLimited: false, skipped: false }
  if (backoffActive(input.backoffUntil, input.now)) return { ...result, skipped: true }
  const headers: Record<string, string> = { Accept: 'application/vnd.github+json' }
  if (input.token) headers.Authorization = `Bearer ${input.token}`
  for (const url of [...new Set(input.urls)]) {
    const parsed = parseGithubUrl(url)
    if (!parsed) continue
    const known = input.cache.get(cacheKey(url))
    if (!input.force && isFresh(known?.checkedAt, input.now)) continue
    let response
    try {
      response = await input.fetchFn(parsed.api, { headers })
    } catch {
      continue
    }
    if (response.status === 403 || response.status === 429) {
      await input.setBackoff(new Date(input.now + BACKOFF_MS).toISOString())
      return { ...result, rateLimited: true }
    }
    // Without a token a private repository answers 404: keep what somebody with a token saw earlier (link_cache is shared in a household).
    if (!input.token && response.status === 404 && known?.state) continue
    const checkedAt = new Date(input.now).toISOString()
    const doc: LinkCacheDoc = response.ok
      ? { url, kind: parsed.kind, ...interpret(parsed.kind, await response.json()), checkedAt }
      : { url, kind: parsed.kind, summary: UNAVAILABLE, checkedAt }
    await input.save(doc)
    result.checked++
  }
  return result
}
