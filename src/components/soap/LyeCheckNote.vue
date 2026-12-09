<script setup lang="ts">
import { computed } from 'vue'
import { lyeCheckLabel, type LyeCheck } from '@/lib/soap'

// The lye check's result: a warning, never a block (docs/adr/0002-soap-lye-is-checked-not-calculated.md).
const props = defineProps<{ check: LyeCheck }>()
const look = computed(
  () =>
    ({
      ok: { icon: 'i-lucide-circle-check', class: 'text-success' },
      off: { icon: 'i-lucide-triangle-alert', class: 'text-warning' },
      incomplete: { icon: 'i-lucide-circle-help', class: 'text-muted' },
    })[props.check.status],
)
</script>

<template>
  <p class="flex items-start gap-1.5 text-sm" :class="look.class" data-testid="lye-check">
    <UIcon :name="look.icon" class="size-4 shrink-0 mt-0.5" />
    <span>
      {{ lyeCheckLabel(check) }}
      <span v-if="check.status === 'off'" class="block text-xs text-muted">
        Check it against your lye calculator. It still saves as written.
      </span>
    </span>
  </p>
</template>
