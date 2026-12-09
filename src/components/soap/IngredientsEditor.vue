<script setup lang="ts">
import { computed } from 'vue'
import {
  batchGrams,
  gramsLabel,
  newRow,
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
const batch = computed(() => batchGrams(readRows(rows.value, props.oils)))
function percent(row: IngredientRow) {
  const [i] = readRows([row], props.oils)
  return i ? oilPercent(i, batch.value) : null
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
      <span class="font-normal text-muted" data-testid="batch-size">Batch {{ gramsLabel(batch) }}</span>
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
            v-model="row.grams"
            inputmode="decimal"
            class="w-20 shrink-0"
            :aria-label="`Ingredient ${index + 1} grams`"
          >
            <template #trailing><span class="text-xs text-muted">g</span></template>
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
        <p v-if="oilNamed(row.name, oils)" class="ps-1 pt-0.5 text-xs text-muted">
          Oil<template v-if="percent(row) != null"> · {{ percent(row) }}% of the batch</template>
        </p>
      </li>
    </ul>
    <UButton size="sm" variant="soft" icon="i-lucide-plus" @click="add">Add ingredient</UButton>
  </fieldset>
</template>
