// The board's data and every change to it, on top of the add-on's `user` collections (ADR 2.1.3).
import { computed, inject, onUnmounted, provide, reactive, ref, watch, type InjectionKey } from 'vue'
import { useCollection, useHomeMix } from '@home-apps/vue'
import * as core from '../../tools-src/lib.js'
import { backoffActive, cacheKey, refreshLinks, type LinkCacheDoc } from '../services/github'
import { watchAssistant } from '../services/assistantWatch'
import type { ActivityDoc, BoardDoc, CommentDoc, EntryDoc, EntryLink, Filters, SettingsDoc } from '../types'

const MAX_ACTIVITIES = 800
const KEEP_ACTIVITIES = 500
const DEFAULT_SETTINGS: SettingsDoc = { pushNotifications: true }

/** Read side, shared with the widget: nothing here writes or listens. */
export function useDevData() {
  const { homemix, context } = useHomeMix()
  const boards = useCollection<BoardDoc>('boards', 'user')
  const entries = useCollection<EntryDoc>('entries', 'user')
  const comments = useCollection<CommentDoc>('comments', 'user')
  const activities = useCollection<ActivityDoc>('activities', 'user')
  const settings = useCollection<SettingsDoc>('settings', 'user')
  const linkCache = useCollection<LinkCacheDoc>('link_cache', 'user')

  const settingsValue = computed<SettingsDoc>(() => settings.items.value.find((d) => d.key === 'config')?.value ?? DEFAULT_SETTINGS)
  const loading = computed(() => [boards, entries, comments, activities, settings, linkCache].some((c) => c.loading.value))
  const allBoards = computed(() => boards.items.value.map((d) => d.value).sort((a, b) => a.name.localeCompare(b.name)))
  return { homemix, context, boards, entries, comments, activities, settings, linkCache, settingsValue, loading, allBoards }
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

function createDevBoard() {
  const data = useDevData()
  const { homemix, context, boards, entries, comments, activities, settings, linkCache, settingsValue } = data

  const boardId = ref<string | null>(hashBoard())
  const filters = reactive<Filters>({ text: '', tags: [], column: '', withLinks: false, openPrs: false, byAssistant: false })
  /** "Nowe od asystenta": only in memory, set by the live watcher, cleared when the entry is opened. */
  const fresh = ref<Record<string, true>>({})
  const tick = ref(Date.now())
  const linksBusy = ref(false)
  const timer = setInterval(() => (tick.value = Date.now()), 30_000)

  const board = computed(() => data.allBoards.value.find((b) => b.id === boardId.value) ?? null)
  const activeBoards = computed(() => data.allBoards.value.filter((b) => !b.archived))
  const archivedBoards = computed(() => data.allBoards.value.filter((b) => b.archived))
  const boardEntries = computed(() => entries.items.value.map((d) => d.value).filter((e) => e.boardId === boardId.value))
  const columns = computed(() => (board.value ? core.sortedColumns(board.value) : []))
  const author = computed(() => settingsValue.value.authorName?.trim() || context.value?.user.name || 'Ja')
  const cacheDocs = computed(() => linkCache.items.value)

  function selectBoard(id: string | null) {
    boardId.value = id
    history.replaceState(null, '', id ? `#/?board=${id}` : '#/')
  }
  watch(
    [() => data.allBoards.value, boardId],
    () => {
      if (data.loading.value) return
      if (boardId.value && !board.value) selectBoard(null)
      // A widget click opens the page without a board: the widget's board, or the only one.
      if (!boardId.value) {
        const wanted = activeBoards.value.find((x) => x.id === settingsValue.value.selectedWidgetBoardId) ?? (activeBoards.value.length === 1 ? activeBoards.value[0] : null)
        if (wanted) selectBoard(wanted.id)
      }
    },
    { flush: 'post' },
  )

  const linksOf = (e: EntryDoc): EntryLink[] => core.overlayLinks(e.links, cacheDocs.value)
  const commentsOf = (entryId: string) =>
    comments.items.value.map((d) => d.value).filter((c) => c.entryId === entryId).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  const commentCount = (entryId: string) => comments.items.value.filter((d) => d.value.entryId === entryId).length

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
    if (f.withLinks && !e.links.length) return false
    if (f.openPrs && !linksOf(e).some((l) => l.kind === 'pr' && l.state === 'open')) return false
    if (f.byAssistant && !commentsOf(e.id).some((c) => c.isAssistant)) return false
    return true
  }
  const filtering = computed(() => !!(filters.text.trim() || filters.tags.length || filters.column || filters.withLinks || filters.openPrs || filters.byAssistant))
  const byColumn = (columnId: string) => core.columnEntries(boardEntries.value.filter(matches), columnId) as EntryDoc[]

  // ---- writing ----

  const collections = { boards, entries, comments, activities, settings, link_cache: linkCache } as const
  type Name = keyof typeof collections

  async function save<T>(name: Name, key: string, value: T) {
    const version = (collections[name].items.value as { key: string; version: number }[]).find((d) => d.key === key)?.version
    await homemix.data.put(name, key, value, { scope: 'user', version })
    await collections[name].refresh()
  }
  async function del(name: Name, key: string) {
    await homemix.data.delete(name, key, { scope: 'user' })
    await collections[name].refresh()
  }
  const refreshAll = () => Promise.all(Object.values(collections).map((c) => c.refresh()))

  /** Runs a change; a version conflict or any error becomes a toast, and the data is read again. */
  async function guard(action: () => Promise<unknown>): Promise<boolean> {
    try {
      await action()
      return true
    } catch (e) {
      const err = e as { code?: string; message?: string }
      const message = err.code === 'homemix.conflict' ? 'Wpis zmienił się w międzyczasie.' : (err.message ?? 'Nie udało się zapisać.')
      await homemix.toast(message, 'error').catch(() => undefined)
      await refreshAll()
      return false
    }
  }

  async function logActivity(type: ActivityDoc['type'], b: BoardDoc, e: EntryDoc, details: string) {
    const a = core.createActivityDoc(type, b, e, details, author.value, false, new Date().toISOString())
    await save('activities', a.id, a)
  }
  async function pruneActivities() {
    const docs = activities.items.value
    if (docs.length <= MAX_ACTIVITIES) return
    for (const d of [...docs].sort((a, b) => a.key.localeCompare(b.key)).slice(0, docs.length - KEEP_ACTIVITIES))
      await homemix.data.delete('activities', d.key, { scope: 'user' }).catch(() => undefined)
    await activities.refresh()
  }

  const saveBoardDoc = (b: BoardDoc) => save('boards', b.id, { ...b, updatedAt: new Date().toISOString() })

  const createBoard = (input: { name: string; description?: string; repo?: string }) =>
    guard(async () => {
      const doc = core.createBoardDoc(input, new Date().toISOString()) as BoardDoc
      await save('boards', doc.id, doc)
      selectBoard(doc.id)
    })
  const updateBoard = (patch: Partial<Pick<BoardDoc, 'name' | 'description' | 'repo' | 'archived'>>) =>
    guard(() => saveBoardDoc({ ...board.value!, ...patch }))

  const deleteBoard = (b: BoardDoc) =>
    guard(async () => {
      for (const d of comments.items.value.filter((x) => x.value.boardId === b.id)) await homemix.data.delete('comments', d.key, { scope: 'user' })
      for (const d of entries.items.value.filter((x) => x.value.boardId === b.id)) await homemix.data.delete('entries', d.key, { scope: 'user' })
      await del('boards', b.id)
      await Promise.all([comments.refresh(), entries.refresh()])
      if (boardId.value === b.id) selectBoard(null)
    })

  // Columns
  const patchColumns = (mutate: (b: BoardDoc) => void) =>
    guard(() => {
      const b = JSON.parse(JSON.stringify(board.value)) as BoardDoc
      mutate(b)
      return saveBoardDoc(b)
    })
  const addColumn = (name: string) => patchColumns((b) => b.columns.push({ id: core.randomHex(8), name: name.trim(), order: b.columns.length }))
  const renameColumn = (id: string, name: string) => patchColumns((b) => void (b.columns.find((c) => c.id === id)!.name = name.trim()))
  const moveColumn = (id: string, delta: number) =>
    patchColumns((b) => {
      const sorted = core.sortedColumns(b) as BoardDoc['columns']
      const from = sorted.findIndex((c) => c.id === id)
      const to = Math.max(0, Math.min(sorted.length - 1, from + delta))
      sorted.splice(to, 0, sorted.splice(from, 1)[0])
      sorted.forEach((c, i) => (c.order = i))
      b.columns = sorted
    })
  const setEntryColumn = (id: string) => patchColumns((b) => void (b.entryColumnId = id))
  const deleteColumn = (id: string, targetId: string | null) =>
    guard(async () => {
      const b = JSON.parse(JSON.stringify(board.value)) as BoardDoc
      if (b.columns.length <= 1) throw new Error('Nie da się usunąć ostatniej kolumny.')
      const inside = core.columnEntries(boardEntries.value, id) as EntryDoc[]
      if (inside.length && !targetId) throw new Error('Wskaż kolumnę, do której przejdą wpisy.')
      let tail = targetId ? (core.columnEntries(boardEntries.value, targetId) as EntryDoc[]) : []
      for (const e of inside) {
        const moved = core.moveEntryDoc(e, targetId, core.orderAt(tail, tail.length), author.value, new Date().toISOString()) as EntryDoc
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
    patchColumns((b) => {
      const exists = b.tags.find((t) => t.name.toLowerCase() === name.trim().toLowerCase())
      if (exists) exists.color = color
      else b.tags.push({ id: `t${core.randomHex(7)}`, name: name.trim(), color })
    })
  const toggleTagHidden = (id: string) => patchColumns((b) => void (b.tags.find((t) => t.id === id)!.hidden = !b.tags.find((t) => t.id === id)!.hidden))
  const deleteTag = (id: string) =>
    guard(async () => {
      for (const e of boardEntries.value.filter((x) => x.tags.includes(id)))
        await save('entries', core.entryKey(e), { ...e, tags: e.tags.filter((t) => t !== id), updatedAt: new Date().toISOString() })
      const b = JSON.parse(JSON.stringify(board.value)) as BoardDoc
      b.tags = b.tags.filter((t) => t.id !== id)
      await saveBoardDoc(b)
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
      const b = board.value!
      const column = columnId ?? b.entryColumnId
      const e = core.createEntryDoc(b, { title, columnId: column }, core.columnEntries(boardEntries.value, column), new Date().toISOString()) as EntryDoc
      await save('entries', core.entryKey(e), e)
      await logActivity('entry_created', b, e, 'Dodano wpis')
      void pruneActivities()
    })
  }
  const updateEntry = (e: EntryDoc, patch: { title: string; description: string; tags: string[]; links: string }) =>
    guard(() => {
      const problem = core.validateText(patch.title, 'Tytuł', core.MAX_TITLE, true) ?? core.validateText(patch.description, 'Opis', core.MAX_DESCRIPTION, false)
      if (problem) throw new Error(problem)
      return save('entries', core.entryKey(e), {
        ...e,
        title: patch.title.trim(),
        description: patch.description.trim() || undefined,
        tags: patch.tags,
        links: core.parseLinks(patch.links, e.links),
        updatedAt: new Date().toISOString(),
      })
    })
  const moveEntry = (e: EntryDoc, columnId: string, index: number) =>
    guard(async () => {
      const siblings = (core.columnEntries(boardEntries.value, columnId) as EntryDoc[]).filter((x) => x.id !== e.id)
      const moved = core.moveEntryDoc(e, columnId, core.orderAt(siblings, index), author.value, new Date().toISOString()) as EntryDoc
      await save('entries', core.entryKey(moved), moved)
      if (moved.columnId !== e.columnId) await logActivity('entry_moved', board.value!, moved, `${core.columnName(board.value, e.columnId)} -> ${core.columnName(board.value, columnId)}`)
    })
  const deleteEntry = (e: EntryDoc) =>
    guard(async () => {
      for (const c of comments.items.value.filter((d) => d.value.entryId === e.id)) await homemix.data.delete('comments', c.key, { scope: 'user' })
      await del('entries', core.entryKey(e))
      await comments.refresh()
    })

  // Comments
  const addComment = (e: EntryDoc, text: string) =>
    guard(async () => {
      const problem = core.validateText(text, 'Komentarz', core.MAX_COMMENT, true)
      if (problem) throw new Error(problem)
      const now = new Date().toISOString()
      const c = core.createCommentDoc(e, text, author.value, false, now) as CommentDoc
      await save('comments', core.commentKey(c), c)
      await logActivity('comment_added', board.value!, e, c.text.slice(0, 120))
    })
  const editComment = (c: CommentDoc, text: string) =>
    guard(() => {
      const problem = core.validateText(text, 'Komentarz', core.MAX_COMMENT, true)
      if (problem) throw new Error(problem)
      return save('comments', core.commentKey(c), { ...c, text: text.trim(), updatedAt: new Date().toISOString() })
    })
  const deleteComment = (c: CommentDoc) => guard(() => del('comments', core.commentKey(c)))

  const saveSettings = (patch: Partial<SettingsDoc>) => guard(() => save('settings', 'config', { ...settingsValue.value, ...patch }))

  // ---- GitHub links (browser only) ----

  const backoff = computed(() => {
    void tick.value
    const until = settingsValue.value.githubBackoffUntil
    return backoffActive(until, Date.now()) ? until! : null
  })

  async function refreshBoardLinks(force = false) {
    if (linksBusy.value || !board.value) return
    linksBusy.value = true
    try {
      const cache = new Map(linkCache.items.value.map((d) => [d.key, d.value]))
      await refreshLinks({
        urls: boardEntries.value.flatMap((e) => e.links.filter((l) => l.kind !== 'link').map((l) => l.url)),
        cache,
        token: settingsValue.value.githubToken,
        backoffUntil: settingsValue.value.githubBackoffUntil,
        force,
        now: Date.now(),
        fetchFn: (url, init) => window.fetch(url, init),
        save: (doc) => homemix.data.put('link_cache', cacheKey(doc.url), doc, { scope: 'user', version: linkCache.items.value.find((d) => d.key === cacheKey(doc.url))?.version }).then(() => undefined),
        setBackoff: (until) => save('settings', 'config', { ...settingsValue.value, githubBackoffUntil: until }),
      })
      await linkCache.refresh()
    } catch {
      // The last known state stays on screen.
    } finally {
      linksBusy.value = false
    }
  }
  // Open board or changed links: ask GitHub about stale ones (link_cache holds for 10 minutes).
  const linkSignature = computed(() => boardEntries.value.map((e) => e.links.map((l) => l.url).join(' ')).join('|'))
  watch([() => board.value?.id, linkSignature, () => data.loading.value], () => !data.loading.value && void refreshBoardLinks(false), { flush: 'post' })

  // ---- live changes ----

  const stopWatching = watchAssistant({
    homemix,
    pushEnabled: () => settingsValue.value.pushNotifications !== false,
    markNew: (entryId) => (fresh.value = { ...fresh.value, [entryId]: true }),
  })
  onUnmounted(() => {
    stopWatching()
    clearInterval(timer)
  })
  const clearFresh = (entryId: string) => {
    const { [entryId]: _gone, ...rest } = fresh.value
    fresh.value = rest
  }

  return {
    ...data, boardId, board, activeBoards, archivedBoards, boardEntries, columns, author, filters, filtering, fresh, backoff, linksBusy,
    selectBoard, byColumn, linksOf, commentsOf, commentCount, clearFresh, refreshBoardLinks,
    createBoard, updateBoard, deleteBoard, addColumn, renameColumn, moveColumn, setEntryColumn, deleteColumn, addTag, toggleTagHidden, deleteTag,
    addEntry, updateEntry, moveEntry, deleteEntry, addComment, editComment, deleteComment, saveSettings,
  }
}
