<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useHerd } from '@/composables/useHerd'
import { useToast } from '@nuxt/ui/composables'
import { useCheeseData, useCheeseMutations } from '@/composables/useCheese'
import { formatDate, todayISO } from '@/lib/dates'
import { STATUS_LABELS, agingLabel, averageYield, makeStatus, milkLabel } from '@/lib/cheese'
import MakeModal from '@/components/cheese/MakeModal.vue'
import TypeSettings from '@/components/cheese/TypeSettings.vue'

const today = todayISO()
const route = useRoute()
const { isOwner } = useHerd()
const { query, data } = useCheeseData()

const type = computed(() => data.value.types.find((t) => t.id === route.params.type))
// Every make of this cheese, newest first. Notes wait for the make's own page.
const makes = computed(() => data.value.makes.filter((m) => m.cheese_type_id === type.value?.id))
const STATUS_COLORS = { fresh: 'primary', ready: 'primary', aging: 'neutral', finished: 'neutral' } as const

// What this cheese has really yielded, from makes that were weighed and had their milk noted.
const actualYield = computed(() => averageYield(makes.value))
const toast = useToast()
const { saveType } = useCheeseMutations()
function useActualYield() {
  saveType.mutate(
    { id: type.value!.id, values: { name: type.value!.name, yield_pct: actualYield.value!.pct } },
    { onError: (e) => toast.add({ color: 'error', title: 'Could not save', description: e.message }) },
  )
}

const modalOpen = ref(false)
</script>

<template>
  <div v-if="query.isPending.value" class="space-y-2"><USkeleton v-for="i in 3" :key="i" class="h-14 w-full" /></div>

  <UAlert
    v-else-if="!type"
    color="error"
    variant="subtle"
    title="Cheese not found"
    :actions="[{ label: 'Back to cheese', to: '/cheese' }]"
  />

  <div v-else class="space-y-4">
    <div class="flex flex-wrap items-center gap-2">
      <UButton to="/cheese" color="neutral" variant="ghost" icon="i-lucide-arrow-left" aria-label="Back to cheese" />
      <div class="flex-1">
        <h1 class="text-2xl font-semibold">{{ type.name }}</h1>
        <p class="text-sm text-muted">Ages {{ agingLabel(type.aging_days) }}{{ type.hidden ? ' · hidden' : '' }}</p>
      </div>
      <UButton icon="i-lucide-plus" @click="modalOpen = true">New make</UButton>
    </div>

    <UCard v-if="!makes.length" class="text-center">
      <p class="text-muted">No {{ type.name }} made yet.</p>
    </UCard>

    <ul v-else class="divide-y divide-default rounded-lg border border-default">
      <li v-for="make in makes" :key="make.id">
        <RouterLink
          :to="`/cheese/makes/${make.id}`"
          class="px-4 py-3 hover:bg-elevated/50 flex flex-wrap items-center gap-x-3 gap-y-1"
        >
          <span class="flex-1 min-w-40">
            {{ formatDate(make.made_on) }}
            <span class="text-muted"> · {{ milkLabel(make) || 'milk not recorded' }}</span>
          </span>
          <UBadge :color="STATUS_COLORS[makeStatus(make, today)]" variant="subtle">{{
            STATUS_LABELS[makeStatus(make, today)]
          }}</UBadge>
        </RouterLink>
      </li>
    </ul>

    <UCard v-if="isOwner">
      <template #header>
        <h2 class="font-semibold">Settings</h2>
        <p class="text-sm text-muted">
          How long it usually ages, its price per ounce, and its yield. A new make starts from these, and its weight is
          estimated from the yield.
        </p>
      </template>
      <TypeSettings :type="type" />
      <div
        v-if="actualYield"
        class="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md bg-elevated/50 px-3 py-2 text-sm"
      >
        <p class="flex-1 min-w-48">
          Your weighed makes got <strong>{{ actualYield.pct }}%</strong>
          <span class="text-muted">
            ({{ actualYield.count === 1 ? '1 make' : `${actualYield.count} makes` }} with milk and weight noted)</span
          >
        </p>
        <UButton
          v-if="actualYield.pct !== Number(type.yield_pct)"
          size="xs"
          variant="soft"
          :loading="saveType.isPending.value"
          @click="useActualYield"
        >
          Use {{ actualYield.pct }}%
        </UButton>
      </div>
    </UCard>

    <MakeModal v-model:open="modalOpen" :type-id="type.id" />
  </div>
</template>
