<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { TAG_PALETTE } from '../../../tools-src/lib.js'
import { useDevBoard } from '../../composables/useDevBoard'
import BoardMembersPanel from './BoardMembersPanel.vue'
import Modal from './Modal.vue'

// Name, repo, columns, tags, archive and delete of the open board (tab "Ustawienia") and its people (tab "Członkowie", household only).
const props = defineProps<{ tab?: 'settings' | 'members' }>()
const emit = defineEmits<{ close: [] }>()
const b = useDevBoard()
const board = computed(() => b.board.value!)
const canManage = computed(() => b.boardAccess.value.canManage)
const active = ref<'settings' | 'members'>(props.tab ?? (canManage.value ? 'settings' : 'members'))
const problem = ref('')
// Losing the right to manage: in a household the tab of people stays, on an account there is nothing left to show.
watch(canManage, (can) => {
  if (can) return
  if (b.isHousehold.value && b.boardAccess.value.canView) active.value = 'members'
  else emit('close')
})
watch(() => b.boardAccess.value.canView, (can) => !can && emit('close'))
const name = ref(board.value.name)
const description = ref(board.value.description ?? '')
const repo = ref(board.value.repo ?? '')
const newColumn = ref('')
const newTag = ref('')
const tagColor = ref(TAG_PALETTE[3])
const confirmName = ref('')
const deleting = ref(false)
const moveTo = ref<Record<string, string>>({})

// A change made by somebody else flows into the form, unless this person already edited that field.
watch(
  () => [b.board.value?.name ?? '', b.board.value?.description ?? '', b.board.value?.repo ?? ''] as const,
  ([n, d, r], [on, od, or]) => {
    if (name.value === on) name.value = n
    if (description.value === od) description.value = d
    if (repo.value === or) repo.value = r
  },
)
const saveInfo = () => b.updateBoard({ name: name.value.trim(), description: description.value.trim() || undefined, repo: repo.value.trim() || undefined })
async function addColumn() {
  if (newColumn.value.trim() && (await b.addColumn(newColumn.value))) newColumn.value = ''
}
async function addTag() {
  if (newTag.value.trim() && (await b.addTag(newTag.value, tagColor.value))) newTag.value = ''
}
async function removeColumn(id: string) {
  const has = b.boardEntries.value.some((e) => e.columnId === id)
  problem.value = ''
  if (has && !moveTo.value[id]) {
    problem.value = 'Wybierz kolumnę, do której przejdą wpisy.'
    return
  }
  await b.deleteColumn(id, has ? moveTo.value[id] : null)
}
async function archive() {
  if (await b.updateBoard({ archived: !board.value.archived })) emit('close')
}
async function remove() {
  if (confirmName.value === board.value.name && (await b.deleteBoard(board.value))) emit('close')
}
const showInWidget = () => b.saveSettings({ selectedWidgetBoardId: board.value.id })
const householdDefault = computed(() => b.householdWidget.value.defaultBoardId === board.value.id)
const setHouseholdDefault = () => b.saveHouseholdWidget(householdDefault.value ? undefined : board.value.id)
</script>

<template>
  <Modal :title="active === 'members' && !canManage ? 'Członkowie tablicy' : 'Ustawienia tablicy'" @close="emit('close')">
    <div v-if="b.isHousehold.value" class="hm-tabs" role="tablist" aria-label="Ustawienia tablicy">
      <button v-if="canManage" id="bs-tab-settings" type="button" role="tab" :aria-selected="active === 'settings'" aria-controls="bs-panel" @click="active = 'settings'">Ustawienia</button>
      <button id="bs-tab-members" type="button" role="tab" :aria-selected="active === 'members'" aria-controls="bs-panel" @click="active = 'members'">Członkowie</button>
    </div>
    <div id="bs-panel" role="tabpanel" :aria-labelledby="active === 'members' ? 'bs-tab-members' : 'bs-tab-settings'" class="hm-stack">
    <BoardMembersPanel v-if="active === 'members' && b.isHousehold.value" />
    <template v-else-if="canManage">
    <div class="hm-field">
      <label class="hm-label" for="b-name">Nazwa</label>
      <input id="b-name" v-model="name" class="hm-input" maxlength="80" />
    </div>
    <div class="hm-field">
      <label class="hm-label" for="b-desc">Opis</label>
      <textarea id="b-desc" v-model="description" class="hm-textarea" rows="2" maxlength="2000" />
    </div>
    <div class="hm-field">
      <label class="hm-label" for="b-repo">Repozytorium (link)</label>
      <input id="b-repo" v-model="repo" class="hm-input" placeholder="https://github.com/…" />
    </div>
    <div class="hm-row">
      <button type="button" class="hm-button" :disabled="!name.trim()" @click="saveInfo">Zapisz</button>
      <button type="button" class="hm-button secondary" @click="showInWidget">Pokaż w moim widżecie</button>
      <button v-if="b.isHousehold.value" type="button" class="hm-button secondary" @click="setHouseholdDefault">
        {{ householdDefault ? 'Nie jest już domyślną tablicą widżetu domu' : 'Ustaw jako domyślną tablicę widżetu domu' }}
      </button>
    </div>
    <p v-if="problem" class="hm-badge warn" role="alert">{{ problem }}</p>

    <h3 class="hm-subtitle">Kolumny</h3>
    <ul class="hm-stack plain">
      <li v-for="(c, i) in b.columns.value" :key="c.id" class="hm-row wrap">
        <input :value="c.name" class="hm-input grow" :aria-label="`Nazwa kolumny ${c.name}`" @change="b.renameColumn(c.id, ($event.target as HTMLInputElement).value)" />
        <button type="button" class="hm-button text" :disabled="i === 0" aria-label="W górę" @click="b.moveColumn(c.id, -1)">←</button>
        <button type="button" class="hm-button text" :disabled="i === b.columns.value.length - 1" aria-label="W dół" @click="b.moveColumn(c.id, 1)">→</button>
        <button type="button" class="hm-button text" :disabled="board.entryColumnId === c.id" @click="b.setEntryColumn(c.id)">
          {{ board.entryColumnId === c.id ? 'Wejściowa' : 'Ustaw jako wejściową' }}
        </button>
        <template v-if="b.columns.value.length > 1">
          <select v-if="b.boardEntries.value.some((e) => e.columnId === c.id)" v-model="moveTo[c.id]" class="hm-select" :aria-label="`Wpisy z ${c.name} przejdą do`">
            <option :value="undefined">Wpisy przejdą do…</option>
            <option v-for="o in b.columns.value.filter((x) => x.id !== c.id)" :key="o.id" :value="o.id">{{ o.name }}</option>
          </select>
          <button type="button" class="hm-button text danger" @click="removeColumn(c.id)">Usuń</button>
        </template>
      </li>
    </ul>
    <div class="hm-row">
      <input v-model="newColumn" class="hm-input grow" maxlength="40" placeholder="Nowa kolumna" aria-label="Nowa kolumna" @keydown.enter.prevent="addColumn" />
      <button type="button" class="hm-button secondary" @click="addColumn">Dodaj</button>
    </div>

    <h3 class="hm-subtitle">Tagi</h3>
    <div class="hm-row wrap">
      <span v-for="t in board.tags" :key="t.id" class="hm-row tag">
        <span class="chip" :style="{ background: t.color, opacity: t.hidden ? 0.4 : 1 }">{{ t.name }}</span>
        <button v-if="t.builtin" type="button" class="hm-button text" @click="b.toggleTagHidden(t.id)">{{ t.hidden ? 'Pokaż' : 'Ukryj' }}</button>
        <button v-else type="button" class="hm-button text danger" :aria-label="`Usuń tag ${t.name}`" @click="b.deleteTag(t.id)">✕</button>
      </span>
    </div>
    <div class="hm-row wrap">
      <input v-model="newTag" class="hm-input grow" maxlength="24" placeholder="Nowy tag" aria-label="Nowy tag" @keydown.enter.prevent="addTag" />
      <button v-for="c in TAG_PALETTE" :key="c" type="button" class="swatch" :class="{ on: tagColor === c }" :aria-pressed="tagColor === c" :style="{ background: c }" :aria-label="`Kolor ${c}`" @click="tagColor = c" />
      <button type="button" class="hm-button secondary" @click="addTag">Dodaj tag</button>
    </div>

    <h3 class="hm-subtitle">Archiwum i usuwanie</h3>
    <button type="button" class="hm-button secondary" @click="archive">{{ board.archived ? 'Przywróć z archiwum' : 'Archiwizuj tablicę' }}</button>
    <button v-if="!deleting" type="button" class="hm-button danger text" @click="deleting = true">Usuń tablicę…</button>
    <div v-else class="hm-field">
      <label class="hm-label" for="b-confirm">Wpisz nazwę tablicy („{{ board.name }}”), aby usunąć ją z wpisami i komentarzami</label>
      <input id="b-confirm" v-model="confirmName" class="hm-input" />
      <button type="button" class="hm-button danger" :disabled="confirmName !== board.name" @click="remove">Usuń na stałe</button>
    </div>
    </template>
    </div>
  </Modal>
</template>

<style scoped>
.wrap {
  flex-wrap: wrap;
}
.hm-tabs {
  overflow-x: auto;
  flex-wrap: nowrap;
}
.plain {
  list-style: none;
  margin: 0;
  padding: 0;
}
.grow {
  flex: 1 1 8rem;
  width: auto;
}
.chip {
  border-radius: 999px;
  padding: 0.05rem 0.5rem;
  font-size: 0.75rem;
  color: #fff;
}
.swatch {
  width: 1.4rem;
  height: 1.4rem;
  border-radius: 50%;
  border: 2px solid transparent;
  cursor: pointer;
}
.swatch.on {
  border-color: var(--hm-text);
}
</style>
