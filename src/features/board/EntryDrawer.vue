<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { commentLabel, columnName } from '../../../tools-src/lib.js'
import { useDevBoard } from '../../composables/useDevBoard'
import { renderSafe } from '../../services/markdown'
import type { CommentDoc, EntryDoc } from '../../types'
import LinkBadge from './LinkBadge.vue'
import Modal from './Modal.vue'

const props = defineProps<{ entry: EntryDoc }>()
const emit = defineEmits<{ close: [] }>()
const b = useDevBoard()

const title = ref(props.entry.title)
const description = ref(props.entry.description ?? '')
const tags = ref([...props.entry.tags])
const links = ref(props.entry.links.map((l) => l.url).join('\n'))
const preview = ref(false)
const newComment = ref('')
const editing = ref<string | null>(null)
const editText = ref('')
/** Inline confirmations (no window.confirm): the entry, or the id of a comment. */
const confirming = ref<'entry' | string | null>(null)
const canEdit = computed(() => b.boardAccess.value.canEdit)

// Opening the drawer clears "nowe" for this entry (memory only, no write).
onMounted(() => b.clearFresh(props.entry.id))
watch(() => props.entry.id, (id) => b.clearFresh(id))

const current = computed(() => b.boardEntries.value.find((e) => e.id === props.entry.id) ?? props.entry)
const comments = computed(() => b.commentsOf(props.entry.id))
const shownLinks = computed(() => b.linksOf(current.value))
const visibleTags = computed(() => b.board.value!.tags.filter((t) => !t.hidden || tags.value.includes(t.id)))
// A change made by somebody else flows into the form, unless this person has already started typing in that field.
watch(
  () => [current.value.title, current.value.description ?? '', current.value.tags.join(), current.value.links.map((l) => l.url).join('\n')] as const,
  ([t, d, g, l], [ot, od, og, ol]) => {
    if (title.value === ot) title.value = t
    if (description.value === od) description.value = d
    if (tags.value.join() === og) tags.value = [...current.value.tags]
    if (links.value.trim() === ol) links.value = l
  },
)
// Losing the right to edit drops a comment being edited.
watch(canEdit, (can) => {
  if (!can) {
    editing.value = null
    editText.value = ''
    confirming.value = null
  }
})
const dirty = computed(
  () =>
    title.value !== current.value.title ||
    description.value !== (current.value.description ?? '') ||
    tags.value.join() !== current.value.tags.join() ||
    links.value.trim() !== current.value.links.map((l) => l.url).join('\n'),
)

const save = () => b.updateEntry(current.value, { title: title.value, description: description.value, tags: tags.value, links: links.value })
async function comment() {
  if (await b.addComment(current.value, newComment.value)) newComment.value = ''
}
async function saveComment(id: string) {
  const c = comments.value.find((x) => x.id === id)
  if (c && (await b.editComment(c, editText.value))) editing.value = null
}
async function remove() {
  confirming.value = null
  if (await b.deleteEntry(current.value)) emit('close')
}
async function removeComment(c: CommentDoc) {
  confirming.value = null
  await b.deleteComment(c)
}
const toggleTag = (id: string) => (tags.value = tags.value.includes(id) ? tags.value.filter((t) => t !== id) : [...tags.value, id])
const when = (iso: string) => new Date(iso).toLocaleString('pl-PL', { dateStyle: 'short', timeStyle: 'short' })
</script>

<template>
  <Modal title="Wpis" side @close="emit('close')">
    <div class="hm-field">
      <template v-if="canEdit">
        <label class="hm-label" for="e-title">Tytuł</label>
        <input id="e-title" v-model="title" class="hm-input" maxlength="120" />
      </template>
      <h3 v-else class="hm-subtitle title">{{ current.title }}</h3>
      <p v-if="b.isHousehold.value && current.authorName" class="hm-muted hm-small">Autor: {{ current.authorName }}</p>
    </div>
    <div class="hm-field">
      <div class="hm-row hm-between">
        <label class="hm-label" for="e-desc">Opis (Markdown)</label>
        <button v-if="canEdit" type="button" class="hm-button text" @click="preview = !preview">{{ preview ? 'Edytuj' : 'Podgląd' }}</button>
      </div>
      <!-- renderSafe escapes HTML first and allows http(s) links only -->
      <div v-if="preview || !canEdit" class="md" v-html="renderSafe(canEdit ? description : (current.description ?? '')) || '<p>Brak opisu.</p>'" />
      <textarea v-else id="e-desc" v-model="description" class="hm-textarea" rows="6" maxlength="2000" />
    </div>
    <div class="hm-field">
      <span class="hm-label">Tagi</span>
      <div class="hm-row wrap">
        <button
          v-for="t in visibleTags"
          :key="t.id"
          type="button"
          class="hm-chip"
          :class="{ active: tags.includes(t.id) }"
          :aria-pressed="tags.includes(t.id)"
          :disabled="!canEdit"
          :style="tags.includes(t.id) ? { background: t.color, color: '#fff' } : undefined"
          @click="toggleTag(t.id)"
        >
          {{ t.name }}
        </button>
      </div>
    </div>
    <div class="hm-field">
      <label class="hm-label" for="e-links">Linki (po jednym w linii, do 10)</label>
      <textarea id="e-links" v-model="links" class="hm-textarea" rows="3" placeholder="https://github.com/…/pull/12" :readonly="!canEdit" />
      <div v-if="shownLinks.length" class="hm-row wrap">
        <LinkBadge v-for="l in shownLinks" :key="l.url" :link="l" :stale="!!b.backoff.value && !!l.checkedAt" />
        <button type="button" class="hm-button secondary" :disabled="b.linksBusy.value" @click="b.refreshBoardLinks(true)">Odśwież stan</button>
      </div>
    </div>
    <div v-if="canEdit" class="hm-row">
      <button type="button" class="hm-button" :disabled="!dirty" @click="save">Zapisz</button>
      <button type="button" class="hm-button danger text" @click="confirming = 'entry'">Usuń wpis</button>
    </div>
    <div aria-live="polite">
      <div v-if="confirming === 'entry'" class="hm-row wrap">
        <span>Usunąć wpis „{{ current.title }}” razem z komentarzami?</span>
        <button type="button" class="hm-button danger" @click="remove">Usuń na stałe</button>
        <button type="button" class="hm-button secondary" @click="confirming = null">Anuluj</button>
      </div>
    </div>

    <h3 class="hm-subtitle">Historia</h3>
    <p v-if="!current.history.length" class="hm-muted hm-small">Wpis nie był przenoszony.</p>
    <ul class="hm-stack plain hm-small">
      <li v-for="h in current.history" :key="h.at">{{ when(h.at) }}: {{ columnName(b.board.value, h.fromColumn) }} → {{ columnName(b.board.value, h.toColumn) }} ({{ h.by }})</li>
    </ul>

    <h3 class="hm-subtitle">Komentarze</h3>
    <ul class="hm-stack plain">
      <li v-for="c in comments" :key="c.id" class="hm-card hm-stack" :class="{ assistant: c.isAssistant }">
        <div class="hm-row hm-small">
          <span v-if="c.isAssistant" class="pi pi-sparkles" aria-hidden="true">✨</span>
          <strong class="hm-grow">{{ commentLabel(c) }}</strong>
          <span v-if="c.isAssistant" class="hm-badge">JARVIS</span>
          <span class="hm-muted">{{ when(c.createdAt) }}</span>
        </div>
        <template v-if="editing === c.id">
          <textarea v-model="editText" class="hm-textarea" rows="3" maxlength="2000" />
          <div class="hm-row">
            <button type="button" class="hm-button" @click="saveComment(c.id)">Zapisz</button>
            <button type="button" class="hm-button secondary" @click="editing = null">Anuluj</button>
          </div>
        </template>
        <template v-else>
          <p class="text">{{ c.text }}</p>
          <div v-if="b.canModifyComment(c)" class="hm-row wrap">
            <button type="button" class="hm-button text" @click="((editing = c.id), (editText = c.text))">Popraw</button>
            <button type="button" class="hm-button text danger" @click="confirming = c.id">Usuń</button>
          </div>
          <div aria-live="polite">
            <div v-if="confirming === c.id" class="hm-row wrap">
              <span>Usunąć komentarz?</span>
              <button type="button" class="hm-button danger" @click="removeComment(c)">Usuń</button>
              <button type="button" class="hm-button secondary" @click="confirming = null">Anuluj</button>
            </div>
          </div>
        </template>
      </li>
    </ul>
 <div v-if="canEdit" class="hm-field">
      <textarea v-model="newComment" class="hm-textarea" rows="2" maxlength="2000" placeholder="Dodaj komentarz…" aria-label="Nowy komentarz" />
      <button type="button" class="hm-button" :disabled="!newComment.trim()" @click="comment">Dodaj komentarz</button>
    </div>
  </Modal>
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
.title {
  overflow-wrap: anywhere;
  margin: 0;
}
.text {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  margin: 0;
}
.assistant {
  border-left: 3px solid var(--hm-primary);
}
.md :deep(p),
.md :deep(ul) {
  margin: 0.25rem 0;
}
.md :deep(code) {
  background: var(--hm-surface-alt);
  padding: 0 0.25em;
  border-radius: 4px;
}
</style>
