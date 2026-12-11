<script setup lang="ts">
import { watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useRegisterSW } from 'virtual:pwa-register/vue'
import { useAuth } from '@/composables/useAuth'

// The browser looks for a new version only when the app is opened fresh. A
// phone often resumes the installed app from memory instead, so new features
// could wait days. Also look each time it comes back to the foreground, and
// hourly while it stays open; autoUpdate then reloads onto the new version.
const UPDATE_CHECK_MS = 60 * 60 * 1000
useRegisterSW({
  immediate: true,
  onRegisteredSW(_swUrl, registration) {
    if (!registration) return
    const checkForUpdate = () => {
      if (document.visibilityState !== 'visible' || !navigator.onLine) return
      // Fails on bad signal; the next check tries again.
      registration.update().catch(() => {})
    }
    document.addEventListener('visibilitychange', checkForUpdate)
    setInterval(checkForUpdate, UPDATE_CHECK_MS)
  },
})

// The app opens from the saved session; if checking it later finds the
// person signed out (or their access removed), back to sign-in.
const { user } = useAuth()
const route = useRoute()
const router = useRouter()
watch(user, (u) => {
  if (!u && !route.meta.public)
    void router.replace({ path: '/login', query: route.fullPath === '/' ? {} : { redirect: route.fullPath } })
})
</script>

<template>
  <UApp>
    <RouterView />
  </UApp>
</template>
