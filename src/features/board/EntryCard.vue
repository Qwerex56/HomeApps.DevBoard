<script setup lang="ts">
import { computed } from 'vue'
import { useDevBoard } from '../../composables/useDevBoard'
import type { EntryDoc } from '../../types'
import LinkBadge from './LinkBadge.vue'

const props = defineProps<{ entry: EntryDoc }>()
const emit = defineEmits<{ open: []; move: [] }>()
const b = useDevBoard()
const tags = computed(() => props.entry.tags.map((id) => b.board.value?.tags.find((t) => t.id === id)).filter((t) => !!t))
const links = computed(() => b.linksOf(props.entry))
const comments = computed(() => b.commentCount(props.entry.id))
const canEdit = computed(() => b.boardAccess.value.canEdit)
const isNew = computed(() => !!b.fresh.value[props.entry.id])

function onDrag(e: DragEvent) {
  if (!canEdit.value) return e.preventDefault()
  e.dataTransfer?.setData('text/plain', props.entry.id)
  e.dataTransfer!.effectAllowed = 'move'
}
</script>

<template>
  <div class="wrap-card">
  <article
    class="card hm-card hm-clickable hm-stack"
    :class="{ editable: canEdit }"
    :draggable="canEdit"
    tabindex="0"
    :aria-label="entry.title"
    @dragstart="onDrag"
    @click="emit('open')"
    @keydown.enter.self="emit('open')"
    @keydown.m.self="canEdit && emit('move')"
  >
    <div class="hm-row">
      <span v-if="isNew" class="dot" title="Nowa zmiana" aria-label="Nowa zmiana" />
      <strong class="hm-grow title">{{ entry.title }}</strong>
    </div>
    <span v-if="b.isHousehold.value && entry.authorName" class="hm-muted hm-small">{{ entry.authorName }}</span>
    <div v-if="tags.length" class="hm-row wrap">
      <span v-for="t in tags" :key="t!.id" class="chip" :style="{ background: t!.color }">{{ t!.name }}</span>
    </div>
    <div v-if="links.length || comments" class="hm-row wrap hm-small">
      <LinkBadge v-for="l in links" :key="l.url" :link="l" :stale="!!b.backoff.value && !!l.checkedAt" />
      <span v-if="comments" class="hm-muted" :title="`Komentarze: ${comments}`">💬 {{ comments }}</span>
    </div>
  </article>
  <button v-if="canEdit" type="button" class="hm-button text move" title="Przenieś do…" aria-label="Przenieś do…" @click="emit('move')">⇄</button>
  </div>
</template>

<style scoped>
.wrap-card {
  position: relative;
}
.move {
  position: absolute;
  top: 0.25rem;
  right: 0.25rem;
}
.card {
  cursor: pointer;
  gap: 0.4rem;
  padding-right: 2.5rem;
}
.card.editable {
  cursor: grab;
}
.title {
  overflow-wrap: anywhere;
}
.wrap {
  flex-wrap: wrap;
}
.chip {
  border-radius: 999px;
  padding: 0.05rem 0.5rem;
  font-size: 0.75rem;
  color: #fff;
}
.dot {
  width: 0.6rem;
  height: 0.6rem;
  border-radius: 50%;
  background: var(--hm-primary);
  flex: none;
}
</style>
