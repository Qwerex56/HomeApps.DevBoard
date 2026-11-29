<script setup lang="ts">
import { computed, ref } from 'vue'
import { useDevBoard } from '../../composables/useDevBoard'
import type { EntryDoc } from '../../types'
import Modal from './Modal.vue'

// "Przenieś do…": the fallback for touch screens and the keyboard (drag and drop is only a convenience).
const props = defineProps<{ entry: EntryDoc }>()
const emit = defineEmits<{ close: [] }>()
const b = useDevBoard()
const column = ref(props.entry.columnId)
const position = ref(0)
const count = computed(() => b.boardEntries.value.filter((e) => e.columnId === column.value && e.id !== props.entry.id).length)

async function move() {
  if (await b.moveEntry(props.entry, column.value, position.value)) emit('close')
}
</script>

<template>
  <Modal :title="`Przenieś: ${entry.title}`" @close="emit('close')">
    <div class="hm-field">
      <label class="hm-label" for="m-col">Kolumna</label>
      <select id="m-col" v-model="column" class="hm-select" @change="position = 0">
        <option v-for="c in b.columns.value" :key="c.id" :value="c.id">{{ c.name }}</option>
      </select>
    </div>
    <div class="hm-field">
      <label class="hm-label" for="m-pos">Pozycja</label>
      <select id="m-pos" v-model.number="position" class="hm-select">
        <option :value="0">Na górze</option>
        <option v-for="n in count" :key="n" :value="n">{{ n === count ? 'Na końcu' : `Po ${n}. wpisie` }}</option>
      </select>
    </div>
    <div class="hm-row">
      <button type="button" class="hm-button" @click="move">Przenieś</button>
      <button type="button" class="hm-button secondary" @click="emit('close')">Anuluj</button>
    </div>
  </Modal>
</template>
