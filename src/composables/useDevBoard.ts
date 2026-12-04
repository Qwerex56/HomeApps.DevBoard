// The board's data and every change to it, on top of the add-on's collections: `user` on an account, `household` in a household
// (settings/config is always the person's own `user` one). See the ADR, 2.1 and 2.5.
import { computed, inject, onUnmounted, provide, reactive, ref, watch, type InjectionKey } from 'vue'
import { useHomeMix } from '@home-apps/vue'
import type { BridgeCallError, Document, HouseholdRole, Member, Scope } from '@home-apps/sdk'
import * as core from '../../tools-src/lib.js'
import { backoffActive, cacheKey, refreshLinks, type LinkCacheDoc } from '../services/github'
import { watchLive } from '../services/liveWatch'
import type { ActivityDoc, BoardAccess, BoardDoc, BoardMemberRole, CommentDoc, EntryDoc, EntryLink, Filters, HouseholdWidgetDoc, SettingsDoc } from '../types'

const MAX_ACTIVITIES = 800
const KEEP_ACTIVITIES = 500
const MAX_LINK_CACHE = 800
const KEEP_LINK_CACHE = 500
const WARN_DOCS = 800
const WARN_BYTES = 8 * 1024 * 1024
const DEFAULT_SETTINGS: SettingsDoc = { pushNotifications: true }
const NO_ACCESS: BoardAccess = { effectiveRole: 'viewer', canView: false, canEdit: false, canManage: false, isMember: false, ownerDeparted: false }

interface ScopedCollection<T> {
  items: { value: Document<T>[] }
  loading: { value: boolean }
  error: { value: BridgeCallError | null }
  refresh: () => Promise<void>
}

/**
 * Like useCollection, but waits for the host's context before choosing the scope, so a household installation is never
 * read from `user` by mistake. `resolve` answers null for a collection that is not used here (nothing is requested).
 */
function useScopedCollection<T>(name: string, resolve: () => Scope | null): ScopedCollection<T> {
  const { homemix, loaded } = useHomeMix()
  const items = ref<Document<T>[]>([])
  const loading = ref(true)
  const error = ref<BridgeCallError | null>(null)
  let scope: Scope | null = null
  async function refresh() {
    await loaded
    scope = resolve()
    if (!scope) {
      items.value = []
      loading.value = false
      return
    }
    try {
      items.value = await homemix.data.list<T>(name, scope)
      error.value = null
    } catch (e) {
      error.value = e as BridgeCallError
    } finally {
      loading.value = false
    }
  }
  const off = homemix.on('data.changed', (event) => {
    if (scope && event.collection === name && event.scope === scope) void refresh()
  })
  onUnmounted(off)
  void refresh()
  return { items, loading, error, refresh } as unknown as ScopedCollection<T>
}

/** Read side, shared with the widget: nothing here writes (it only reads the household's people and listens to role changes). */
export function useDevData() {
  const { homemix, context } = useHomeMix()
  const isHousehold = computed(() => context.value?.installation.target === 'Household')
  const boardScope = computed<Scope>(() => (isHousehold.value ? 'household' : 'user'))
  const me = computed(() => context.value?.user ?? null)

  const boards = useScopedCollection<BoardDoc>('boards', () => boardScope.value)
  const entries = useScopedCollection<EntryDoc>('entries', () => boardScope.value)
  const comments = useScopedCollection<CommentDoc>('comments', () => boardScope.value)
  const activities = useScopedCollection<ActivityDoc>('activities', () => boardScope.value)
  const linkCache = useScopedCollection<LinkCacheDoc>('link_cache', () => boardScope.value)
  const settings = useScopedCollection<SettingsDoc>('settings', () => 'user')
  const householdSettings = useScopedCollection<HouseholdWidgetDoc>('settings', () => (isHousehold.value ? 'household' : null))
  const collections = [boards, entries, comments, activities, linkCache, settings, householdSettings]

  // The person's role: from the context, and from the host's role changes (null: they left the household).
  const myHouseholdRole = ref<HouseholdRole | null>(null)
  watch(() => context.value?.household?.myRole ?? null, (role) => (myHouseholdRole.value = role), { immediate: true })
  onUnmounted(homemix.on('permissions.changed', (e) => (myHouseholdRole.value = e.role)))

  // The household's people: only for Member and above (a Guest cannot ask: 403).
  const liveMembers = ref<Member[] | null>(null)
  const membersLoading = ref(false)
  const membersError = ref<string | null>(null)
  async function reloadMembers() {
    if (!isHousehold.value || !myHouseholdRole.value || myHouseholdRole.value === 'Guest') {
      liveMembers.value = null
      membersError.value = null
      membersLoading.value = false
      return
    }
    membersLoading.value = true
    try {
      liveMembers.value = await homemix.members()
      membersError.value = null
    } catch (e) {
      membersError.value = (e as Error).message || 'Nie udało się pobrać listy domowników.'
    } finally {
      membersLoading.value = false
    }
  }
  watch([isHousehold, myHouseholdRole], () => void reloadMembers(), { immediate: true })

  const settingsValue = computed<SettingsDoc>(() => settings.items.value.find((d) => d.key === 'config')?.value ?? DEFAULT_SETTINGS)
  const householdWidget = computed<HouseholdWidgetDoc>(() => householdSettings.items.value.find((d) => d.key === 'widget')?.value ?? {})
  const loading = computed(() => collections.some((c) => c.loading.value) || membersLoading.value)
  const collectionsError = computed(() => collections.find((c) => c.error.value)?.error.value ?? null)
  const retryCollections = () => Promise.all([...collections.map((c) => c.refresh()), reloadMembers()]).then(() => undefined)

  const allBoards = computed(() => boards.items.value.map((d) => d.value).sort((a, b) => a.name.localeCompare(b.name)))
  const accessOf = (b: BoardDoc): BoardAccess =>
    core.resolveBoardAccess(b, me.value?.id ?? '', myHouseholdRole.value, liveMembers.value, isHousehold.value) as BoardAccess
  const visibleBoards = computed(() => allBoards.value.filter((b) => accessOf(b).canView))
  const myBoards = computed(() => visibleBoards.value.filter((b) => accessOf(b).isMember))
  const otherAdminBoards = computed(() => visibleBoards.value.filter((b) => accessOf(b).managedAsAdmin))

  /** The board to show when none was asked for: the person's widget board, the household's, the first of theirs, any. */
  const defaultBoard = computed<BoardDoc | null>(() => {
    const active = visibleBoards.value.filter((b) => !b.archived)
    const byId = (id?: string) => active.find((b) => b.id === id)
    return byId(settingsValue.value.selectedWidgetBoardId) ?? byId(householdWidget.value.defaultBoardId) ?? active.find((b) => accessOf(b).isMember) ?? active[0] ?? null
  })

  return {
    homemix, context, isHousehold, boardScope, me, myHouseholdRole, liveMembers, membersLoading, membersError, reloadMembers,
    boards, entries, comments, activities, settings, householdSettings, linkCache, settingsValue, householdWidget, loading, collectionsError, retryCollections,
    allBoards, accessOf, visibleBoards, myBoards, otherAdminBoards, defaultBoard,
  }
}

const KEY: InjectionKey<ReturnType<typeof createDevBoard>> = Symbol('devboard')
export const provideDevBoard = () => {
  const board = createDevBoard()
  provide(KEY, board)
  return board
}
export const useDevBoard = () => inject(KEY)!

function hashBoard(): string | null {
  return new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('board')
}

export function createDevBoard() {
  const data = useDevData()
  const { homemix, boards, entries, comments, activities, settings, linkCache, settingsValue, isHousehold, boardScope, me, myHouseholdRole, liveMembers } = data

  const boardId = ref<string | null>(hashBoard())
  const filters = reactive<Filters>({ text: '', tags: [], column: '', withLinks: false, openPrs: false, byAssistant: false, author: '' })
  /** "Nowe": only in memory, set by the live watcher, cleared when the entry is opened. */
  const fresh = ref<Record<string, true>>({})
  const tick = ref(Date.now())
  const linksBusy = ref(false)
  /** What a Guest refreshed from GitHub: kept in memory only (a Guest cannot write to the household). */
  const sessionLinkCache = ref<Record<string, LinkCacheDoc>>({})
  /** The board of `#/?board=<id>` exists but the person may not see it. */
  const inaccessibleBoardId = ref<string | null>(null)
  const timer = setInterval(() => (tick.value = Date.now()), 30_000)

  const board = computed(() => data.visibleBoards.value.find((b) => b.id === boardId.value) ?? null)
  const activeBoards = computed(() => data.visibleBoards.value.filter((b) => !b.archived))
  const archivedBoards = computed(() => data.visibleBoards.value.filter((b) => b.archived))
  const boardAccess = computed<BoardAccess>(() => (board.value ? data.accessOf(board.value) : NO_ACCESS))
  const canCreateBoard = computed(() => !isHousehold.value || (!!myHouseholdRole.value && myHouseholdRole.value !== 'Guest'))
  const boardEntries = computed(() => entries.items.value.map((d) => d.value).filter((e) => !!board.value && e.boardId === board.value.id))
  const columns = computed(() => (board.value ? core.sortedColumns(board.value) : []))
  const author = computed(() => settingsValue.value.authorName?.trim() || me.value?.name || (isHousehold.value ? 'Domownik' : 'Ja'))
  const boardAuthors = computed(() => {
    const names = new Set<string>()
    for (const e of boardEntries.value) if (e.authorName) names.add(e.authorName)
    for (const m of board.value?.members ?? []) names.add(m.name)
    return [...names].sort((a, b) => a.localeCompare(b))
  })

  // Documents of the installation, Guest's session cache merged in (the newer check wins).
  const cacheDocs = computed<Document<LinkCacheDoc>[]>(() => {
    const merged = new Map<string, Document<LinkCacheDoc>>(linkCache.items.value.map((d) => [d.key, d]))
    for (const [key, value] of Object.entries(sessionLinkCache.value)) {
      const known = merged.get(key)
      if (!known || (value.checkedAt ?? '') > (known.value.checkedAt ?? ''))
        merged.set(key, { key, value, version: known?.version ?? 0, updatedBy: '', updatedAt: value.checkedAt })
    }
    return [...merged.values()]
  })

  const limitWarning = computed(() => {
    if (entries.items.value.length >= WARN_DOCS || comments.items.value.length >= WARN_DOCS) return true
    const lists = [boards, entries, comments, activities, linkCache].map((c) => c.items.value)
    return lists.reduce((sum, docs) => sum + docs.reduce((s, d) => s + JSON.stringify(d.value).length, 0), 0) >= WARN_BYTES
  })

  function selectBoard(id: string | null) {
    boardId.value = id
    inaccessibleBoardId.value = null
    history.replaceState(null, '', id ? `#/?board=${id}` : '#/')
  }
  // A different board starts with clean filters.
  watch(boardId, () => Object.assign(filters, { column: '', tags: [], author: '' }))
  let opened: string | null = null
  watch(
    [() => data.allBoards.value, () => data.visibleBoards.value, boardId, data.loading],
    () => {
      if (data.loading.value) return
      if (board.value) opened = board.value.id
      if (boardId.value && !board.value) {
        const exists = data.allBoards.value.some((b) => b.id === boardId.value)
        if (!exists) return selectBoard(null)
        if (opened === boardId.value) {
          // The access was taken while the board was open (role change, removed from the board or the household).
          opened = null
          void homemix.toast('Utracono dostęp do tablicy', 'warn').catch(() => undefined)
          return selectBoard(null)
        }
        inaccessibleBoardId.value = boardId.value
        return
      }
      inaccessibleBoardId.value = null
      // A widget click opens the page without a board: the widget's board.
      if (!boardId.value && data.defaultBoard.value) selectBoard(data.defaultBoard.value.id)
    },
    { flush: 'post' },
  )

  const linksOf = (e: EntryDoc): EntryLink[] => core.overlayLinks(e.links, cacheDocs.value)
  const commentsOf = (entryId: string) =>
    comments.items.value.map((d) => d.value).filter((c) => c.entryId === entryId).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  const commentCount = (entryId: string) => comments.items.value.filter((d) => d.value.entryId === entryId).length
  const canModifyComment = (c: CommentDoc): boolean => core.canModifyComment(c, boardAccess.value, me.value?.id ?? '', isHousehold.value)

  function matches(e: EntryDoc): boolean {
    const f = filters
    const text = f.text.trim().toLowerCase()
    if (text) {
      const hit =
        e.title.toLowerCase().includes(text) ||
        (e.description ?? '').toLowerCase().includes(text) ||
        commentsOf(e.id).some((c) => c.text.toLowerCase().includes(text))
      if (!hit) return false
    }
    if (f.tags.length && !f.tags.every((t) => e.tags.includes(t))) return false
    if (f.column && e.columnId !== f.column) return false
    if (f.author && e.authorName !== f.author) return false
    if (f.withLinks && !e.links.length) return false
    if (f.openPrs && !linksOf(e).some((l) => l.kind === 'pr' && l.state === 'open')) return false
    if (f.byAssistant && !commentsOf(e.id).some((c) => c.isAssistant)) return false
    return true
  }
  const filtering = computed(() => !!(filters.text.trim() || filters.tags.length || filters.column || filters.author || filters.withLinks || filters.openPrs || filters.byAssistant))
  const byColumn = (columnId: string) => core.columnEntries(boardEntries.value.filter(matches), columnId) as EntryDoc[]

  // ---- writing ----

  const collectionOf = { boards, entries, comments, activities, settings, link_cache: linkCache } as const
  type Name = keyof typeof collectionOf
  const scopeOf = (name: Name): Scope => (name === 'settings' ? 'user' : boardScope.value)

  async function save<T>(name: Name, key: string, value: T) {
    const version = (collectionOf[name].items.value as { key: string; version: number }[]).find((d) => d.key === key)?.version
    await homemix.data.put(name, key, value, { scope: scopeOf(name), version })
    await collectionOf[name].refresh()
  }
  async function del(name: Name, key: string) {
    await homemix.data.delete(name, key, { scope: scopeOf(name) })
    await collectionOf[name].refresh()
  }
  const refreshAll = () => Promise.all([...Object.values(collectionOf).map((c) => c.refresh()), data.householdSettings.refresh()])

  /** Runs a change; a version conflict or any error becomes a toast, and the data is read again. */
  async function guard(action: () => Promise<unknown>): Promise<boolean> {
    try {
      await action()
      return true
    } catch (e) {
      const err = e as { code?: string; message?: string }
      const message = err.code === 'homemix.conflict' || err.code === 'homemix.document_conflict' ? 'Wpis zmienił się w międzyczasie.' : (err.message ?? 'Nie udało się zapisać.')
      await homemix.toast(message, 'error').catch(() => undefined)
      await refreshAll()
      return false
    }
  }

  const person = () => ({ id: me.value?.id ?? '', name: author.value, assistant: false })
  const nowIso = () => new Date().toISOString()

  async function logActivity(type: ActivityDoc['type'], b: BoardDoc, e: EntryDoc, details: string) {
    const a = core.createActivityDoc(type, b, e, details, author.value, false, nowIso(), me.value?.id) as ActivityDoc
    await save('activities', a.id, a)
    void pruneActivities()
  }
  async function pruneActivities() {
    const docs = activities.items.value
    if (docs.length <= MAX_ACTIVITIES) return
    for (const d of [...docs].sort((a, b) => a.key.localeCompare(b.key)).slice(0, docs.length - KEEP_ACTIVITIES))
      await homemix.data.delete('activities', d.key, { scope: boardScope.value }).catch(() => undefined)
    await activities.refresh()
  }

  /** Not awaited by the change itself: a refused announcement never turns a saved change into an error. */
  const announce = (event: unknown[]) => void core.announce(homemix, event)

  // ---- notifications to the other people of the board ----

  const getRecipients = (id: string): string[] => {
    const b = data.allBoards.value.find((x) => x.id === id)
    return b ? (core.effectiveMembers(b, liveMembers.value) as { userId: string }[]).map((m) => m.userId).filter((u) => u !== me.value?.id) : []
  }
  const live = watchLive({
    homemix,
    getScope: () => boardScope.value,
    isHousehold: () => isHousehold.value,
    meId: () => me.value?.id ?? '',
    pushEnabled: () => settingsValue.value.pushNotifications !== false,
    canViewBoard: (id) => !!data.visibleBoards.value.find((b) => b.id === id),
    resolveEntryBoardId: (entryId) => entries.items.value.find((d) => d.value.id === entryId)?.value.boardId ?? null,
    getRecipients,
    reloadMembers: data.reloadMembers,
    markNew: (entryId) => (fresh.value = { ...fresh.value, [entryId]: true }),
    boardName: (id) => data.allBoards.value.find((b) => b.id === id)?.name ?? 'Tablica dev',
  })
  const tellOthers = (b: BoardDoc, singleBody: string) =>
    isHousehold.value && live.notifyBoardChange({ boardId: b.id, boardName: b.name, actorLabel: author.value, singleBody })

  // ---- boards ----

  const requireBoard = (right: 'canManage' | 'canEdit') => {
    if (!boardAccess.value[right]) throw new Error('Brak uprawnień do tej tablicy.')
  }
  const saveBoardDoc = (b: BoardDoc) => save('boards', b.id, { ...b, updatedAt: nowIso() })
  const patchBoard = (mutate: (b: BoardDoc) => void) =>
    guard(() => {
      requireBoard('canManage')
      const b = JSON.parse(JSON.stringify(board.value)) as BoardDoc
      mutate(b)
      return saveBoardDoc(b)
    })

  const createBoard = (input: { name: string; description?: string; repo?: string }) =>
    guard(async () => {
      if (!canCreateBoard.value) throw new Error('Goście nie zakładają tablic.')
      const owner = isHousehold.value
        ? { id: me.value!.id, name: author.value, avatarUrl: liveMembers.value?.find((m) => m.id === me.value!.id)?.avatarUrl ?? null }
        : undefined
      const doc = core.createBoardDoc(input, nowIso(), owner) as BoardDoc
      await save('boards', doc.id, doc)
      selectBoard(doc.id)
    })
  const updateBoard = (patch: Partial<Pick<BoardDoc, 'name' | 'description' | 'repo' | 'archived'>>) =>
    guard(() => {
      requireBoard('canManage')
      return saveBoardDoc({ ...board.value!, ...patch })
    })

  const deleteBoard = (b: BoardDoc) =>
    guard(async () => {
      requireBoard('canManage')
      for (const d of comments.items.value.filter((x) => x.value.boardId === b.id)) await homemix.data.delete('comments', d.key, { scope: boardScope.value })
      for (const d of entries.items.value.filter((x) => x.value.boardId === b.id)) await homemix.data.delete('entries', d.key, { scope: boardScope.value })
      for (const d of activities.items.value.filter((x) => x.value.boardId === b.id)) await homemix.data.delete('activities', d.key, { scope: boardScope.value })
      await del('boards', b.id)
      await Promise.all([comments.refresh(), entries.refresh(), activities.refresh()])
      if (boardId.value === b.id) selectBoard(null)
    })

  // Columns
  const addColumn = (name: string) => patchBoard((b) => void b.columns.push({ id: core.randomHex(8), name: name.trim(), order: b.columns.length }))
  const renameColumn = (id: string, name: string) => patchBoard((b) => void (b.columns.find((c) => c.id === id)!.name = name.trim()))
  const moveColumn = (id: string, delta: number) =>
    patchBoard((b) => {
      const sorted = core.sortedColumns(b) as BoardDoc['columns']
      const from = sorted.findIndex((c) => c.id === id)
      const to = Math.max(0, Math.min(sorted.length - 1, from + delta))
      sorted.splice(to, 0, sorted.splice(from, 1)[0])
      sorted.forEach((c, i) => (c.order = i))
      b.columns = sorted
    })
  const setEntryColumn = (id: string) => patchBoard((b) => void (b.entryColumnId = id))
  const deleteColumn = (id: string, targetId: string | null) =>
    guard(async () => {
      requireBoard('canManage')
      const b = JSON.parse(JSON.stringify(board.value)) as BoardDoc
      if (b.columns.length <= 1) throw new Error('Nie da się usunąć ostatniej kolumny.')
      const inside = core.columnEntries(boardEntries.value, id) as EntryDoc[]
      if (inside.length && !targetId) throw new Error('Wskaż kolumnę, do której przejdą wpisy.')
      let tail = targetId ? (core.columnEntries(boardEntries.value, targetId) as EntryDoc[]) : []
      for (const e of inside) {
        const moved = core.moveEntryDoc(e, targetId, core.orderAt(tail, tail.length), author.value, nowIso(), me.value?.id) as EntryDoc
        tail = [...tail, moved]
        await save('entries', core.entryKey(moved), moved)
      }
      b.columns = (core.sortedColumns(b) as BoardDoc['columns']).filter((c) => c.id !== id)
      b.columns.forEach((c, i) => (c.order = i))
      if (b.entryColumnId === id) b.entryColumnId = b.columns[0].id
      await saveBoardDoc(b)
    })

  // Tags
  const addTag = (name: string, color: string) =>
    patchBoard((b) => {
      const exists = b.tags.find((t) => t.name.toLowerCase() === name.trim().toLowerCase())
      if (exists) exists.color = color
      else b.tags.push({ id: `t${core.randomHex(7)}`, name: name.trim(), color })
    })
  const toggleTagHidden = (id: string) => patchBoard((b) => void (b.tags.find((t) => t.id === id)!.hidden = !b.tags.find((t) => t.id === id)!.hidden))
  const deleteTag = (id: string) =>
    guard(async () => {
      requireBoard('canManage')
      for (const e of boardEntries.value.filter((x) => x.tags.includes(id))) await save('entries', core.entryKey(e), { ...e, tags: e.tags.filter((t) => t !== id), updatedAt: nowIso() })
      const b = JSON.parse(JSON.stringify(board.value)) as BoardDoc
      b.tags = b.tags.filter((t) => t.id !== id)
      await saveBoardDoc(b)
    })

  // People of the board (household only; one write of the board document with its version)
  const liveMember = (userId: string) => liveMembers.value?.find((m) => m.id === userId)
  const roleFor = (userId: string, wanted: BoardMemberRole): BoardMemberRole => (liveMember(userId)?.role === 'Guest' ? 'viewer' : wanted)
  const requireManager = () => {
    if (!isHousehold.value || !boardAccess.value.canManage) throw new Error('Brak uprawnień do tej tablicy.')
  }
  const addBoardMember = (userId: string, role: BoardMemberRole) =>
    patchBoard((b) => {
      requireManager()
      const who = liveMember(userId)
      if (!who) throw new Error('Tej osoby nie ma w domu.')
      if ((b.members ?? []).some((m) => m.userId === userId)) throw new Error('Ta osoba jest już na tablicy.')
      b.members = [...(b.members ?? []), { userId, role: roleFor(userId, role), name: who.name, avatarUrl: who.avatarUrl, addedAt: nowIso() }]
    })
  const setBoardMemberRole = (userId: string, role: BoardMemberRole) =>
    patchBoard((b) => {
      requireManager()
      if (userId === b.ownerId && !boardAccess.value.ownerDeparted) throw new Error('Właściciel tablicy zawsze jest edytorem.')
      const m = (b.members ?? []).find((x) => x.userId === userId)
      if (!m) throw new Error('Tej osoby nie ma na tablicy.')
      m.role = roleFor(userId, role)
    })
  const removeBoardMember = (userId: string) =>
    patchBoard((b) => {
      requireManager()
      if (userId === b.ownerId && !boardAccess.value.ownerDeparted) throw new Error('Właściciel musi najpierw przekazać tablicę.')
      b.members = (b.members ?? []).filter((m) => m.userId !== userId)
    })
  const transferBoardOwnership = (newOwnerId: string) =>
    patchBoard((b) => {
      requireManager()
      if (newOwnerId === b.ownerId) throw new Error('Ta osoba już jest właścicielem.')
      const next = liveMember(newOwnerId)
      if (!next || next.role === 'Guest') throw new Error('Właścicielem może być tylko domownik (nie gość).')
      const members = [...(b.members ?? [])]
      const previous = members.find((m) => m.userId === b.ownerId)
      if (previous && liveMember(previous.userId)) previous.role = 'editor'
      const known = members.find((m) => m.userId === newOwnerId)
      if (known) Object.assign(known, { role: 'editor', name: next.name, avatarUrl: next.avatarUrl })
      else members.push({ userId: newOwnerId, role: 'editor', name: next.name, avatarUrl: next.avatarUrl, addedAt: nowIso() })
      b.members = members
      b.ownerId = newOwnerId
    })

  // Entries
  async function addEntry(title: string, columnId?: string): Promise<boolean> {
    const problem = core.validateText(title, 'Tytuł', core.MAX_TITLE, true)
    if (problem) {
      await homemix.toast(problem, 'error').catch(() => undefined)
      return false
    }
    if (entries.items.value.length >= core.MAX_DOCS) {
      await homemix.toast('Osiągnięto limit 1000 wpisów.', 'error').catch(() => undefined)
      return false
    }
    return guard(async () => {
      requireBoard('canEdit')
      const b = board.value!
      const column = columnId ?? b.entryColumnId
      const e = core.createEntryDoc(b, { title, columnId: column }, core.columnEntries(boardEntries.value, column), nowIso(), isHousehold.value ? person() : undefined) as EntryDoc
      await save('entries', core.entryKey(e), e)
      announce(core.entryAddedEvent(e))
      await logActivity('entry_created', b, e, 'Dodano wpis')
      tellOthers(b, `${author.value} dodał(a): ${e.title}`)
    })
  }
  const updateEntry = (e: EntryDoc, patch: { title: string; description: string; tags: string[]; links: string }) =>
    guard(async () => {
      requireBoard('canEdit')
      const problem = core.validateText(patch.title, 'Tytuł', core.MAX_TITLE, true) ?? core.validateText(patch.description, 'Opis', core.MAX_DESCRIPTION, false)
      if (problem) throw new Error(problem)
      await save('entries', core.entryKey(e), {
        ...e,
        title: patch.title.trim(),
        description: patch.description.trim() || undefined,
        tags: patch.tags,
        links: core.parseLinks(patch.links, e.links),
        updatedAt: nowIso(),
      })
      announce(core.entryUpdatedEvent(e))
    })
  const moveEntry = (e: EntryDoc, columnId: string, index: number) =>
    guard(async () => {
      requireBoard('canEdit')
      const siblings = (core.columnEntries(boardEntries.value, columnId) as EntryDoc[]).filter((x) => x.id !== e.id)
      const moved = core.moveEntryDoc(e, columnId, core.orderAt(siblings, index), author.value, nowIso(), me.value?.id) as EntryDoc
      await save('entries', core.entryKey(moved), moved)
      if (moved.columnId === e.columnId) return
      announce(core.entryMovedEvent(moved, e.columnId))
      await logActivity('entry_moved', board.value!, moved, `${core.columnName(board.value, e.columnId)} -> ${core.columnName(board.value, columnId)}`)
    })
  const deleteEntry = (e: EntryDoc) =>
    guard(async () => {
      requireBoard('canEdit')
      for (const c of comments.items.value.filter((d) => d.value.entryId === e.id)) await homemix.data.delete('comments', c.key, { scope: boardScope.value })
      await del('entries', core.entryKey(e))
      announce(core.entryDeletedEvent(e))
      await comments.refresh()
    })

  // Comments
  const addComment = (e: EntryDoc, text: string) =>
    guard(async () => {
      requireBoard('canEdit')
      const problem = core.validateText(text, 'Komentarz', core.MAX_COMMENT, true)
      if (problem) throw new Error(problem)
      const c = core.createCommentDoc(e, text, author.value, false, nowIso(), me.value?.id) as CommentDoc
      await save('comments', core.commentKey(c), c)
      announce(core.commentAddedEvent(c))
      await logActivity('comment_added', board.value!, e, c.text.slice(0, 120))
      tellOthers(board.value!, `${author.value} skomentował(a): ${e.title}`)
    })
  const checkCommentRights = (c: CommentDoc) => {
    if (!canModifyComment(c)) throw new Error('Brak uprawnień do tej tablicy: edytor nie może zmieniać cudzego komentarza.')
  }
  const editComment = (c: CommentDoc, text: string) =>
    guard(() => {
      checkCommentRights(c)
      const problem = core.validateText(text, 'Komentarz', core.MAX_COMMENT, true)
      if (problem) throw new Error(problem)
      return save('comments', core.commentKey(c), { ...c, text: text.trim(), updatedAt: nowIso() })
    })
  const deleteComment = (c: CommentDoc) =>
    guard(() => {
      checkCommentRights(c)
      return del('comments', core.commentKey(c))
    })

  const saveSettings = (patch: Partial<SettingsDoc>) => guard(() => save('settings', 'config', { ...settingsValue.value, ...patch }))
  /** The board a household widget shows for people who chose none (settings/widget in the household). */
  const saveHouseholdWidget = (defaultBoardId: string | undefined) =>
    guard(async () => {
      requireBoard('canManage')
      const version = data.householdSettings.items.value.find((d) => d.key === 'widget')?.version
      await homemix.data.put('settings', 'widget', { defaultBoardId }, { scope: 'household', version })
      await data.householdSettings.refresh()
    })

  // ---- GitHub links (browser only) ----

  const backoff = computed(() => {
    void tick.value
    const until = settingsValue.value.githubBackoffUntil
    return backoffActive(until, Date.now()) ? until! : null
  })

  async function pruneLinkCache() {
    const docs = linkCache.items.value
    if (docs.length <= MAX_LINK_CACHE) return
    const oldest = [...docs].sort((a, b) => (a.value.checkedAt ?? '').localeCompare(b.value.checkedAt ?? '')).slice(0, docs.length - KEEP_LINK_CACHE)
    for (const d of oldest) await homemix.data.delete('link_cache', d.key, { scope: boardScope.value }).catch(() => undefined)
    await linkCache.refresh()
  }

  async function refreshBoardLinks(force = false) {
    if (linksBusy.value || !board.value) return
    linksBusy.value = true
    const guest = myHouseholdRole.value === 'Guest'
    try {
      const cache = new Map(cacheDocs.value.map((d) => [d.key, d.value]))
      await refreshLinks({
        urls: boardEntries.value.flatMap((e) => e.links.filter((l) => l.kind !== 'link').map((l) => l.url)),
        cache,
        token: settingsValue.value.githubToken,
        backoffUntil: settingsValue.value.githubBackoffUntil,
        force,
        now: Date.now(),
        fetchFn: (url, init) => window.fetch(url, init),
        save: async (doc) => {
          if (guest) {
            sessionLinkCache.value = { ...sessionLinkCache.value, [cacheKey(doc.url)]: doc }
            return
          }
          const version = linkCache.items.value.find((d) => d.key === cacheKey(doc.url))?.version
          // Somebody else refreshed it a moment ago: theirs is as good.
          await homemix.data.put('link_cache', cacheKey(doc.url), doc, { scope: boardScope.value, version }).catch(() => undefined)
        },
        setBackoff: (until) => save('settings', 'config', { ...settingsValue.value, githubBackoffUntil: until }),
      })
      if (!guest) {
        await linkCache.refresh()
        await pruneLinkCache()
      }
    } catch {
      // The last known state stays on screen.
    } finally {
      linksBusy.value = false
    }
  }
  // Open board or changed links: ask GitHub about stale ones (link_cache holds for 10 minutes).
  const linkSignature = computed(() => boardEntries.value.map((e) => e.links.map((l) => l.url).join(' ')).join('|'))
  watch([() => board.value?.id, linkSignature, () => data.loading.value], () => !data.loading.value && void refreshBoardLinks(false), { flush: 'post' })

  onUnmounted(() => {
    live.stop()
    clearInterval(timer)
  })
  const clearFresh = (entryId: string) => {
    const { [entryId]: _gone, ...rest } = fresh.value
    fresh.value = rest
  }

  return {
    ...data, boardId, board, activeBoards, archivedBoards, boardAccess, canCreateBoard, boardEntries, columns, author, boardAuthors, filters, filtering, fresh, backoff, linksBusy,
    cacheDocs, limitWarning, inaccessibleBoardId,
    selectBoard, byColumn, linksOf, commentsOf, commentCount, canModifyComment, clearFresh, refreshBoardLinks,
    createBoard, updateBoard, deleteBoard, addColumn, renameColumn, moveColumn, setEntryColumn, deleteColumn, addTag, toggleTagHidden, deleteTag,
    addBoardMember, setBoardMemberRole, removeBoardMember, transferBoardOwnership,
    addEntry, updateEntry, moveEntry, deleteEntry, addComment, editComment, deleteComment, saveSettings, saveHouseholdWidget,
  }
}
