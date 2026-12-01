<script setup lang="ts">
import { computed, ref } from 'vue'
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
const PRIVACY = 'Tablica jest widoczna w aplikacji i dla JARVIS-a tylko dla jej członków i adminów domu. Dane dodatku są przechowywane wspólnie dla domu, więc nie wpisuj tu haseł ani sekretów.'
const isAdmin = computed(() => b.myHouseholdRole.value === 'Admin' || b.myHouseholdRole.value === 'Owner')
const shown = (mine: boolean) => {
  const list = archive.value ? b.archivedBoards.value : b.activeBoards.value
  return list.filter((x) => b.isHousehold.value && mine === b.accessOf(x).isMember)
}
const roleBadge = (id: string) => {
  const board = b.allBoards.value.find((x) => x.id === id)!
  const a = b.accessOf(board)
  if (a.managedAsAdmin) return 'Zarządzasz jako admin domu'
  return { owner: 'właściciel', editor: 'edytor', viewer: 'czytelnik', admin: 'admin domu' }[a.effectiveRole]
}
const ownerName = (id: string) => {
  const board = b.allBoards.value.find((x) => x.id === id)!
  return b.accessOf(board).ownerDeparted ? '' : ((board.members ?? []).find((m) => m.userId === board.ownerId)?.name ?? '')
}
const departed = (id: string) => b.accessOf(b.allBoards.value.find((x) => x.id === id)!).ownerDeparted
const inWidget = (id: string) => b.settingsValue.value.selectedWidgetBoardId === id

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
    <template v-if="!b.visibleBoards.value.length && !form">
      <HmEmpty v-if="b.canCreateBoard.value" icon="🗂️" :text="b.isHousehold.value ? 'Nie należysz jeszcze do żadnej tablicy. Utwórz własną albo poproś kogoś o dodanie.' : 'Nie masz jeszcze tablic. Utwórz pierwszą dla swojego projektu.'">
        <button type="button" class="hm-button" @click="form = true">Nowa tablica</button>
      </HmEmpty>
      <HmEmpty v-else icon="🗂️" text="Nie należysz jeszcze do żadnej tablicy. Poproś domownika o dodanie Cię jako czytelnika." />
    </template>
    <div v-if="b.visibleBoards.value.length || (form && b.canCreateBoard.value)" class="hm-row">
      <button v-if="b.archivedBoards.value.length" type="button" class="hm-chip" :class="{ active: archive }" @click="archive = !archive">Archiwum ({{ b.archivedBoards.value.length }})</button>
      <span class="hm-grow" />
      <button v-if="b.canCreateBoard.value" type="button" class="hm-button" @click="form = !form">Nowa tablica</button>
    </div>
    <form v-if="form && b.canCreateBoard.value" class="hm-card hm-stack" @submit.prevent="create">
      <p v-if="b.isHousehold.value" class="hm-muted hm-small">{{ PRIVACY }}</p>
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
    <h3 v-if="b.isHousehold.value && shown(true).length" class="hm-subtitle">Moje tablice</h3>
    <div class="hm-grid">
      <div v-for="board in (b.isHousehold.value ? shown(true) : archive ? b.archivedBoards.value : b.activeBoards.value)" :key="board.id" class="hm-stack cardbox">
        <button type="button" class="hm-card hm-clickable hm-stack card" @click="open(board.id)">
          <strong>{{ board.name }}</strong>
          <span v-if="b.isHousehold.value" class="hm-badge">{{ roleBadge(board.id) }}</span>
          <span v-if="board.repo" class="hm-muted hm-small hm-truncate">{{ board.repo }}</span>
          <span class="hm-small">{{ counts(board.id) }}</span>
        </button>
        <span v-if="inWidget(board.id)" class="hm-badge">W widżecie</span>
        <button v-else-if="!board.archived" type="button" class="hm-button text" @click="b.saveSettings({ selectedWidgetBoardId: board.id })">Pokaż w moim widżecie</button>
      </div>
    </div>
    <template v-if="b.isHousehold.value && isAdmin && shown(false).length">
      <h3 class="hm-subtitle">Inne tablice domu</h3>
      <div class="hm-grid">
        <div v-for="board in shown(false)" :key="board.id" class="hm-stack cardbox">
          <button type="button" class="hm-card hm-clickable hm-stack card" @click="open(board.id)">
            <strong>{{ board.name }}</strong>
            <span class="hm-badge">{{ roleBadge(board.id) }}</span>
            <span v-if="departed(board.id)" class="hm-badge warn">Brak właściciela</span>
            <span v-else class="hm-muted hm-small">Właściciel: {{ ownerName(board.id) }}</span>
            <span class="hm-small">{{ counts(board.id) }}</span>
          </button>
          <span v-if="inWidget(board.id)" class="hm-badge">W widżecie</span>
          <button v-else-if="!board.archived" type="button" class="hm-button text" @click="b.saveSettings({ selectedWidgetBoardId: board.id })">Pokaż w moim widżecie</button>
        </div>
      </div>
    </template>
  </Modal>
</template>

<style scoped>
.card {
  text-align: left;
  font: inherit;
  color: inherit;
}
</style>
