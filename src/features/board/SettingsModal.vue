<script setup lang="ts">
import { ref } from 'vue'
import { useDevBoard } from '../../composables/useDevBoard'
import Modal from './Modal.vue'

const emit = defineEmits<{ close: [] }>()
const b = useDevBoard()
const s = b.settingsValue.value
const token = ref(s.githubToken ?? '')
const authorName = ref(s.authorName ?? '')
const push = ref(s.pushNotifications !== false)

async function save() {
  if (await b.saveSettings({ githubToken: token.value.trim() || undefined, authorName: authorName.value.trim() || undefined, pushNotifications: push.value })) emit('close')
}
</script>

<template>
  <Modal title="Ustawienia dodatku" @close="emit('close')">
    <div class="hm-field">
      <label class="hm-label" for="s-token">Token GitHuba (opcjonalny)</label>
      <input id="s-token" v-model="token" class="hm-input" type="password" autocomplete="off" />
      <p class="hm-muted hm-small">Daj mu tylko odczyt. Z tokenem działa stan linków z prywatnych repozytoriów; bez niego tylko publiczne. Token nie trafia do eksportu ani do asystenta.</p>
    </div>
    <div class="hm-field">
      <label class="hm-label" for="s-name">Twoje imię (podpis asystenta)</label>
      <input id="s-name" v-model="authorName" class="hm-input" maxlength="40" placeholder="Adrian" />
      <p class="hm-muted hm-small">Komentarze JARVIS-a podpisane są „JARVIS · w imieniu &lt;imię&gt;”. Bez imienia: {{ b.isHousehold.value ? 'używam Twojego imienia z domu' : '„JARVIS · w Twoim imieniu”' }}.</p>
    </div>
    <template v-if="b.isHousehold.value">
      <p class="hm-muted hm-small">
        Token i imię są prywatne: zapisane tylko dla Ciebie, nie dla reszty domu. Powiadomienia o zmianach na wspólnych tablicach dostają pozostali członkowie tablicy; wyciszysz je w ustawieniach powiadomień HomeApps (dodatek „Tablica dev” lub cały dom).
        Powiadomienia wysyła otwarta karta osoby, która zmieniła tablicę, a cała instalacja ma wspólny limit 30 powiadomień push na godzinę.
      </p>
    </template>
    <template v-else>
      <label class="hm-switch hm-row"><input v-model="push" type="checkbox" /><span /> Powiadomienia o zmianach JARVIS-a</label>
      <p class="hm-muted hm-small">Powiadomienia push są generowane, gdy strona tablicy jest otwarta w przeglądarce.</p>
    </template>
    <div class="hm-row">
      <button type="button" class="hm-button" @click="save">Zapisz</button>
      <button type="button" class="hm-button secondary" @click="emit('close')">Anuluj</button>
    </div>
  </Modal>
</template>
