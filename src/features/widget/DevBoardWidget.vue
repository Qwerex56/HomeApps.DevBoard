<script setup lang="ts">
import { computed } from 'vue'
import { HmEmpty, HmWidget, useWidget } from '@home-apps/vue'
import { useDevData } from '../../composables/useDevBoard'

// Small: "DRAFT: 7 · nowe od JARVIS-a: 2"; Medium: the same and the 3 newest entries of the entry column.
// "Nowe" are the assistant's changes of the last 24 hours (the page's dot lives in its memory only).
// Only what the person may see: a board they are not on shows as "Brak dostępu do tej tablicy" (no name, no numbers). Not on the wall tablet.
const { allBoards, visibleBoards, entries, activities, settingsValue, householdWidget, loading, isHousehold, accessOf } = useDevData()
const { size, isWall } = useWidget()
const active = computed(() => visibleBoards.value.filter((b) => !b.archived))
const selected = computed(() => allBoards.value.find((b) => b.id === settingsValue.value.selectedWidgetBoardId && !b.archived))
const selectedBlocked = computed(() => !!selected.value && !accessOf(selected.value).canView)
// The person's choice, then the household's default (when they may see it), then a board of theirs, then any.
const board = computed(() => {
  const byId = (id?: string) => active.value.find((b) => b.id === id)
  return byId(settingsValue.value.selectedWidgetBoardId) ?? byId(householdWidget.value.defaultBoardId) ?? active.value.find((b) => accessOf(b).isMember) ?? active.value[0] ?? null
})
const noAccess = computed(() => selectedBlocked.value || (!board.value && isHousehold.value && allBoards.value.some((b) => !b.archived)))
const inEntryColumn = computed(() =>
  entries.items.value
    .map((d) => d.value)
    .filter((e) => e.boardId === board.value?.id && e.columnId === board.value?.entryColumnId)
    .sort((a, b) => a.order - b.order),
)
const entryColumn = computed(() => board.value?.columns.find((c) => c.id === board.value?.entryColumnId)?.name ?? 'DRAFT')
const news = computed(() => {
  const since = new Date(Date.now() - 86400000).toISOString()
  return activities.items.value.filter((d) => d.value.isAssistant && d.value.boardId === board.value?.id && d.value.at > since).length
})
</script>

<template>
  <HmWidget :title="noAccess || isWall ? 'Tablica dev' : (board?.name ?? 'Tablica dev')" icon="🗂️" :clickable="Boolean(board) && !noAccess && !isWall">
    <HmEmpty v-if="isWall" icon="🗂️" text="Tablice dev nie są wyświetlane na tablecie ściennym." />
    <div v-else-if="loading" class="hm-loading" />
    <HmEmpty v-else-if="noAccess" icon="🔒" text="Brak dostępu do tej tablicy" />
    <HmEmpty v-else-if="!board" icon="🗂️" text="Brak tablic" />
    <template v-else>
      <p class="hm-big">{{ entryColumn }}: {{ inEntryColumn.length }} · nowe od JARVIS-a: {{ news }}</p>
      <ul v-if="size !== 'Small'" class="hm-stack list">
        <li v-for="e in inEntryColumn.slice(0, 3)" :key="e.id" class="hm-truncate">{{ e.title }}</li>
        <li v-if="!inEntryColumn.length" class="hm-muted">Brak zadań</li>
      </ul>
    </template>
  </HmWidget>
</template>

<style scoped>
.list {
  list-style: none;
  margin: 0;
  padding: 0;
}
.hm-big {
  margin: 0;
  font-size: 1.1em;
}
</style>
