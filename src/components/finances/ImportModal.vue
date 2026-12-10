<script setup lang="ts">
// The preview of a Money Manager import (docs/adr/0002). Nothing is saved
// until the owner taps Import, and then all of it is saved at once.
import { computed, reactive, watch } from 'vue'
import { useToast } from '@nuxt/ui/composables'
import { useImportFinances } from '@/composables/useFinanceImport'
import { formatDate, toISODate } from '@/lib/dates'
import { CATEGORIES, categoryLabel, formatMoney, type FinanceKind } from '@/lib/finances'
import {
  choiceKey,
  chosenCategory,
  importPayload,
  type CategoryChoices,
  type ImportLine,
  type ImportPlan,
} from '@/lib/financeImport'

const props = defineProps<{ plan: ImportPlan; choices: CategoryChoices }>()
const open = defineModel<boolean>('open', { required: true })
const toast = useToast()
const run = useImportFinances()

/** The Money Manager Category and kind pairs that new lines (or ones that changed kind) fall into. */
const groups = computed(() => {
  const seen = new Map<string, { sourceCategory: string; sourceName: string; kind: FinanceKind; count: number }>()
  const lines: ImportLine[] = [...props.plan.added, ...props.plan.changed.filter((l) => l.kind !== l.entry.kind)]
  for (const l of lines) {
    const key = choiceKey(l.sourceCategory, l.kind)
    const g = seen.get(key) ?? { sourceCategory: l.sourceCategory, sourceName: l.sourceName, kind: l.kind, count: 0 }
    g.count++
    seen.set(key, g)
  }
  return [...seen.entries()].map(([key, g]) => ({ key, ...g }))
})

const state = reactive({
  group: {} as Record<string, string>,
  row: {} as Record<string, string>,
  link: {} as Record<string, boolean>,
  remove: {} as Record<string, boolean>,
})

watch(
  () => props.plan,
  (plan) => {
    state.group = Object.fromEntries(
      groups.value.map((g) => [g.key, chosenCategory(props.choices, g.sourceCategory, g.kind)]),
    )
    state.row = {}
    state.link = Object.fromEntries(plan.added.filter((l) => l.match).map((l) => [l.key, true]))
    state.remove = Object.fromEntries(plan.removed.map((e) => [e.id, true]))
  },
  { immediate: true },
)

// A changed line of the same kind keeps its entry's category on the server;
// it still needs one to send, so it gets the remembered choice.
const categoryOf = (l: ImportLine) =>
  state.row[l.key] ??
  state.group[choiceKey(l.sourceCategory, l.kind)] ??
  chosenCategory(props.choices, l.sourceCategory, l.kind)
const options = (kind: FinanceKind) => Object.entries(CATEGORIES[kind]).map(([value, label]) => ({ value, label }))
const signed = (kind: FinanceKind, cents: number) => `${kind === 'income' ? '+' : '−'}${formatMoney(cents)}`

const s = computed(() => props.plan.snapshot)
const asOf = computed(() => formatDate(toISODate(new Date(s.value.changed_at))))
const nothingNew = computed(() => !props.plan.added.length && !props.plan.changed.length && !props.plan.removed.length)

async function submit() {
  const { rows, remove } = importPayload(
    props.plan,
    categoryOf,
    (l) => (l.match && state.link[l.key] ? l.match.id : undefined),
    (e) => !!state.remove[e.id],
  )
  try {
    await run.mutateAsync({
      snapshot: s.value,
      rows,
      remove,
      choices: groups.value.map((g) => ({
        source_category: g.sourceCategory,
        kind: g.kind,
        category: state.group[g.key]!,
      })),
    })
    const linked = rows.filter((r) => r.link).length
    const parts = [
      [rows.length - linked - props.plan.changed.length, 'added'],
      [props.plan.changed.length, 'updated'],
      [linked, 'matched'],
      [remove.length, 'removed'],
    ].filter(([n]) => n)
    toast.add({
      color: 'success',
      title: 'Imported from Money Manager',
      description: parts.length ? parts.map(([n, w]) => `${n} ${w}`).join(', ') : 'Nothing new.',
    })
    open.value = false
  } catch (e) {
    toast.add({ color: 'error', title: 'Could not import', description: (e as Error).message })
  }
}
</script>

<template>
  <UModal v-model:open="open" title="Import from Money Manager" :ui="{ content: 'sm:max-w-xl' }">
    <template #body>
      <div class="space-y-4 text-sm">
        <p class="text-muted">
          {{ s.categories.map((c) => c.name).join(', ') }} since {{ formatDate(s.since) }}. Data as of {{ asOf }}.
        </p>

        <UAlert
          v-if="plan.otherFeed"
          color="warning"
          variant="subtle"
          icon="i-lucide-triangle-alert"
          title="This is a different export from last time"
          description="If it covers the same Transactions as an earlier import, they'll be added twice. Export the same Feed from Money Manager instead."
        />
        <p v-if="nothingNew" class="text-muted">
          {{ plan.sameVersion ? 'Already imported.' : '' }} Nothing has changed since the last import.
        </p>

        <section v-if="groups.length" class="space-y-2">
          <h3 class="font-semibold">Where they go</h3>
          <div v-for="g in groups" :key="g.key" class="grid gap-1 sm:grid-cols-2 sm:items-center">
            <span>
              {{ g.sourceName }} {{ g.kind === 'income' ? 'income' : 'expenses' }}
              <span class="text-muted">({{ g.count }})</span>
            </span>
            <USelect
              v-model="state.group[g.key]"
              :items="options(g.kind)"
              class="w-full"
              :aria-label="`Category for ${g.sourceName} ${g.kind === 'income' ? 'income' : 'expenses'}`"
            />
          </div>
        </section>

        <section v-if="plan.added.length" class="space-y-1">
          <h3 class="font-semibold">New ({{ plan.added.length }})</h3>
          <ul class="divide-y divide-default">
            <li v-for="l in plan.added" :key="l.key" class="py-2 space-y-1" :aria-label="`New: ${l.party ?? ''}`">
              <div class="flex justify-between gap-2">
                <span class="min-w-0 break-words">{{ l.party ?? 'No payee' }}</span>
                <span class="tabular-nums shrink-0" :class="l.kind === 'income' ? 'text-success' : ''">{{
                  signed(l.kind, l.amount_cents)
                }}</span>
              </div>
              <p class="text-xs text-muted">{{ formatDate(l.occurred_on) }} · {{ l.sourceName }}</p>
              <UCheckbox
                v-if="l.match"
                v-model="state.link[l.key]"
                :label="`Same as ${l.match.description || categoryLabel(l.match.kind, l.match.category)} · ${formatDate(l.match.occurred_on)}${l.match.party ? ` · ${l.match.party}` : ''}`"
              />
              <select
                v-if="!(l.match && state.link[l.key])"
                :value="categoryOf(l)"
                class="w-full rounded-md border border-default bg-default px-2 py-1.5 text-sm"
                :aria-label="`Category for ${l.party ?? 'this line'} on ${formatDate(l.occurred_on)}`"
                @change="state.row[l.key] = ($event.target as HTMLSelectElement).value"
              >
                <option v-for="o in options(l.kind)" :key="o.value" :value="o.value">{{ o.label }}</option>
              </select>
            </li>
          </ul>
        </section>

        <section v-if="plan.changed.length" class="space-y-1">
          <h3 class="font-semibold">Changed in Money Manager ({{ plan.changed.length }})</h3>
          <ul class="divide-y divide-default">
            <li v-for="l in plan.changed" :key="l.key" class="py-2">
              <div class="flex justify-between gap-2">
                <span class="min-w-0 break-words">{{ l.party ?? 'No payee' }}</span>
                <span class="tabular-nums shrink-0">
                  <span class="text-muted line-through">{{ signed(l.entry.kind, l.entry.amount_cents) }}</span>
                  {{ signed(l.kind, l.amount_cents) }}
                </span>
              </div>
              <p class="text-xs text-muted">
                {{ formatDate(l.occurred_on) }} · {{ categoryLabel(l.entry.kind, l.entry.category) }}
              </p>
            </li>
          </ul>
        </section>

        <section v-if="plan.removed.length" class="space-y-1">
          <h3 class="font-semibold">Removed in Money Manager ({{ plan.removed.length }})</h3>
          <ul class="space-y-2">
            <li v-for="e in plan.removed" :key="e.id">
              <UCheckbox v-model="state.remove[e.id]">
                <template #label>
                  Delete {{ e.party ?? categoryLabel(e.kind, e.category) }} · {{ formatDate(e.occurred_on) }} ·
                  <span class="whitespace-nowrap tabular-nums">{{ signed(e.kind, e.amount_cents) }}</span>
                </template>
              </UCheckbox>
            </li>
          </ul>
        </section>

        <p v-if="plan.unchanged" class="text-muted">{{ plan.unchanged }} already imported and unchanged.</p>

        <details v-if="plan.skipped.length">
          <summary class="cursor-pointer text-muted">Skipped ({{ plan.skipped.length }})</summary>
          <ul class="mt-2 space-y-1">
            <li v-for="(k, i) in plan.skipped" :key="i">
              {{ formatDate(k.date) }} · {{ k.payee || 'No payee' }}: <span class="text-muted">{{ k.reason }}</span>
            </li>
          </ul>
        </details>
      </div>
    </template>
    <template #footer>
      <div class="flex gap-2 w-full">
        <UButton class="ms-auto" color="neutral" variant="ghost" @click="open = false">Cancel</UButton>
        <UButton :disabled="nothingNew && plan.sameVersion" :loading="run.isPending.value" @click="submit"
          >Import</UButton
        >
      </div>
    </template>
  </UModal>
</template>
