<script setup lang="ts">
import { computed } from 'vue'
import { newShareRow, oilLimitWarning, oilNamed, parseOz, type ShareRow, type SoapOil } from '@/lib/soap'

// The recipe calculator's ingredient list. The oils' total weight goes at the top; each
// ingredient takes a share (any numbers), shown as a percent of the oils and in ounces.
// Other ingredients, such as fragrance, are measured against the oils on the same scale.
const rows = defineModel<ShareRow[]>({ required: true })
const oilsOz = defineModel<string>('oilsOz', { required: true })
const props = defineProps<{ oils: SoapOil[] }>()

const oilNames = computed(() => props.oils.filter((o) => !o.hidden).map((o) => o.name))
const items = (row: ShareRow) => {
  const name = row.name.trim()
  return name && !oilNamed(name, props.oils) ? [...oilNames.value, name] : oilNames.value
}

const shareOf = (row: ShareRow) => {
  const t = row.share.trim().replace(',', '.')
  const n = Number(t)
  return t && /^\d*\.?\d+$/.test(t) && n > 0 ? n : null
}
const total = computed(() => {
  const oz = parseOz(oilsOz.value)
  return oz.ok ? oz.value : null
})
const oilShares = computed(() =>
  rows.value.reduce((sum, r) => sum + (oilNamed(r.name, props.oils) ? (shareOf(r) ?? 0) : 0), 0),
)

function info(row: ShareRow) {
  const oil = oilNamed(row.name, props.oils)
  const share = shareOf(row)
  if (!row.name.trim() || share == null || !oilShares.value) return { oil, text: oil ? 'Oil' : '', warning: null }
  const pct = Math.round((share / oilShares.value) * 100)
  const oz = total.value != null ? Math.round((share / oilShares.value) * total.value * 100) / 100 : null
  const parts = [oil ? `Oil · ${pct}%` : `${pct}% of the oils`, oz != null ? `${oz} oz` : '']
  // Shares stand in for ounces, so the limit holds whatever the batch weighs.
  const warning = oil
    ? oilLimitWarning({ oil_id: oil.id, name: oil.name, oz: share }, oilShares.value, props.oils)
    : null
  return { oil, text: parts.filter(Boolean).join(' · '), warning }
}

function add() {
  rows.value = [...rows.value, newShareRow()]
}
function remove(key: number) {
  rows.value = rows.value.filter((r) => r.key !== key)
}
</script>

<template>
  <fieldset class="space-y-3">
    <legend class="text-sm font-medium">Ingredients</legend>
    <UFormField label="Oils weigh" help="All the oils together. Everything below is worked out from this.">
      <UInput v-model="oilsOz" inputmode="decimal" class="w-32" aria-label="Weight of oils in ounces">
        <template #trailing><span class="text-xs text-muted">oz</span></template>
      </UInput>
    </UFormField>
    <p class="text-xs text-muted">
      Give each ingredient a share, any numbers: olive 6, coconut 3 and castor 1 is 60%, 30% and 10% of the oils. Pick
      oils from the farm’s list. Anything else, such as fragrance, uses the same scale.
    </p>
    <ul class="space-y-2">
      <li v-for="(row, index) in rows" :key="row.key">
        <div class="flex items-center gap-2">
          <UInputMenu
            v-model="row.name"
            :items="items(row)"
            create-item
            open-on-click
            placeholder="Oil or ingredient"
            class="flex-1 min-w-0"
            :aria-label="`Ingredient ${index + 1}`"
            @create="(name: string) => (row.name = name.trim())"
          />
          <UInput
            v-model="row.share"
            inputmode="decimal"
            placeholder="Share"
            class="w-20 shrink-0"
            :aria-label="`Ingredient ${index + 1} share`"
          />
          <UButton
            color="neutral"
            variant="ghost"
            icon="i-lucide-x"
            :aria-label="`Remove ingredient ${index + 1}`"
            @click="remove(row.key)"
          />
        </div>
        <p
          v-if="info(row).text"
          class="flex items-start gap-1 ps-1 pt-0.5 text-xs"
          :class="info(row).warning ? 'text-warning' : 'text-muted'"
          :data-testid="info(row).warning ? 'oil-limit' : `ingredient-${index + 1}-amount`"
        >
          <UIcon v-if="info(row).warning" name="i-lucide-triangle-alert" class="size-3.5 shrink-0 mt-px" />
          <span
            >{{ info(row).text }}<template v-if="info(row).warning">, {{ info(row).warning }}</template></span
          >
        </p>
      </li>
    </ul>
    <UButton size="sm" variant="soft" icon="i-lucide-plus" @click="add">Add ingredient</UButton>
  </fieldset>
</template>
