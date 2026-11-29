// Documents of the add-on's collections (all in the person's own `user` scope), see the ADR, 2.1.2.
import type { LinkKind, LinkStateName } from './services/github'

export interface Column { id: string; name: string; order: number }
export interface Tag { id: string; name: string; color: string; builtin?: boolean; hidden?: boolean }

/** boards/{id} */
export interface BoardDoc {
  id: string
  name: string
  description?: string
  repo?: string
  archived: boolean
  entryColumnId: string
  columns: Column[]
  tags: Tag[]
  createdAt: string
  updatedAt: string
}

export interface EntryLink { url: string; kind: LinkKind; state?: LinkStateName; summary?: string; checkedAt?: string }
export interface HistoryItem { fromColumn: string; toColumn: string; at: string; by: string }

/** entries/{boardId}_{id} */
export interface EntryDoc {
  id: string
  boardId: string
  columnId: string
  order: number
  title: string
  description?: string
  tags: string[]
  links: EntryLink[]
  history: HistoryItem[]
  createdAt: string
  updatedAt: string
}

/** comments/{entryId}_{id} */
export interface CommentDoc {
  id: string
  boardId: string
  entryId: string
  authorName: string
  isAssistant: boolean
  text: string
  createdAt: string
  updatedAt: string
}

/** settings/config */
export interface SettingsDoc {
  githubToken?: string
  pushNotifications: boolean
  selectedWidgetBoardId?: string
  githubBackoffUntil?: string
  authorName?: string
}

export type { ActivityValue as ActivityDoc } from './services/assistantWatch'
export type { LinkCacheDoc } from './services/github'

export interface Filters {
  text: string
  tags: string[]
  column: string
  withLinks: boolean
  openPrs: boolean
  byAssistant: boolean
}
