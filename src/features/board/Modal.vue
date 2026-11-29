<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'

// A plain dialog (or side panel with `side`): Esc and a click outside close it.
defineProps<{ title: string; side?: boolean }>()
const emit = defineEmits<{ close: [] }>()
const onKey = (e: KeyboardEvent) => e.key === 'Escape' && emit('close')
onMounted(() => window.addEventListener('keydown', onKey))
onUnmounted(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <div class="backdrop" :class="{ side }" @mousedown.self="emit('close')">
    <section class="panel hm-card hm-stack" role="dialog" aria-modal="true" :aria-label="title">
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
