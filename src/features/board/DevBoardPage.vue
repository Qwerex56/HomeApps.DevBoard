<script setup lang="ts">
import { computed, ref } from 'vue'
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
const dialog = ref<'boards' | 'new' | 'export' | 'settings' | 'board' | null>(null)
const opened = ref<string | null>(null)
const moving = ref<string | null>(null)
const tab = ref<string>('')
const openedEntry = computed(() => b.boardEntries.value.find((e) => e.id === opened.value) ?? null)
const movingEntry = computed(() => b.boardEntries.value.find((e) => e.id === moving.value) ?? null)
const activeTab = computed(() => (b.columns.value.some((c) => c.id === tab.value) ? tab.value : (b.board.value?.entryColumnId ?? b.columns.value[0]?.id)))
const tagList = computed(() => b.board.value?.tags.filter((t) => !t.hidden) ?? [])
const backoffAt = computed(() => (b.backoff.value ? new Date(b.backoff.value).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' }) : ''))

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
          <option v-for="x in [...b.activeBoards.value, ...(b.board.value?.archived ? [b.board.value] : [])]" :key="x.id" :value="x.id">{{ x.name }}</option>
        </select>
        <button type="button" class="hm-button secondary" @click="dialog = 'boards'">Tablice</button>
        <button type="button" class="hm-button" @click="dialog = 'new'">Nowa tablica</button>
        <span class="hm-grow" />
        <template v-if="b.board.value">
          <button type="button" class="hm-button secondary" :disabled="b.linksBusy.value" @click="b.refreshBoardLinks(true)">Odśwież stan</button>
          <button type="button" class="hm-button secondary" @click="dialog = 'export'">Eksport</button>
          <button type="button" class="hm-button secondary" @click="dialog = 'board'">Ustawienia tablicy</button>
        </template>
        <button type="button" class="hm-button secondary" aria-label="Ustawienia dodatku" @click="dialog = 'settings'">⚙ Ustawienia</button>
      </div>

      <p v-if="b.backoff.value" class="hm-badge warn" role="status">GitHub chwilowo nie odpowiada: pokazuję ostatni znany stan linków. Kolejna próba po {{ backoffAt }}.</p>

      <HmEmpty v-if="!b.board.value" icon="🗂️" :text="b.allBoards.value.length ? 'Wybierz tablicę.' : 'Nie masz jeszcze tablic. Utwórz pierwszą dla swojego projektu.'">
        <button type="button" class="hm-button" @click="dialog = b.allBoards.value.length ? 'boards' : 'new'">{{ b.allBoards.value.length ? 'Tablice' : 'Nowa tablica' }}</button>
      </HmEmpty>

      <template v-else>
        <div class="hm-row filters">
          <input v-model="b.filters.text" class="hm-input search" type="search" placeholder="Szukaj w tytułach, opisach i komentarzach" aria-label="Szukaj" />
          <select v-model="b.filters.column" class="hm-select" aria-label="Kolumna">
            <option value="">Wszystkie kolumny</option>
            <option v-for="c in b.columns.value" :key="c.id" :value="c.id">{{ c.name }}</option>
          </select>
          <button type="button" class="hm-chip" :class="{ active: b.filters.withLinks }" :aria-pressed="b.filters.withLinks" @click="b.filters.withLinks = !b.filters.withLinks">z linkami</button>
          <button type="button" class="hm-chip" :class="{ active: b.filters.openPrs }" :aria-pressed="b.filters.openPrs" @click="b.filters.openPrs = !b.filters.openPrs">otwarte PR-y</button>
          <button type="button" class="hm-chip" :class="{ active: b.filters.byAssistant }" :aria-pressed="b.filters.byAssistant" @click="b.filters.byAssistant = !b.filters.byAssistant">z komentarzem JARVIS-a</button>
        </div>
        <div class="hm-row filters">
          <button v-for="t in tagList" :key="t.id" type="button" class="hm-chip" :class="{ active: b.filters.tags.includes(t.id) }" :aria-pressed="b.filters.tags.includes(t.id)" :style="b.filters.tags.includes(t.id) ? { background: t.color, color: '#fff' } : undefined" @click="toggleTag(t.id)">{{ t.name }}</button>
        </div>

        <div class="hm-tabs only-mobile" role="tablist">
          <button v-for="c in b.columns.value" :key="c.id" type="button" role="tab" :aria-selected="activeTab === c.id" @click="tab = c.id">{{ c.name }} ({{ b.byColumn(c.id).length }})</button>
        </div>
        <div class="columns">
          <ColumnView v-for="c in b.columns.value" :key="c.id" :column="c" :class="{ hidden: activeTab !== c.id }" @open="open" @move="move" />
        </div>
      </template>
    </template>

    <BoardListModal v-if="dialog === 'boards' || dialog === 'new'" :creating="dialog === 'new'" @close="dialog = null" />
    <ExportDialog v-if="dialog === 'export' && b.board.value" @close="dialog = null" />
    <SettingsModal v-if="dialog === 'settings'" @close="dialog = null" />
    <BoardSettingsModal v-if="dialog === 'board' && b.board.value" @close="dialog = null" />
    <EntryDrawer v-if="openedEntry" :key="openedEntry.id" :entry="openedEntry" @close="opened = null" />
    <MoveEntryDialog v-if="movingEntry" :entry="movingEntry" @close="moving = null" />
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
@media (max-width: 767px) {
  .only-mobile {
    display: flex;
  }
  .columns > .hidden {
    display: none;
  }
}
</style>
