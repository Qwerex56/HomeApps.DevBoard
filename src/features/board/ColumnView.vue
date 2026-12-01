<script setup lang="ts">
import { ref } from 'vue'
import { useDevBoard } from '../../composables/useDevBoard'
import type { Column, EntryDoc } from '../../types'
import EntryCard from './EntryCard.vue'

const props = defineProps<{ column: Column }>()
const emit = defineEmits<{ open: [entry: EntryDoc]; move: [entry: EntryDoc] }>()
const b = useDevBoard()
const quick = ref('')
const over = ref(false)
const isEntry = () => b.board.value?.entryColumnId === props.column.id

async function add() {
  if (!quick.value.trim()) return
  if (await b.addEntry(quick.value, props.column.id)) quick.value = ''
}

/** Drop on a card = before it; drop on the column's free space = at the end. */
async function drop(e: DragEvent, index: number | null) {
  over.value = false
  if (!b.boardAccess.value.canEdit) return
  const id = e.dataTransfer?.getData('text/plain')
  const entry = b.boardEntries.value.find((x) => x.id === id)
  if (!entry) return
  await b.moveEntry(entry, props.column.id, index ?? b.byColumn(props.column.id).length)
}
</script>

<template>
  <section
    class="column hm-stack"
    :class="{ over }"
    :aria-label="column.name"
    @dragover="b.boardAccess.value.canEdit && ($event.preventDefault(), (over = true))"
    @dragleave.self="over = false"
    @drop="b.boardAccess.value.canEdit && ($event.preventDefault(), drop($event, null))"
  >
    <header class="hm-row hm-between">
      <strong>{{ column.name }}</strong>
      <span class="hm-badge">{{ b.byColumn(column.id).length }}</span>
    </header>
    <input
      v-if="isEntry() && b.boardAccess.value.canEdit"
      v-model="quick"
      class="hm-input"
      type="text"
      maxlength="120"
      placeholder="Nowa myśl… (Enter)"
      aria-label="Szybkie dodawanie wpisu"
      @keydown.enter.prevent="add"
    />
    <div v-if="!b.byColumn(column.id).length" class="hm-empty drop">Brak zadań</div>
    <div v-for="(entry, i) in b.byColumn(column.id)" :key="entry.id" @dragover="b.boardAccess.value.canEdit && $event.preventDefault()" @drop="b.boardAccess.value.canEdit && ($event.preventDefault(), $event.stopPropagation(), drop($event, i))">
      <EntryCard :entry="entry" @open="emit('open', entry)" @move="emit('move', entry)" />
    </div>
  </section>
</template>

<style scoped>
.column {
  min-width: 17rem;
  flex: 1 0 17rem;
  align-self: flex-start;
  padding: 0.5rem;
  border-radius: var(--hm-radius-lg);
  background: var(--hm-surface-alt);
}
.column.over {
  outline: 2px dashed var(--hm-primary);
}
.drop {
  padding: 1rem 0;
}
@media (max-width: 767px) {
  .column {
    min-width: 0;
    flex-basis: 100%;
  }
}
</style>
