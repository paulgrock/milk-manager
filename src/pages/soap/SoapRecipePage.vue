<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useHerd } from '@/composables/useHerd'
import { useSoapData } from '@/composables/useSoap'
import { formatDate, todayISO } from '@/lib/dates'
import {
  STATUS_LABELS,
  barsLabel,
  batchGrams,
  cureLabel,
  gramsLabel,
  lyeCheck,
  makeBars,
  oilPercent,
  pricePerBarLabel,
  readIngredients,
  soapStatus,
} from '@/lib/soap'
import LyeCheckNote from '@/components/soap/LyeCheckNote.vue'
import SoapMakeModal from '@/components/soap/SoapMakeModal.vue'

const today = todayISO()
const route = useRoute()
const { isOwner } = useHerd()
const { query, data, lyePurity } = useSoapData()

const recipe = computed(() => data.value.recipes.find((r) => r.id === route.params.recipe))
const ingredients = computed(() => (recipe.value ? readIngredients(recipe.value.ingredients) : []))
const batch = computed(() => batchGrams(ingredients.value))
const check = computed(() =>
  recipe.value
    ? lyeCheck(
        ingredients.value,
        Number(recipe.value.lye_grams),
        data.value.oils,
        Number(recipe.value.superfat_pct),
        lyePurity.value,
      )
    : null,
)
const makes = computed(() => data.value.makes.filter((m) => m.soap_recipe_id === recipe.value?.id))
const STATUS_COLORS = { ready: 'primary', curing: 'neutral', finished: 'neutral' } as const

const modalOpen = ref(false)
</script>

<template>
  <div v-if="query.isPending.value" class="space-y-2"><USkeleton v-for="i in 3" :key="i" class="h-14 w-full" /></div>

  <UAlert
    v-else-if="!recipe"
    color="error"
    variant="subtle"
    title="Recipe not found"
    :actions="[{ label: 'Back to soap', to: '/soap' }]"
  />

  <div v-else class="space-y-4">
    <div class="flex flex-wrap items-center gap-2">
      <UButton to="/soap" color="neutral" variant="ghost" icon="i-lucide-arrow-left" aria-label="Back to soap" />
      <div class="flex-1 min-w-0">
        <h1 class="text-2xl font-semibold">{{ recipe.name }}</h1>
        <p class="text-sm text-muted">Cures {{ cureLabel(recipe.cure_days) }}{{ recipe.hidden ? ' · hidden' : '' }}</p>
      </div>
      <UButton icon="i-lucide-plus" @click="modalOpen = true">New make</UButton>
    </div>

    <UCard>
      <template #header>
        <div class="flex items-center gap-2">
          <h2 class="font-semibold flex-1">Recipe</h2>
          <UButton
            v-if="isOwner"
            :to="`/soap/recipes/${recipe.id}/edit`"
            size="sm"
            color="neutral"
            variant="outline"
            icon="i-lucide-pencil"
          >
            Edit
          </UButton>
        </div>
      </template>
      <div class="space-y-4">
        <div>
          <ul class="divide-y divide-default text-sm" data-testid="recipe-ingredients">
            <li v-for="(item, i) in ingredients" :key="i" class="flex flex-wrap items-baseline gap-x-3 py-1.5">
              <span class="flex-1 min-w-32">
                <UIcon
                  v-if="item.oil_id"
                  name="i-lucide-droplet"
                  class="inline-block size-3.5 text-muted me-1 align-[-2px]"
                />{{ item.name }}
              </span>
              <span v-if="item.oil_id" class="text-xs text-muted">{{ oilPercent(item, batch) }}%</span>
              <span class="tabular-nums w-20 text-end">{{ gramsLabel(item.grams) }}</span>
            </li>
            <li class="flex flex-wrap items-baseline gap-x-3 py-1.5 font-medium">
              <span class="flex-1 min-w-32">Lye (NaOH)</span>
              <span class="text-xs text-muted font-normal">{{ Number(recipe.superfat_pct) }}% superfat</span>
              <span class="tabular-nums w-20 text-end">{{ gramsLabel(Number(recipe.lye_grams)) }}</span>
            </li>
          </ul>
          <p class="text-sm text-muted mt-1">Batch size {{ gramsLabel(batch) }} of oils</p>
        </div>
        <LyeCheckNote v-if="check" :check="check" />
        <dl class="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
          <dt class="text-muted">Bars per batch</dt>
          <dd>{{ recipe.bars_per_batch ?? '—' }}</dd>
          <dt class="text-muted">Price</dt>
          <dd>{{ pricePerBarLabel(recipe.price_per_bar_cents) || '—' }}</dd>
        </dl>
        <div v-if="recipe.steps">
          <h3 class="text-sm font-medium mb-1">Steps</h3>
          <p class="whitespace-pre-line text-sm">{{ recipe.steps }}</p>
        </div>
      </div>
    </UCard>

    <h2 class="font-semibold">Makes</h2>
    <UCard v-if="!makes.length" class="text-center">
      <p class="text-muted">No {{ recipe.name }} made yet.</p>
    </UCard>
    <ul v-else class="divide-y divide-default rounded-lg border border-default">
      <li v-for="make in makes" :key="make.id">
        <RouterLink
          :to="`/soap/makes/${make.id}`"
          class="px-4 py-3 hover:bg-elevated/50 flex flex-wrap items-center gap-x-3 gap-y-1"
        >
          <span class="flex-1 min-w-40">
            {{ formatDate(make.made_on) }}
            <span class="text-muted">
              · {{ gramsLabel(batchGrams(readIngredients(make.ingredients)))
              }}<template v-if="makeBars(make)"> · {{ barsLabel(makeBars(make)!) }}</template></span
            >
          </span>
          <UBadge :color="STATUS_COLORS[soapStatus(make, today)]" variant="subtle">{{
            STATUS_LABELS[soapStatus(make, today)]
          }}</UBadge>
        </RouterLink>
      </li>
    </ul>

    <SoapMakeModal v-model:open="modalOpen" :recipe-id="recipe.id" />
  </div>
</template>
