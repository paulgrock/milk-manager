<script setup lang="ts">
// What a gallon of milk costs to produce, for the chosen year or the last 12 months.
import { computed, ref } from 'vue'
import { useMilkMonths } from '@/composables/useMilk'
import { useChartTheme } from '@/composables/useChartTheme'
import { formatDate, todayISO } from '@/lib/dates'
import { categoryLabel, formatMoney, type FinanceEntry } from '@/lib/finances'
import { last12Months, milkCost, yearPeriod } from '@/lib/milkCost'

const props = defineProps<{ year: number; entries: FinanceEntry[] }>()

const { data: months } = useMilkMonths()
const theme = useChartTheme()

const view = ref<'year' | 'last12'>('year')
const viewOptions = computed(() => [
  { label: String(props.year), value: 'year' },
  { label: 'Last 12 months', value: 'last12' },
])

const costs = computed(() => {
  const today = todayISO()
  const forPeriod = (period: { from: string; to: string }) => milkCost(props.entries, months.value ?? [], period, today)
  return { year: forPeriod(yearPeriod(props.year, today)), last12: forPeriod(last12Months(today)) }
})
const cost = computed(() => costs.value[view.value])
const maxCents = computed(() => Math.max(1, ...(cost.value?.lines.map((l) => l.cents) ?? [])))

const perGallon = (cents: number) => formatMoney(cents / cost.value!.gallons)
const gallons = computed(() =>
  (cost.value?.gallons ?? 0).toLocaleString(undefined, {
    maximumFractionDigits: (cost.value?.gallons ?? 0) >= 100 ? 0 : 1,
  }),
)
</script>

<template>
  <UCard v-if="costs.year || costs.last12" :ui="{ body: 'p-3 sm:p-4' }">
    <template #header>
      <div class="flex flex-wrap items-baseline gap-x-2">
        <h2 class="font-semibold flex-1">Milk cost per gallon</h2>
        <span v-if="cost?.startedLate" class="text-xs text-muted">Since {{ formatDate(cost.from) }}</span>
      </div>
    </template>

    <UTabs
      v-model="view"
      :items="viewOptions"
      :content="false"
      size="sm"
      color="neutral"
      aria-label="Milk cost period"
    />

    <p v-if="!cost" class="mt-3 text-sm text-muted">
      Not enough milk and expenses recorded {{ view === 'year' ? `in ${year}` : 'in the last 12 months' }} to work this
      out.
    </p>
    <template v-else>
      <div class="mt-3 grid grid-cols-2 gap-2">
        <div class="rounded-md bg-elevated p-3" data-testid="milk-feed-cost">
          <p class="text-xs text-muted">Feed</p>
          <p class="text-xl font-semibold tabular-nums">{{ perGallon(cost.feedCents) }}</p>
          <p class="text-xs text-muted">a gallon, with minerals</p>
        </div>
        <div class="rounded-md bg-elevated p-3" data-testid="milk-running-cost">
          <p class="text-xs text-muted">All running costs</p>
          <p class="text-xl font-semibold tabular-nums">{{ perGallon(cost.runningCents) }}</p>
          <p class="text-xs text-muted">a gallon</p>
        </div>
      </div>

      <p class="mt-3 flex justify-between gap-2 text-sm">
        <span class="text-muted">Milked</span>
        <span class="tabular-nums" data-testid="milk-gallons">{{ gallons }} gal</span>
      </p>

      <ul class="mt-3 space-y-3" aria-label="Running costs per gallon">
        <li v-for="l in cost.lines" :key="l.category" class="text-sm">
          <div class="flex justify-between gap-2">
            <span class="min-w-0">{{ categoryLabel('expense', l.category) }}</span>
            <span class="tabular-nums">{{ perGallon(l.cents) }}</span>
          </div>
          <p class="text-xs text-muted tabular-nums">{{ formatMoney(l.cents) }} in all</p>
          <div class="h-1.5 rounded-full bg-elevated overflow-hidden mt-1" aria-hidden="true">
            <div
              class="h-full rounded-full"
              :style="{ width: `${(l.cents / maxCents) * 100}%`, background: theme.series[1] }"
            />
          </div>
        </li>
      </ul>

      <div v-if="cost.leftOut.length" class="mt-4 text-sm" data-testid="milk-left-out">
        <p class="text-xs text-muted">Not included</p>
        <p v-for="l in cost.leftOut" :key="l.category" class="flex justify-between gap-2">
          <span class="min-w-0">{{ categoryLabel('expense', l.category) }}</span>
          <span class="tabular-nums">{{ formatMoney(l.cents) }}</span>
        </p>
      </div>

      <p class="mt-4 text-xs text-muted">
        Covers the whole herd, including bucks, kids and dry does. All recorded milk counts, even milk withheld after a
        treatment. Kid and goat sales aren't taken off.
      </p>
    </template>
  </UCard>
</template>
