<script setup lang="ts">
import { computed } from 'vue'
import { HmEmpty, HmWidget, useWidget } from '@home-apps/vue'
import { useDevData } from '../../composables/useDevBoard'

// Small: "DRAFT: 7 · nowe od JARVIS-a: 2"; Medium: the same and the 3 newest entries of the entry column.
// "Nowe" are the assistant's changes of the last 24 hours (the page's dot lives in its memory only).
const { allBoards, entries, activities, settingsValue, loading } = useDevData()
const { size } = useWidget()
const board = computed(() => allBoards.value.find((b) => b.id === settingsValue.value.selectedWidgetBoardId && !b.archived) ?? allBoards.value.find((b) => !b.archived))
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
  <HmWidget :title="board?.name ?? 'Tablica dev'" icon="🗂️">
    <div v-if="loading" class="hm-loading" />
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
