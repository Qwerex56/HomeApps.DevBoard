<script setup lang="ts">
import { useHomeMix } from '@home-apps/vue'
import DevBoardPage from './features/board/DevBoardPage.vue'
import DevBoardWidget from './features/widget/DevBoardWidget.vue'

// One build for both: the context says whether this frame is a widget or the page.
const { context, ready } = useHomeMix()
</script>

<template>
  <template v-if="ready">
    <DevBoardWidget v-if="context?.widget" />
    <DevBoardPage v-else />
  </template>
</template>
