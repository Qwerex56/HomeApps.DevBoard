<script setup lang="ts">
import { ref } from 'vue'
import { HmEmpty } from '@home-apps/vue'
import { useDevBoard } from '../../composables/useDevBoard'
import Modal from './Modal.vue'

// The boards (cards with per-column counters), the archive and "Nowa tablica".
const props = defineProps<{ creating?: boolean }>()
const emit = defineEmits<{ close: [] }>()
const b = useDevBoard()
const form = ref(!!props.creating)
const name = ref('')
const description = ref('')
const repo = ref('')
const archive = ref(false)

const counts = (id: string) => {
  const board = b.allBoards.value.find((x) => x.id === id)!
  const entries = b.entries.items.value.filter((d) => d.value.boardId === id)
  return (board.columns as { id: string; name: string; order: number }[])
    .slice()
    .sort((x, y) => x.order - y.order)
    .map((c) => `${c.name}: ${entries.filter((e) => e.value.columnId === c.id).length}`)
    .join(' · ')
}
function open(id: string) {
  b.selectBoard(id)
  emit('close')
}
async function create() {
  if (name.value.trim() && (await b.createBoard({ name: name.value, description: description.value, repo: repo.value }))) emit('close')
}
</script>

<template>
  <Modal title="Tablice" @close="emit('close')">
    <HmEmpty v-if="!b.allBoards.value.length && !form" icon="🗂️" text="Nie masz jeszcze tablic. Utwórz pierwszą dla swojego projektu.">
      <button type="button" class="hm-button" @click="form = true">Nowa tablica</button>
    </HmEmpty>
    <div v-if="b.allBoards.value.length || form" class="hm-row">
      <button v-if="b.archivedBoards.value.length" type="button" class="hm-chip" :class="{ active: archive }" @click="archive = !archive">Archiwum ({{ b.archivedBoards.value.length }})</button>
      <span class="hm-grow" />
      <button type="button" class="hm-button" @click="form = !form">Nowa tablica</button>
    </div>
    <form v-if="form" class="hm-card hm-stack" @submit.prevent="create">
      <div class="hm-field">
        <label class="hm-label" for="n-name">Nazwa projektu</label>
        <input id="n-name" v-model="name" class="hm-input" maxlength="80" required />
      </div>
      <div class="hm-field">
        <label class="hm-label" for="n-desc">Opis (opcjonalny)</label>
        <textarea id="n-desc" v-model="description" class="hm-textarea" rows="2" maxlength="2000" />
      </div>
      <div class="hm-field">
        <label class="hm-label" for="n-repo">Repozytorium (opcjonalny link)</label>
        <input id="n-repo" v-model="repo" class="hm-input" placeholder="https://github.com/…" />
      </div>
      <button type="submit" class="hm-button" :disabled="!name.trim()">Utwórz tablicę</button>
    </form>
    <div class="hm-grid">
      <button v-for="board in archive ? b.archivedBoards.value : b.activeBoards.value" :key="board.id" type="button" class="hm-card hm-clickable hm-stack card" @click="open(board.id)">
        <strong>{{ board.name }}</strong>
        <span v-if="board.repo" class="hm-muted hm-small hm-truncate">{{ board.repo }}</span>
        <span class="hm-small">{{ counts(board.id) }}</span>
      </button>
    </div>
  </Modal>
</template>

<style scoped>
.card {
  text-align: left;
  font: inherit;
  color: inherit;
}
</style>
