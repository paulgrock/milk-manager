<script setup lang="ts">
// What the year's cheese is worth and what's on hand now, by cheese or by month.
// An estimate of stock, not money in: it stays out of the income and profit totals.
import { computed, ref } from 'vue'
import { useCheeseData } from '@/composables/useCheese'
import { useChartTheme } from '@/composables/useChartTheme'
import { cheeseValueSummary, pricePerOzLabel, type ValueTotal } from '@/lib/cheese'
import { formatMoney } from '@/lib/finances'

const props = defineProps<{ year: number; salesCents: number }>()

const { data } = useCheeseData()
const theme = useChartTheme()

const summary = computed(() => cheeseValueSummary(data.value.types, data.value.makes, props.year))

const view = ref<'type' | 'month'>('type')
const viewOptions = [
  { label: 'By type', value: 'type' },
  { label: 'By month', value: 'month' },
]

const rows = computed(() =>
  view.value === 'type'
    ? summary.value.byType.map((t) => ({
        key: t.type.id,
        label: t.type.name,
        price: pricePerOzLabel(t.type.price_per_oz_cents),
        total: t as ValueTotal,
      }))
    : summary.value.byMonth.map((m) => ({
        key: String(m.month),
        label: new Date(props.year, m.month - 1, 1).toLocaleDateString(undefined, { month: 'long' }),
        price: '',
        total: m as ValueTotal,
      })),
)
const maxCents = computed(() => Math.max(1, ...rows.value.map((r) => r.total.cents)))

/** "~$12.40" when any of it is estimated from milk. */
const money = (t: ValueTotal) => `${t.valueEstimated ? '~' : ''}${formatMoney(t.cents)}`
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
const ozAndMakes = (t: ValueTotal) =>
  t.oz ? `${Math.round(t.oz)} oz · ${plural(t.makes, 'make')}` : plural(t.makes, 'make')

const notes = computed(() => {
  const made = summary.value.made
  const parts: string[] = []
  if (made.estimated) parts.push(`~ ${made.estimated} of ${plural(made.makes, 'make')} estimated from their milk.`)
  if (made.unpriced) parts.push(`${plural(made.unpriced, 'make')} ${made.unpriced === 1 ? 'has' : 'have'} no price.`)
  if (made.unweighed)
    parts.push(`${plural(made.unweighed, 'make')} ${made.unweighed === 1 ? 'has' : 'have'} no weight or milk noted.`)
  return parts.join(' ')
})
</script>

<template>
  <UCard v-if="data.makes.length" :ui="{ body: 'p-3 sm:p-4' }">
    <template #header>
      <div class="flex flex-wrap items-baseline gap-x-2">
        <h2 class="font-semibold flex-1">Cheese</h2>
        <span class="text-xs text-muted">Not counted in profit</span>
      </div>
    </template>

    <div class="grid grid-cols-2 gap-2">
      <div class="rounded-md bg-elevated p-3" data-testid="cheese-made">
        <p class="text-xs text-muted">Made in {{ year }}</p>
        <p class="text-xl font-semibold tabular-nums">{{ money(summary.made) }}</p>
        <p class="text-xs text-muted tabular-nums">{{ ozAndMakes(summary.made) }}</p>
      </div>
      <div class="rounded-md bg-elevated p-3" data-testid="cheese-on-hand">
        <p class="text-xs text-muted">On hand now</p>
        <p class="text-xl font-semibold tabular-nums">{{ money(summary.onHand) }}</p>
        <p class="text-xs text-muted tabular-nums">{{ ozAndMakes(summary.onHand) }}</p>
      </div>
    </div>

    <p class="mt-3 flex justify-between gap-2 text-sm">
      <span class="text-muted">Cheese sales recorded {{ year }}</span>
      <span class="tabular-nums">{{ formatMoney(salesCents) }}</span>
    </p>

    <p v-if="!summary.made.makes" class="mt-3 text-sm text-muted">No cheese made in {{ year }}.</p>
    <template v-else>
      <UTabs
        v-model="view"
        :items="viewOptions"
        :content="false"
        size="sm"
        color="neutral"
        aria-label="Cheese value"
        class="mt-4"
      />
      <ul class="mt-3 space-y-3">
        <li v-for="r in rows" :key="r.key" class="text-sm">
          <div class="flex justify-between gap-2">
            <span class="min-w-0">{{ r.label }}</span>
            <span v-if="r.total.cents" class="tabular-nums">{{ money(r.total) }}</span>
            <span v-else class="text-muted">{{ r.total.oz ? 'No price' : 'No weight' }}</span>
          </div>
          <div class="flex justify-between gap-2 text-xs text-muted tabular-nums">
            <span>{{ ozAndMakes(r.total) }}</span>
            <span v-if="r.price">{{ r.price }}</span>
          </div>
          <div v-if="r.total.cents" class="h-1.5 rounded-full bg-elevated overflow-hidden mt-1" aria-hidden="true">
            <div
              class="h-full rounded-full"
              :style="{ width: `${(r.total.cents / maxCents) * 100}%`, background: theme.series[2] }"
            />
          </div>
        </li>
      </ul>
      <p v-if="notes" class="mt-4 text-xs text-muted">
        {{ notes }}
        <ULink v-if="summary.made.unpriced || summary.made.unweighed" to="/cheese" class="text-primary"
          >Set prices and yields</ULink
        >
      </p>
    </template>
  </UCard>
</template>
