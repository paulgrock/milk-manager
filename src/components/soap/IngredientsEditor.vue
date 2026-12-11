<script setup lang="ts">
import { computed } from 'vue'
import {
  batchOz,
  ozLabel,
  newRow,
  oilLimitWarning,
  oilNamed,
  oilPercent,
  readRows,
  type IngredientRow,
  type SoapOil,
} from '@/lib/soap'

// One list of ingredients. Picking (or typing) an oil from the farm's list makes it an oil, which takes lye;
// anything else typed in, such as milk, fragrance or colorant, is an ingredient that takes none.
const rows = defineModel<IngredientRow[]>({ required: true })
const props = defineProps<{ oils: SoapOil[] }>()

const oilNames = computed(() => props.oils.filter((o) => !o.hidden).map((o) => o.name))
// Names typed in that aren't oils, so they stay pickable once chosen.
const items = (row: IngredientRow) => {
  const name = row.name.trim()
  return name && !oilNamed(name, props.oils) ? [...oilNames.value, name] : oilNames.value
}
const batch = computed(() => batchOz(readRows(rows.value, props.oils)))
function percent(row: IngredientRow) {
  const [i] = readRows([row], props.oils)
  return i ? oilPercent(i, batch.value) : null
}
// A warning, never a block, when an oil is more of the batch than its limit.
function overLimit(row: IngredientRow) {
  const [i] = readRows([row], props.oils)
  return i ? oilLimitWarning(i, batch.value, props.oils) : null
}

function add() {
  rows.value = [...rows.value, newRow()]
}
function remove(key: number) {
  rows.value = rows.value.filter((r) => r.key !== key)
}
</script>

<template>
  <fieldset class="space-y-2">
    <legend class="flex w-full items-baseline gap-2 text-sm font-medium">
      <span class="flex-1">Ingredients</span>
      <span class="font-normal text-muted" data-testid="batch-size">Batch {{ ozLabel(batch) }}</span>
    </legend>
    <p class="text-xs text-muted">
      Pick oils from the farm’s list; they take lye and add up to the batch size. Type anything else, such as milk or
      fragrance.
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
            v-model="row.oz"
            inputmode="decimal"
            class="w-24 shrink-0"
            :aria-label="`Ingredient ${index + 1} ounces`"
          >
            <template #trailing><span class="text-xs text-muted">oz</span></template>
          </UInput>
          <UButton
            color="neutral"
            variant="ghost"
            icon="i-lucide-x"
            class="shrink-0"
            :aria-label="`Remove ${row.name || `ingredient ${index + 1}`}`"
            @click="remove(row.key)"
          />
        </div>
        <p
          v-if="oilNamed(row.name, oils)"
          class="flex items-start gap-1 ps-1 pt-0.5 text-xs"
          :class="overLimit(row) ? 'text-warning' : 'text-muted'"
          :data-testid="overLimit(row) ? 'oil-limit' : undefined"
        >
          <UIcon v-if="overLimit(row)" name="i-lucide-triangle-alert" class="size-3.5 shrink-0 mt-px" />
          <span
            >Oil<template v-if="percent(row) != null"> · {{ percent(row) }}% of the batch</template
            ><template v-if="overLimit(row)">, {{ overLimit(row) }}</template></span
          >
        </p>
      </li>
    </ul>
    <UButton size="sm" variant="soft" icon="i-lucide-plus" @click="add">Add ingredient</UButton>
  </fieldset>
</template>
