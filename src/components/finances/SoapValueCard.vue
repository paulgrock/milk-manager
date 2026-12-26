<script setup lang="ts">
// What the year's soap is worth and what's on hand now, by recipe or by month: bars × price per bar.
// An estimate of stock, not money in: it stays out of the income and profit totals.
import { computed, ref } from 'vue'
import { useSoapData } from '@/composables/useSoap'
import { useChartTheme } from '@/composables/useChartTheme'
import { pricePerBarLabel, soapValueSummary, type SoapValueTotal } from '@/lib/soap'
import { formatMoney } from '@/lib/finances'

const props = defineProps<{ year: number; salesCents: number }>()

const { data } = useSoapData()
const theme = useChartTheme()

const summary = computed(() => soapValueSummary(data.value.recipes, data.value.makes, props.year))

const view = ref<'recipe' | 'month'>('recipe')
const viewOptions = [
  { label: 'By recipe', value: 'recipe' },
  { label: 'By month', value: 'month' },
]

const rows = computed(() =>
  view.value === 'recipe'
    ? summary.value.byRecipe.map((r) => ({
        key: r.recipe.id,
        label: r.recipe.name,
        price: pricePerBarLabel(r.recipe.price_per_bar_cents),
        total: r as SoapValueTotal,
      }))
    : summary.value.byMonth.map((m) => ({
        key: String(m.month),
        label: new Date(props.year, m.month - 1, 1).toLocaleDateString(undefined, { month: 'long' }),
        price: '',
        total: m as SoapValueTotal,
      })),
)
const maxCents = computed(() => Math.max(1, ...rows.value.map((r) => r.total.cents)))

/** "~$144.00" when any of it comes from bars not counted yet. */
const money = (t: SoapValueTotal) => `${t.valueEstimated ? '~' : ''}${formatMoney(t.cents)}`
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
const barsAndMakes = (t: SoapValueTotal) =>
  t.bars ? `${plural(t.bars, 'bar')} · ${plural(t.makes, 'make')}` : plural(t.makes, 'make')

const notes = computed(() => {
  const made = summary.value.made
  const parts: string[] = []
  if (made.estimated)
    parts.push(`~ ${made.estimated} of ${plural(made.makes, 'make')} not counted yet, so their bars are estimated.`)
  if (made.unpriced) parts.push(`${plural(made.unpriced, 'make')} ${made.unpriced === 1 ? 'has' : 'have'} no price.`)
  if (made.uncounted)
    parts.push(`${plural(made.uncounted, 'make')} ${made.uncounted === 1 ? 'has' : 'have'} no bars noted.`)
  return parts.join(' ')
})
</script>

<template>
  <UCard v-if="data.makes.length" :ui="{ body: 'p-3 sm:p-4' }">
    <template #header>
      <div class="flex flex-wrap items-baseline gap-x-2">
        <h2 class="font-semibold flex-1">Soap</h2>
        <span class="text-xs text-muted">Not counted in profit</span>
      </div>
    </template>

    <div class="grid grid-cols-2 gap-2">
      <div class="rounded-md bg-elevated p-3" data-testid="soap-made">
        <p class="text-xs text-muted">Made in {{ year }}</p>
        <p class="text-xl font-semibold tabular-nums">{{ money(summary.made) }}</p>
        <p class="text-xs text-muted tabular-nums">{{ barsAndMakes(summary.made) }}</p>
      </div>
      <div class="rounded-md bg-elevated p-3" data-testid="soap-on-hand">
        <p class="text-xs text-muted">On hand now</p>
        <p class="text-xl font-semibold tabular-nums">{{ money(summary.onHand) }}</p>
        <p class="text-xs text-muted tabular-nums">{{ barsAndMakes(summary.onHand) }}</p>
      </div>
    </div>

    <p class="mt-3 flex justify-between gap-2 text-sm">
      <span class="text-muted">Soap sales recorded {{ year }}</span>
      <span class="tabular-nums">{{ formatMoney(salesCents) }}</span>
    </p>

    <p v-if="!summary.made.makes" class="mt-3 text-sm text-muted">No soap made in {{ year }}.</p>
    <template v-else>
      <UTabs
        v-model="view"
        :items="viewOptions"
        :content="false"
        size="sm"
        color="neutral"
        aria-label="Soap value"
        class="mt-4"
      />
      <ul class="mt-3 space-y-3">
        <li v-for="r in rows" :key="r.key" class="text-sm">
          <div class="flex justify-between gap-2">
            <span class="min-w-0">{{ r.label }}</span>
            <span v-if="r.total.cents" class="tabular-nums">{{ money(r.total) }}</span>
            <span v-else class="text-muted">{{ r.total.bars ? 'No price' : 'No bars' }}</span>
          </div>
          <div class="flex justify-between gap-2 text-xs text-muted tabular-nums">
            <span>{{ barsAndMakes(r.total) }}</span>
            <span v-if="r.price">{{ r.price }}</span>
          </div>
          <div v-if="r.total.cents" class="h-1.5 rounded-full bg-elevated overflow-hidden mt-1" aria-hidden="true">
            <div
              class="h-full rounded-full"
              :style="{ width: `${(r.total.cents / maxCents) * 100}%`, background: theme.series[1] }"
            />
          </div>
        </li>
      </ul>
      <p v-if="notes" class="mt-4 text-xs text-muted">
        {{ notes }}
        <ULink v-if="summary.made.unpriced || summary.made.uncounted" to="/soap" class="text-primary"
          >Set prices and bars</ULink
        >
      </p>
    </template>
  </UCard>
</template>
