<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { effectiveMembers, initialsOf } from '../../../tools-src/lib.js'
import { useDevBoard } from '../../composables/useDevBoard'
import type { BoardMember, BoardMemberRole } from '../../types'

// The people of a household board: who is on it and, for the owner and the household's admins, who may do what (ADR 2.5.3).
const b = useDevBoard()
const board = computed(() => b.board.value!)
const canManage = computed(() => b.boardAccess.value.canManage)
const ownerDeparted = computed(() => b.boardAccess.value.ownerDeparted)
const members = computed(() => effectiveMembers(board.value, b.liveMembers.value) as BoardMember[])
const roleLabel: Record<BoardMemberRole, string> = { editor: 'Edytor', viewer: 'Czytelnik' }
const isGuest = (userId: string) => b.liveMembers.value?.find((m) => m.id === userId)?.role === 'Guest'
const isOwner = (userId: string) => !ownerDeparted.value && board.value.ownerId === userId

const outsiders = computed(() => (b.liveMembers.value ?? []).filter((m) => !members.value.some((x) => x.userId === m.id)))
const addUser = ref('')
const addRole = ref<BoardMemberRole>('editor')
const addingGuest = computed(() => isGuest(addUser.value))

// Candidates for the new owner: Member and above, not the owner already; people of the board, or everybody when the owner left.
const candidates = computed(() =>
  (b.liveMembers.value ?? []).filter(
    (m) => m.role !== 'Guest' && m.id !== board.value.ownerId && (ownerDeparted.value || members.value.some((x) => x.userId === m.id)),
  ),
)
const newOwner = ref('')
const confirming = ref<{ kind: 'remove' | 'transfer'; userId: string } | null>(null)
const nameOf = (userId: string) => b.liveMembers.value?.find((m) => m.id === userId)?.name ?? members.value.find((m) => m.userId === userId)?.name ?? ''

onMounted(() => void b.reloadMembers())

async function add() {
  if (addUser.value && (await b.addBoardMember(addUser.value, addingGuest.value ? 'viewer' : addRole.value))) addUser.value = ''
}
async function confirm() {
  const c = confirming.value
  confirming.value = null
  if (!c) return
  if (c.kind === 'remove') await b.removeBoardMember(c.userId)
  else if (await b.transferBoardOwnership(c.userId)) newOwner.value = ''
}
</script>

<template>
  <div class="hm-stack">
    <p class="hm-muted hm-small">
      Tablica jest widoczna w aplikacji i dla JARVIS-a tylko dla jej członków i adminów domu. Dane dodatku są przechowywane wspólnie dla domu, więc nie wpisuj tu haseł ani sekretów.
    </p>
    <div v-if="b.membersError.value" class="hm-badge warn hm-row" role="alert">
      <span>{{ b.membersError.value }}</span>
      <button type="button" class="hm-button text" @click="b.reloadMembers()">Ponów</button>
    </div>
    <p v-if="ownerDeparted" class="hm-badge warn">Brak właściciela: właściciel opuścił dom. Admin domu może wskazać nowego.</p>

    <ul class="hm-stack plain">
      <li v-for="m in members" :key="m.userId" class="hm-row wrap">
        <img v-if="m.avatarUrl" :src="m.avatarUrl" alt="" class="avatar" />
        <span v-else class="avatar" aria-hidden="true">{{ initialsOf(m.name) }}</span>
        <strong class="hm-grow">{{ m.name }}</strong>
        <span class="hm-badge">{{ isOwner(m.userId) ? 'Właściciel' : roleLabel[m.role] }}</span>
        <span v-if="isGuest(m.userId)" class="hm-badge">Gość domu</span>
        <template v-if="canManage && !isOwner(m.userId)">
          <select
            v-if="!isGuest(m.userId)"
            :value="m.role"
            class="hm-select role"
            :aria-label="`Rola: ${m.name}`"
            @change="b.setBoardMemberRole(m.userId, ($event.target as HTMLSelectElement).value as BoardMemberRole)"
          >
            <option value="editor">Edytor</option>
            <option value="viewer">Czytelnik</option>
          </select>
          <button type="button" class="hm-button text danger" @click="confirming = { kind: 'remove', userId: m.userId }">Usuń</button>
        </template>
      </li>
    </ul>

    <div aria-live="polite">
      <div v-if="confirming" class="hm-card hm-row wrap">
        <span v-if="confirming.kind === 'remove'">Usunąć {{ nameOf(confirming.userId) }} z tablicy? Jej wcześniejsze wpisy i komentarze zostają.</span>
        <span v-else>Przekazać tablicę osobie {{ nameOf(confirming.userId) }}? Dotychczasowy właściciel zostanie edytorem.</span>
        <button type="button" class="hm-button" :class="{ danger: confirming.kind === 'remove' }" @click="confirm">Potwierdź</button>
        <button type="button" class="hm-button secondary" @click="confirming = null">Anuluj</button>
      </div>
    </div>

    <template v-if="canManage">
      <h3 class="hm-subtitle">Dodaj osobę</h3>
      <p v-if="!b.liveMembers.value" class="hm-muted hm-small">Lista domowników nie jest dostępna.</p>
      <div v-else class="hm-row wrap">
        <select v-model="addUser" class="hm-select" aria-label="Domownik">
          <option value="">Wybierz domownika…</option>
          <option v-for="m in outsiders" :key="m.id" :value="m.id">{{ m.name }}{{ m.role === 'Guest' ? ' (gość)' : '' }}</option>
        </select>
        <select v-model="addRole" class="hm-select role" :disabled="addingGuest" aria-label="Rola">
          <option value="editor">Edytor</option>
          <option value="viewer">Czytelnik</option>
        </select>
        <button type="button" class="hm-button" :disabled="!addUser" @click="add">Dodaj</button>
      </div>
      <p v-if="addingGuest" class="hm-muted hm-small">Gość domu może być tylko czytelnikiem.</p>

      <h3 class="hm-subtitle">Przekaż tablicę</h3>
      <div v-if="candidates.length" class="hm-row wrap">
        <select v-model="newOwner" class="hm-select" aria-label="Nowy właściciel">
          <option value="">Wybierz nowego właściciela…</option>
          <option v-for="m in candidates" :key="m.id" :value="m.id">{{ m.name }}</option>
        </select>
        <button type="button" class="hm-button secondary" :disabled="!newOwner" @click="confirming = { kind: 'transfer', userId: newOwner }">Przekaż…</button>
      </div>
      <p v-else class="hm-muted hm-small">Nie ma komu przekazać tablicy: potrzebny jest inny domownik (nie gość).</p>
    </template>
  </div>
</template>

<style scoped>
.wrap {
  flex-wrap: wrap;
}
.plain {
  list-style: none;
  margin: 0;
  padding: 0;
}
.avatar {
  width: 1.75rem;
  height: 1.75rem;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 0.75rem;
  object-fit: cover;
  background: var(--hm-surface-alt);
  flex: none;
}
.role {
  width: auto;
}
</style>
