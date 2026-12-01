<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref } from 'vue'

// A plain dialog (or side panel with `side`): Esc and a click outside close it; Tab stays inside, focus returns to the opener on close.
defineProps<{ title: string; side?: boolean }>()
const emit = defineEmits<{ close: [] }>()
const panel = ref<HTMLElement | null>(null)
let opener: HTMLElement | null = null
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') return emit('close')
  if (e.key !== 'Tab' || !panel.value) return
  const items = [...panel.value.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.offsetParent !== null || x === document.activeElement)
  if (!items.length) {
    e.preventDefault()
    return panel.value.focus()
  }
  const first = items[0]
  const last = items[items.length - 1]
  const active = document.activeElement
  if (e.shiftKey && (active === first || !panel.value.contains(active))) {
    e.preventDefault()
    last.focus()
  } else if (!e.shiftKey && (active === last || !panel.value.contains(active))) {
    e.preventDefault()
    first.focus()
  }
}
onMounted(() => {
  opener = document.activeElement as HTMLElement | null
  window.addEventListener('keydown', onKey)
  void nextTick(() => (panel.value?.querySelector<HTMLElement>('input, textarea, select') ?? panel.value)?.focus())
})
onUnmounted(() => {
  window.removeEventListener('keydown', onKey)
  opener?.focus?.()
})
</script>

<template>
  <div class="backdrop" :class="{ side }" @mousedown.self="emit('close')">
    <section ref="panel" class="panel hm-card hm-stack" tabindex="-1" role="dialog" aria-modal="true" :aria-label="title">
      <header class="hm-row hm-between">
        <h2 class="hm-subtitle hm-grow">{{ title }}</h2>
        <button type="button" class="hm-button text" aria-label="Zamknij" @click="emit('close')">✕</button>
      </header>
      <slot />
    </section>
  </div>
</template>

<style scoped>
.backdrop {
  position: fixed;
  inset: 0;
  z-index: 50;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0.75rem;
  background: rgb(0 0 0 / 0.45);
}
.backdrop.side {
  justify-content: flex-end;
  align-items: stretch;
  padding: 0;
}
.panel {
  width: min(36rem, 100%);
  max-height: 100%;
  overflow-y: auto;
  background: var(--hm-surface);
}
.side .panel {
  width: min(32rem, 100%);
  border-radius: 0;
}
</style>
