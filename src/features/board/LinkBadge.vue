<script setup lang="ts">
import { computed } from 'vue'
import { linkLabel } from '../../../tools-src/lib.js'
import type { EntryLink } from '../../types'

// A GitHub link with its last known state: colour and icon by state, tooltip with the check date.
const props = defineProps<{ link: EntryLink; stale?: boolean }>()
const icon = computed(() => ({ merged: '🟣', open: '🟢', draft: '⚪', closed: '🔴' })[props.link.state ?? 'open'] ?? '')
const tone = computed(() => ({ merged: 'success', open: 'success', draft: '', closed: 'danger' })[props.link.state ?? ''] ?? '')
const title = computed(() => {
  const parts = [props.link.summary, props.link.checkedAt ? `sprawdzono ${new Date(props.link.checkedAt).toLocaleString('pl-PL')}` : 'stan jeszcze nie sprawdzony']
  if (props.stale) parts.push('GitHub chwilowo nie odpowiada: ostatni znany stan')
  return parts.filter(Boolean).join(' · ')
})
</script>

<template>
  <a :href="link.url" target="_blank" rel="noopener noreferrer" class="hm-badge" :class="[tone, { warn: stale }]" :title="title" @click.stop>
    <span v-if="link.state" aria-hidden="true">{{ icon }}</span>
    {{ linkLabel(link) }}<span v-if="stale" aria-hidden="true"> ⚠</span>
  </a>
</template>
