// Live changes by the assistant: marks the entry "new" and, when the person agreed, pushes one notification per board.
import type { HomeMix } from '@home-apps/sdk'

export interface ActivityValue {
  id: string
  boardId: string
  type: 'entry_created' | 'entry_moved' | 'comment_added'
  entryId: string
  title: string
  details: string
  by: string
  isAssistant: boolean
  at: string
}

export interface WatchDeps {
  homemix: Pick<HomeMix, 'on' | 'push'> & { data: Pick<HomeMix['data'], 'get'> }
  /** Whether push is on in settings (default: on). */
  pushEnabled(): boolean
  markNew(entryId: string): void
}

const TITLES: Record<ActivityValue['type'], string> = {
  comment_added: 'JARVIS skomentował: ',
  entry_created: 'JARVIS dodał wpis: ',
  entry_moved: 'JARVIS przeniósł: ',
}

/** Returns the unsubscribe function. Push only happens here, while the board page is open (no HomeMix change). */
export function watchAssistant(deps: WatchDeps): () => void {
  const seen = new Set<string>()
  return deps.homemix.on('data.changed', async (event) => {
    if (event.collection !== 'activities' || !event.key || seen.has(event.key)) return
    seen.add(event.key)
    const doc = await deps.homemix.data.get<ActivityValue>('activities', event.key, 'user').catch(() => null)
    const activity = doc?.value
    if (!activity?.isAssistant) return
    deps.markNew(activity.entryId)
    if (deps.pushEnabled())
      await deps.homemix
        .push({ title: TITLES[activity.type] + activity.title, body: activity.details, tag: `devboard-${activity.boardId}` })
        .catch(() => undefined)
  })
}
