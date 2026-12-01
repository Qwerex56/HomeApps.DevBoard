// Live changes: marks entries "new" when somebody else (or the assistant) changed them and, from the open tab of the person who made
// the change, sends one notification per board (changes within 2.5 s are merged). HomeMix has no server side for this (ADR 2.5.4).
import type { HomeMix, Scope } from '@home-apps/sdk'
import { FALLBACK_AUTHOR } from '../../tools-src/lib.js'
import type { ActivityDoc } from '../types'

export const COALESCE_MS = 2500

export interface WatchDeps {
  homemix: Pick<HomeMix, 'on' | 'push'> & { data: Pick<HomeMix['data'], 'get'> }
  getScope(): Scope
  isHousehold(): boolean
  meId(): string
  /** Whether push is on in settings (default: on); only matters on an account. */
  pushEnabled(): boolean
  canViewBoard(boardId: string): boolean
  resolveEntryBoardId(entryId: string): string | null
  /** Active people of the board except the current person. */
  getRecipients(boardId: string): string[]
  reloadMembers(): Promise<void>
  markNew(entryId: string): void
  boardName(boardId: string): string
  debounceMs?: number
}

export interface BoardChange {
  boardId: string
  boardName: string
  actorLabel: string
  singleBody: string
}

export interface LiveWatch {
  stop(): void
  notifyBoardChange(change: BoardChange): void
}

const VERB: Record<ActivityDoc['type'], string> = { entry_created: 'dodał', comment_added: 'skomentował', entry_moved: 'przeniósł' }

/** "JARVIS" for the account's anonymous assistant, "JARVIS (Ania)" for a person's one. */
export const assistantLabel = (by: string | undefined): string => (!by || by === FALLBACK_AUTHOR ? 'JARVIS' : `JARVIS (${by})`)

/** "{boardId}_{entryId}" or "{entryId}_{commentId}": both ids are hex, so the first underscore splits them. */
const splitKey = (key: string): [string, string] => {
  const i = key.indexOf('_')
  return i < 0 ? [key, ''] : [key.slice(0, i), key.slice(i + 1)]
}

export function watchLive(deps: WatchDeps): LiveWatch {
  const seen = new Set<string>()
  const pending = new Map<string, { change: BoardChange; count: number; timer: ReturnType<typeof setTimeout> }>()

  async function send(change: BoardChange, count: number) {
    const body = count > 1 ? `${change.actorLabel}: ${count} zmian na tablicy` : change.singleBody
    const tag = `devboard-${change.boardId}`
    try {
      if (!deps.isHousehold()) {
        if (deps.pushEnabled()) await deps.homemix.push({ title: change.boardName, body, tag })
        return
      }
      const userIds = deps.getRecipients(change.boardId)
      if (!userIds.length) return
      try {
        await deps.homemix.push({ userIds, title: change.boardName, body, tag })
      } catch (e) {
        if ((e as { code?: string })?.code !== 'homemix.not_a_recipient') return
        await deps.reloadMembers()
        const next = deps.getRecipients(change.boardId)
        if (next.length) await deps.homemix.push({ userIds: next, title: change.boardName, body, tag })
      }
    } catch {
      // Over the 30 per hour limit (429) or offline: the change still arrives live in open tabs.
    }
  }

  function notifyBoardChange(change: BoardChange) {
    const open = pending.get(change.boardId)
    if (open) {
      open.count++
      open.change = { ...open.change, actorLabel: change.actorLabel }
      return
    }
    const timer = setTimeout(() => {
      const done = pending.get(change.boardId)
      pending.delete(change.boardId)
      if (done) void send(done.change, done.count)
    }, deps.debounceMs ?? COALESCE_MS)
    pending.set(change.boardId, { change, count: 1, timer })
  }

  async function onActivity(key: string) {
    const doc = await deps.homemix.data.get<ActivityDoc>('activities', key, deps.getScope()).catch(() => null)
    const a = doc?.value
    if (!a || !deps.canViewBoard(a.boardId)) return
    const household = deps.isHousehold()
    if (a.isAssistant || (household && a.actorId && a.actorId !== deps.meId())) deps.markNew(a.entryId)
    if (!a.isAssistant) return
    const label = assistantLabel(a.by)
    const single = { boardId: a.boardId, boardName: deps.boardName(a.boardId), actorLabel: label, singleBody: `${label} ${VERB[a.type]}: ${a.title}` }
    if (!household) return notifyBoardChange(single)
    // In a household only the open tab of the person whose assistant it was sends (the others get it live).
    if (a.actorId === deps.meId() && a.type !== 'entry_moved') notifyBoardChange(single)
  }

  async function onPerson(collection: 'entries' | 'comments', key: string) {
    const [first, second] = splitKey(key)
    let boardId: string | null
    let entryId: string
    if (collection === 'entries') {
      boardId = first
      entryId = second
    } else {
      entryId = first
      boardId = deps.resolveEntryBoardId(entryId)
      if (!boardId) boardId = (await deps.homemix.data.get<{ boardId?: string }>('comments', key, 'household').catch(() => null))?.value.boardId ?? null
    }
    if (boardId && entryId && deps.canViewBoard(boardId)) deps.markNew(entryId)
  }

  const off = deps.homemix.on('data.changed', async (event) => {
    if (event.scope !== deps.getScope() || !event.key) return
    if (event.collection === 'activities') {
      if (seen.has(event.key)) return
      seen.add(event.key)
      await onActivity(event.key)
    } else if (deps.isHousehold() && event.by && event.by !== deps.meId() && (event.collection === 'entries' || event.collection === 'comments'))
      await onPerson(event.collection, event.key)
  })

  return {
    stop() {
      off()
      for (const p of pending.values()) clearTimeout(p.timer)
      pending.clear()
    },
    notifyBoardChange,
  }
}

export type { Scope }
