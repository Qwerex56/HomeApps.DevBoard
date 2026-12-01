<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { HmEmpty, HmPage } from '@home-apps/vue'
import { provideDevBoard } from '../../composables/useDevBoard'
import type { EntryDoc } from '../../types'
import BoardListModal from './BoardListModal.vue'
import BoardSettingsModal from './BoardSettingsModal.vue'
import ColumnView from './ColumnView.vue'
import EntryDrawer from './EntryDrawer.vue'
import ExportDialog from './ExportDialog.vue'
import MoveEntryDialog from './MoveEntryDialog.vue'
import SettingsModal from './SettingsModal.vue'

// The page: one view, the open board in the hash (#/?board=<id>); columns side by side, one column with tabs on a phone.
const b = provideDevBoard()
const dialog = ref<'boards' | 'new' | 'export' | 'settings' | 'board' | 'members' | null>(null)
const more = ref(false)
const opened = ref<string | null>(null)
const moving = ref<string | null>(null)
const tab = ref<string>('')
const openedEntry = computed(() => b.boardEntries.value.find((e) => e.id === opened.value) ?? null)
const movingEntry = computed(() => b.boardEntries.value.find((e) => e.id === moving.value) ?? null)
const activeTab = computed(() => (b.columns.value.some((c) => c.id === tab.value) ? tab.value : (b.board.value?.entryColumnId ?? b.columns.value[0]?.id)))
const tagList = computed(() => b.board.value?.tags.filter((t) => !t.hidden) ?? [])
const backoffAt = computed(() => (b.backoff.value ? new Date(b.backoff.value).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' }) : ''))

const roleLabel = computed(() => {
  const a = b.boardAccess.value
  if (a.managedAsAdmin) return 'admin domu'
  return { owner: 'właściciel', editor: 'edytor', viewer: 'czytelnik', admin: 'admin domu' }[a.effectiveRole]
})
const archivedCurrent = computed(() => (b.board.value?.archived ? [b.board.value] : []))
// Losing the right to edit closes a "Przenieś do…" that was open.
watch(
  () => b.boardAccess.value.canEdit,
  (can) => !can && (moving.value = null),
)
const toggleTag = (id: string) => (b.filters.tags = b.filters.tags.includes(id) ? b.filters.tags.filter((t) => t !== id) : [...b.filters.tags, id])
const open = (e: EntryDoc) => (opened.value = e.id)
const move = (e: EntryDoc) => (moving.value = e.id)
</script>

<template>
  <HmPage :title="b.board.value?.name ?? 'Tablica dev'" :subtitle="b.board.value?.repo ?? ''">
    <div v-if="b.loading.value" class="hm-loading" />
    <template v-else>
      <div class="hm-row bar">
        <select v-if="b.activeBoards.value.length" class="hm-select board-select" aria-label="Tablica" :value="b.boardId.value ?? ''" @change="b.selectBoard(($event.target as HTMLSelectElement).value || null)">
          <option value="">Wybierz tablicę…</option>
          <template v-if="b.isHousehold.value">
            <option v-for="x in archivedCurrent" :key="x.id" :value="x.id">{{ x.name }}</option>
            <optgroup v-if="b.myBoards.value.some((y) => !y.archived)" label="Moje tablice">
              <option v-for="x in b.myBoards.value.filter((y) => !y.archived)" :key="x.id" :value="x.id">{{ x.name }}</option>
            </optgroup>
            <optgroup v-if="b.otherAdminBoards.value.some((y) => !y.archived)" label="Inne tablice domu">
              <option v-for="x in b.otherAdminBoards.value.filter((y) => !y.archived)" :key="x.id" :value="x.id">{{ x.name }}</option>
            </optgroup>
          </template>
          <template v-else>
            <option v-for="x in [...b.activeBoards.value, ...archivedCurrent]" :key="x.id" :value="x.id">{{ x.name }}</option>
          </template>
        </select>
        <span v-if="b.isHousehold.value && b.board.value" class="hm-badge" title="Twoja rola na tablicy">{{ roleLabel }}</span>
        <button type="button" class="hm-button secondary" @click="dialog = 'boards'">Tablice</button>
        <button v-if="b.canCreateBoard.value" type="button" class="hm-button" @click="dialog = 'new'">Nowa tablica</button>
        <span class="hm-grow" />
        <button type="button" class="hm-button secondary more-toggle" aria-label="Więcej akcji" :aria-expanded="more" @click="more = !more">⋯</button>
        <div class="actions hm-row" :class="{ open: more }" @click="more = false">
          <template v-if="b.board.value">
            <button v-if="b.isHousehold.value" type="button" class="hm-button secondary" @click="dialog = 'members'">Członkowie</button>
            <button type="button" class="hm-button secondary" :disabled="b.linksBusy.value" @click="b.refreshBoardLinks(true)">Odśwież stan</button>
            <button type="button" class="hm-button secondary" @click="dialog = 'export'">Eksport</button>
            <button v-if="b.boardAccess.value.canManage" type="button" class="hm-button secondary" @click="dialog = 'board'">Ustawienia tablicy</button>
          </template>
          <button type="button" class="hm-button secondary" aria-label="Ustawienia dodatku" @click="dialog = 'settings'">⚙ Ustawienia</button>
        </div>
      </div>

      <div v-if="b.collectionsError.value" class="hm-badge warn hm-row" role="alert">
        <span>Nie udało się wczytać danych tablicy.</span>
        <button type="button" class="hm-button text" @click="b.retryCollections()">Ponów</button>
      </div>
      <p v-if="b.limitWarning.value" class="hm-badge warn" role="status">Zbliżasz się do limitu danych dodatku (1000 wpisów lub komentarzy, 10 MB). Usuń stare wpisy lub tablice.</p>

      <p v-if="b.backoff.value" class="hm-badge warn" role="status">GitHub chwilowo nie odpowiada: pokazuję ostatni znany stan linków. Kolejna próba po {{ backoffAt }}.</p>

      <HmEmpty v-if="b.inaccessibleBoardId.value" icon="🔒" text="Brak dostępu do tej tablicy.">
        <button v-if="b.visibleBoards.value.length" type="button" class="hm-button" @click="dialog = 'boards'">Tablice</button>
      </HmEmpty>
      <template v-else-if="!b.board.value">
        <HmEmpty v-if="b.visibleBoards.value.length" icon="🗂️" text="Wybierz tablicę.">
          <button type="button" class="hm-button" @click="dialog = 'boards'">Tablice</button>
        </HmEmpty>
        <HmEmpty v-else-if="b.canCreateBoard.value" icon="🗂️" :text="b.isHousehold.value ? 'Nie należysz jeszcze do żadnej tablicy. Utwórz własną albo poproś kogoś o dodanie.' : 'Nie masz jeszcze tablic. Utwórz pierwszą dla swojego projektu.'">
          <button type="button" class="hm-button" @click="dialog = 'new'">Nowa tablica</button>
        </HmEmpty>
        <HmEmpty v-else icon="🗂️" text="Nie należysz jeszcze do żadnej tablicy. Poproś domownika o dodanie Cię jako czytelnika." />
      </template>

      <template v-else>
        <div class="hm-row filters">
          <input v-model="b.filters.text" class="hm-input search" type="search" placeholder="Szukaj w tytułach, opisach i komentarzach" aria-label="Szukaj" />
          <select v-model="b.filters.column" class="hm-select" aria-label="Kolumna">
            <option value="">Wszystkie kolumny</option>
            <option v-for="c in b.columns.value" :key="c.id" :value="c.id">{{ c.name }}</option>
          </select>
          <select v-if="b.isHousehold.value" v-model="b.filters.author" class="hm-select" aria-label="Autor">
            <option value="">Wszyscy autorzy</option>
            <option v-for="a in b.boardAuthors.value" :key="a" :value="a">{{ a }}</option>
          </select>
          <button type="button" class="hm-chip" :class="{ active: b.filters.withLinks }" :aria-pressed="b.filters.withLinks" @click="b.filters.withLinks = !b.filters.withLinks">z linkami</button>
          <button type="button" class="hm-chip" :class="{ active: b.filters.openPrs }" :aria-pressed="b.filters.openPrs" @click="b.filters.openPrs = !b.filters.openPrs">otwarte PR-y</button>
          <button type="button" class="hm-chip" :class="{ active: b.filters.byAssistant }" :aria-pressed="b.filters.byAssistant" @click="b.filters.byAssistant = !b.filters.byAssistant">z komentarzem JARVIS-a</button>
        </div>
        <div class="hm-row filters">
          <button v-for="t in tagList" :key="t.id" type="button" class="hm-chip" :class="{ active: b.filters.tags.includes(t.id) }" :aria-pressed="b.filters.tags.includes(t.id)" :style="b.filters.tags.includes(t.id) ? { background: t.color, color: '#fff' } : undefined" @click="toggleTag(t.id)">{{ t.name }}</button>
        </div>

        <div class="hm-tabs only-mobile" role="tablist">
          <button v-for="c in b.columns.value" :id="`tab-${c.id}`" :key="c.id" type="button" role="tab" aria-controls="columns-panel" :aria-selected="activeTab === c.id" @click="tab = c.id">{{ c.name }} ({{ b.byColumn(c.id).length }})</button>
        </div>
        <div id="columns-panel" class="columns" role="tabpanel" :aria-labelledby="`tab-${activeTab}`">
          <ColumnView v-for="c in b.columns.value" :key="c.id" :column="c" :class="{ hidden: activeTab !== c.id }" @open="open" @move="move" />
        </div>
      </template>
    </template>

    <BoardListModal v-if="dialog === 'boards' || dialog === 'new'" :creating="dialog === 'new'" @close="dialog = null" />
    <ExportDialog v-if="dialog === 'export' && b.board.value" @close="dialog = null" />
    <SettingsModal v-if="dialog === 'settings'" @close="dialog = null" />
    <BoardSettingsModal v-if="(dialog === 'board' || dialog === 'members') && b.board.value" :tab="dialog === 'members' ? 'members' : 'settings'" @close="dialog = null" />
    <EntryDrawer v-if="openedEntry && b.board.value" :key="openedEntry.id" :entry="openedEntry" @close="opened = null" />
    <MoveEntryDialog v-if="movingEntry && b.board.value" :entry="movingEntry" @close="moving = null" />
  </HmPage>
</template>

<style scoped>
.bar,
.filters {
  flex-wrap: wrap;
}
.board-select {
  width: auto;
  min-width: 12rem;
}
.search {
  flex: 1 1 14rem;
  width: auto;
}
.columns {
  display: flex;
  gap: 0.75rem;
  overflow-x: auto;
  align-items: flex-start;
  padding-bottom: 0.5rem;
}
.only-mobile {
  display: none;
}
.actions {
  flex-wrap: wrap;
}
.more-toggle {
  display: none;
}
.hm-tabs {
  overflow-x: auto;
  flex-wrap: nowrap;
}
@media (max-width: 767px) {
  .only-mobile {
    display: flex;
  }
  .more-toggle {
    display: inline-flex;
  }
  .actions:not(.open) {
    display: none;
  }
  .actions.open {
    flex-basis: 100%;
  }
  .columns > .hidden {
    display: none;
  }
}
</style>
