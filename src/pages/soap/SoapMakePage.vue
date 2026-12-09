<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useToast } from '@nuxt/ui/composables'
import { useSoapData, useSoapMutations } from '@/composables/useSoap'
import { formatDate, todayISO } from '@/lib/dates'
import { readyLabel } from '@/lib/cheese'
import {
  STATUS_ICONS,
  barsLabel,
  batchGrams,
  gramsLabel,
  lyeCheck,
  makeBars,
  pricePerBarLabel,
  readIngredients,
  soapStatus,
  type SoapMake,
} from '@/lib/soap'
import { formatMoney } from '@/lib/finances'
import LyeCheckNote from '@/components/soap/LyeCheckNote.vue'
import SoapMakeModal from '@/components/soap/SoapMakeModal.vue'

const today = todayISO()
const route = useRoute()
const router = useRouter()
const toast = useToast()
const { query, data, lyePurity } = useSoapData()
const { saveMake } = useSoapMutations()

const make = computed(() => data.value.makes.find((m) => m.id === route.params.make))
const recipe = computed(() => data.value.recipes.find((r) => r.id === make.value?.soap_recipe_id))
const ingredients = computed(() => (make.value ? readIngredients(make.value.ingredients) : []))
const status = computed(() => (make.value ? soapStatus(make.value, today) : 'curing'))
const bars = computed(() => (make.value ? makeBars(make.value) : null))
const value = computed(() =>
  bars.value && make.value?.price_per_bar_cents ? bars.value.bars * make.value.price_per_bar_cents : null,
)
const check = computed(() =>
  make.value
    ? lyeCheck(
        ingredients.value,
        Number(make.value.lye_grams),
        data.value.oils,
        Number(make.value.superfat_pct),
        lyePurity.value,
      )
    : null,
)
const backTo = computed(() => (recipe.value ? `/soap/recipes/${recipe.value.id}` : '/soap'))

// The form keeps the make it opened with, so it can still close and report a delete once the make is gone.
const editing = ref<{ open: boolean; make?: SoapMake; backTo: string }>({ open: false, backTo: '/soap' })
function openEdit() {
  editing.value = { open: true, make: make.value, backTo: backTo.value }
}
function onDeleted() {
  void router.replace(editing.value.backTo)
}

function markFinished() {
  const m = make.value!
  saveMake.mutate(
    {
      id: m.id,
      values: {
        soap_recipe_id: m.soap_recipe_id,
        made_on: m.made_on,
        ready_on: m.ready_on,
        lye_grams: m.lye_grams,
        superfat_pct: m.superfat_pct,
        finished_on: today,
      },
    },
    { onError: (e) => toast.add({ color: 'error', title: 'Could not save', description: e.message }) },
  )
}
</script>

<template>
  <div>
    <div v-if="query.isPending.value" class="space-y-3">
      <USkeleton class="h-12 w-full" />
      <USkeleton class="h-48 w-full" />
    </div>

    <UAlert
      v-else-if="!make"
      color="error"
      variant="subtle"
      title="Make not found"
      :actions="[{ label: 'Back to soap', to: '/soap' }]"
    />

    <div v-else class="space-y-4">
      <div class="flex flex-wrap items-center gap-2">
        <UButton
          :to="backTo"
          color="neutral"
          variant="ghost"
          icon="i-lucide-arrow-left"
          :aria-label="`Back to ${recipe?.name ?? 'soap'}`"
        />
        <div class="flex-1 min-w-0">
          <h1 class="text-2xl font-semibold">{{ recipe?.name ?? 'Soap' }}</h1>
          <p class="text-sm text-muted">Made {{ formatDate(make.made_on) }}</p>
        </div>
        <UButton color="neutral" variant="outline" icon="i-lucide-pencil" @click="openEdit">Edit</UButton>
      </div>

      <UCard>
        <div class="flex flex-wrap items-center gap-2 mb-4">
          <UBadge :color="status === 'curing' ? 'neutral' : 'primary'" variant="subtle" :icon="STATUS_ICONS[status]">
            {{ readyLabel(make, today) }}
          </UBadge>
          <UButton
            v-if="status !== 'finished'"
            size="xs"
            variant="soft"
            class="ms-auto"
            :loading="saveMake.isPending.value"
            @click="markFinished"
          >
            Mark finished
          </UButton>
        </div>
        <dl class="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
          <dt class="text-muted">Made</dt>
          <dd>{{ formatDate(make.made_on) }}</dd>
          <dt class="text-muted">Ready</dt>
          <dd>{{ formatDate(make.ready_on) }}</dd>
          <dt class="text-muted">Batch size</dt>
          <dd>{{ gramsLabel(batchGrams(ingredients)) }}</dd>
          <dt class="text-muted">Milk used</dt>
          <dd>
            <template v-if="make.milk_grams != null">{{ gramsLabel(Number(make.milk_grams)) }}</template>
            <span v-else class="text-muted">None</span>
          </dd>
          <dt class="text-muted">Bars</dt>
          <dd>
            <template v-if="bars">{{ barsLabel(bars) }}</template>
            <span v-else class="text-muted">Not counted</span>
          </dd>
          <dt class="text-muted">Price</dt>
          <dd>
            {{ pricePerBarLabel(make.price_per_bar_cents) }}
            <span v-if="!make.price_per_bar_cents" class="text-muted">Not set</span>
          </dd>
          <template v-if="value">
            <dt class="text-muted">Value</dt>
            <dd>{{ bars!.estimated ? 'About ' : '' }}{{ formatMoney(value) }}</dd>
          </template>
          <template v-if="make.finished_on">
            <dt class="text-muted">Finished</dt>
            <dd>{{ formatDate(make.finished_on) }}</dd>
          </template>
        </dl>
      </UCard>

      <UCard>
        <template #header>
          <h2 class="font-semibold">Ingredients as made</h2>
        </template>
        <ul class="divide-y divide-default text-sm">
          <li v-for="(item, i) in ingredients" :key="i" class="flex gap-3 py-1.5">
            <span class="flex-1 min-w-0">
              <UIcon
                v-if="item.oil_id"
                name="i-lucide-droplet"
                class="inline-block size-3.5 text-muted me-1 align-[-2px]"
              />{{ item.name }}
            </span>
            <span class="tabular-nums">{{ gramsLabel(item.grams) }}</span>
          </li>
          <li class="flex flex-wrap gap-x-3 py-1.5 font-medium">
            <span class="flex-1 min-w-0">Lye (NaOH)</span>
            <span class="text-xs text-muted font-normal self-center">{{ Number(make.superfat_pct) }}% superfat</span>
            <span class="tabular-nums">{{ gramsLabel(Number(make.lye_grams)) }}</span>
          </li>
        </ul>
        <LyeCheckNote v-if="check" :check="check" class="mt-3" />
      </UCard>

      <UCard>
        <template #header><h2 class="font-semibold">Notes</h2></template>
        <p v-if="make.notes" class="whitespace-pre-line">{{ make.notes }}</p>
        <p v-else class="text-muted text-sm">No notes. Use Edit to add some.</p>
      </UCard>
    </div>

    <SoapMakeModal v-model:open="editing.open" :make="editing.make" @deleted="onDeleted" />
  </div>
</template>
