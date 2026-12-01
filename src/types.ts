// Documents of the add-on's collections: the board data in the installation's scope (`user` on an account, `household` in a household), settings/config always in `user`.
import type { LinkKind, LinkStateName } from './services/github'

export interface Column { id: string; name: string; order: number }
export interface Tag { id: string; name: string; color: string; builtin?: boolean; hidden?: boolean }

export type BoardMemberRole = 'editor' | 'viewer'
export type EffectiveRole = 'owner' | 'admin' | 'editor' | 'viewer'

export interface BoardMember {
  userId: string
  role: BoardMemberRole
  name: string
  avatarUrl?: string | null
  addedAt: string
}

/** What the person may do on a board (lib.js resolveBoardAccess). */
export interface BoardAccess {
  effectiveRole: EffectiveRole
  canView: boolean
  canEdit: boolean
  canManage: boolean
  isMember: boolean
  managedAsAdmin?: boolean
  ownerDeparted: boolean
}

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
  /** Household only. */
  ownerId?: string
  members?: BoardMember[]
  createdAt: string
  updatedAt: string
}

export interface EntryLink { url: string; kind: LinkKind; state?: LinkStateName; summary?: string; checkedAt?: string }
export interface HistoryItem { fromColumn: string; toColumn: string; at: string; by: string; byUserId?: string }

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
  authorId?: string
  authorName?: string
  createdByAssistant?: boolean
  createdAt: string
  updatedAt: string
}

/** comments/{entryId}_{id} */
export interface CommentDoc {
  id: string
  boardId: string
  entryId: string
  authorId?: string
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

/** activities/{yyyyMMddHHmmss}_{hex} */
export interface ActivityDoc {
  id: string
  boardId: string
  type: 'entry_created' | 'entry_moved' | 'comment_added'
  entryId: string
  title: string
  details: string
  actorId?: string
  by: string
  isAssistant: boolean
  at: string
}

/** settings/widget (household): the board a household widget shows when the person chose none. */
export interface HouseholdWidgetDoc {
  defaultBoardId?: string
}

export type { LinkCacheDoc } from './services/github'

export interface Filters {
  text: string
  tags: string[]
  column: string
  withLinks: boolean
  openPrs: boolean
  byAssistant: boolean
  author: string
}
