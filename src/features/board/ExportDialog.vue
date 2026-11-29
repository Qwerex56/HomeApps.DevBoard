<script setup lang="ts">
import { computed, ref } from 'vue'
import { renderMarkdown } from '../../../tools-src/lib.js'
import { useDevBoard } from '../../composables/useDevBoard'
import Modal from './Modal.vue'

// Markdown for a specification: built from the board's data only, the GitHub token never enters it.
const emit = defineEmits<{ close: [] }>()
const b = useDevBoard()
const excluded = ref<string[]>([])
const noComments = ref(false)
const groupBy = ref<'column' | 'tag'>('column')
const copied = ref(false)

const text = computed(() =>
  renderMarkdown(b.board.value!, b.boardEntries.value, b.comments.items.value.map((d) => d.value).filter((c) => c.boardId === b.boardId.value), b.linkCache.items.value, {
    excludeColumns: excluded.value,
    noComments: noComments.value,
    groupBy: groupBy.value,
  }),
)

async function copy() {
  await navigator.clipboard?.writeText(text.value).then(() => (copied.value = true), () => undefined)
}
function download() {
  const url = URL.createObjectURL(new Blob([text.value], { type: 'text/markdown' }))
  const a = Object.assign(document.createElement('a'), { href: url, download: `${b.board.value!.name}.md` })
  a.click()
  URL.revokeObjectURL(url)
}
</script>

<template>
  <Modal title="Eksport do Markdown" @close="emit('close')">
    <fieldset class="hm-field">
      <legend class="hm-label">Pomiń kolumny</legend>
      <label v-for="c in b.columns.value" :key="c.id" class="hm-row">
        <input v-model="excluded" type="checkbox" :value="c.id" /> {{ c.name }}
      </label>
    </fieldset>
    <label class="hm-row"><input v-model="noComments" type="checkbox" /> Bez komentarzy</label>
    <div class="hm-field">
      <label class="hm-label" for="x-group">Grupowanie</label>
      <select id="x-group" v-model="groupBy" class="hm-select">
        <option value="column">Po kolumnach</option>
        <option value="tag">Po tagach</option>
      </select>
    </div>
    <textarea class="hm-textarea" rows="12" readonly :value="text" aria-label="Wynik eksportu" />
    <div class="hm-row">
      <button type="button" class="hm-button" @click="copy">{{ copied ? 'Skopiowano' : 'Kopiuj' }}</button>
      <button type="button" class="hm-button secondary" @click="download">Pobierz .md</button>
    </div>
  </Modal>
</template>
