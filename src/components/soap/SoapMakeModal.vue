<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useToast } from '@nuxt/ui/composables'
import { useSoapData, useSoapMutations } from '@/composables/useSoap'
import { formatDate, todayISO } from '@/lib/dates'
import {
  batchGrams,
  cureLabel,
  fromRows,
  gramsLabel,
  lyeCheck,
  milkInIngredients,
  parseGrams,
  readIngredients,
  readRows,
  readyDate,
  scaleRecipe,
  scaleRows,
  toRows,
  writeIngredients,
  type IngredientRow,
  type SoapMake,
} from '@/lib/soap'
import { parseMoney } from '@/lib/finances'
import NotesField from '@/components/NotesField.vue'
import IngredientsEditor from './IngredientsEditor.vue'
import LyeCheckNote from './LyeCheckNote.vue'

// recipeId picks the recipe for a new make, as from a recipe's page.
const props = defineProps<{ make?: SoapMake; recipeId?: string }>()
const emit = defineEmits<{ deleted: []; saved: [make: SoapMake] }>()
const open = defineModel<boolean>('open', { required: true })
const toast = useToast()
const { data, lyePurity } = useSoapData()
const { saveMake, removeMake } = useSoapMutations()

const form = reactive({
  recipeId: undefined as string | undefined,
  madeOn: todayISO(),
  readyOn: todayISO(),
  batch: '',
  // Ingredients as made: copied from the recipe and scaled to the batch.
  rows: [] as IngredientRow[],
  lye: '',
  superfat: 5,
  milk: '',
  barsEstimate: null as number | null,
  bars: '',
  price: '',
  notes: '',
  finished: false,
})
const readyEdited = ref(false)
const priceEdited = ref(false)
const milkEdited = ref(false)
// The ingredients stay a short summary until opened to change them for this make.
const editingIngredients = ref(false)
const priceText = (cents: number | null | undefined) => (cents ? (cents / 100).toFixed(2) : '')
const num = (n: number) => String(+n.toFixed(1))
const milkText = (grams: number | null) => (grams ? num(grams) : '')

const recipe = computed(() => data.value.recipes.find((r) => r.id === form.recipeId))
const recipes = computed(() => data.value.recipes.filter((r) => !r.hidden || r.id === form.recipeId))
const recipeItems = computed(() =>
  recipes.value.map((r) => ({ label: r.name, value: r.id, suffix: cureLabel(r.cure_days) })),
)
const ingredients = computed(() => readRows(form.rows, data.value.oils))

// Starts the make from its recipe, at the recipe's usual batch size.
function fromRecipe() {
  const r = recipe.value
  if (!r) return
  const usual = batchGrams(readIngredients(r.ingredients))
  const scaled = scaleRecipe(r, usual)
  Object.assign(form, {
    batch: num(usual),
    rows: toRows(scaled.ingredients),
    lye: num(scaled.lyeGrams),
    superfat: Number(r.superfat_pct),
    barsEstimate: scaled.barsEstimate,
  })
  if (!readyEdited.value) form.readyOn = readyDate(form.madeOn, r.cure_days)
  if (!priceEdited.value) form.price = priceText(r.price_per_bar_cents)
  if (!milkEdited.value) form.milk = milkText(milkInIngredients(scaled.ingredients))
}

watch(open, (isOpen) => {
  if (!isOpen) return
  const m = props.make
  Object.assign(form, {
    recipeId: m?.soap_recipe_id ?? props.recipeId,
    madeOn: m?.made_on ?? todayISO(),
    readyOn: m?.ready_on ?? todayISO(),
    rows: m ? toRows(readIngredients(m.ingredients)) : [],
    batch: m ? num(batchGrams(readIngredients(m.ingredients))) : '',
    lye: m ? num(Number(m.lye_grams)) : '',
    superfat: m ? Number(m.superfat_pct) : 5,
    milk: m?.milk_grams != null ? num(Number(m.milk_grams)) : '',
    barsEstimate: m?.bars_estimate ?? null,
    bars: m?.bars != null ? String(m.bars) : '',
    price: priceText(m?.price_per_bar_cents),
    notes: m?.notes ?? '',
    finished: !!m?.finished_on,
  })
  readyEdited.value = priceEdited.value = milkEdited.value = !!m
  editingIngredients.value = false
  if (!m) fromRecipe()
})

watch(
  () => form.recipeId,
  (id, was) => {
    if (open.value && id !== was && !(props.make && id === props.make.soap_recipe_id)) fromRecipe()
  },
)
watch(
  () => form.madeOn,
  () => {
    if (!readyEdited.value && recipe.value && form.madeOn) form.readyOn = readyDate(form.madeOn, recipe.value.cure_days)
  },
)

// A different batch size scales every amount, the lye and the estimated bars with it.
function onBatchChange() {
  const batch = parseGrams(form.batch, 'Batch size')
  const current = batchGrams(ingredients.value)
  if (!batch.ok || batch.value == null || !current) {
    form.batch = num(current)
    if (!batch.ok) toast.add({ color: 'error', title: batch.message })
    return
  }
  const factor = batch.value / current
  if (factor === 1) return
  form.rows = scaleRows(form.rows, factor)
  const lye = parseGrams(form.lye)
  if (lye.ok && lye.value != null) form.lye = num(lye.value * factor)
  if (!milkEdited.value) form.milk = milkText(milkInIngredients(readRows(form.rows, data.value.oils)))
  if (form.barsEstimate != null) form.barsEstimate = Math.max(1, Math.round(form.barsEstimate * factor))
}
// Changing an oil's amount by hand changes the batch size.
watch(ingredients, (items) => {
  const batch = batchGrams(items)
  if (batch && Number(form.batch) !== batch) form.batch = num(batch)
})

const check = computed(() => {
  const lye = parseGrams(form.lye)
  if (!lye.ok || lye.value == null) return null
  return lyeCheck(ingredients.value, lye.value, data.value.oils, form.superfat, lyePurity.value)
})

async function submit() {
  if (!form.recipeId) return toast.add({ color: 'error', title: 'Pick the recipe' })
  if (form.readyOn < form.madeOn)
    return toast.add({ color: 'error', title: 'Ready date can’t be before the day it was made' })
  const items = fromRows(form.rows, data.value.oils)
  if (!items.ok) return toast.add({ color: 'error', title: items.message })
  const lye = parseGrams(form.lye, 'Lye')
  if (!lye.ok) return toast.add({ color: 'error', title: lye.message })
  if (lye.value == null) return toast.add({ color: 'error', title: 'Enter the lye used' })
  const milk = parseGrams(form.milk, 'Milk used')
  if (!milk.ok) return toast.add({ color: 'error', title: milk.message })
  const bars = form.bars.trim() ? Number(form.bars) : null
  if (bars != null && !(Number.isInteger(bars) && bars >= 0 && bars <= 10000))
    return toast.add({ color: 'error', title: 'Bars must be a whole number' })
  const price = parseMoney(form.price)
  if (price === 'invalid' || (price !== null && price > 100000))
    return toast.add({ color: 'error', title: 'Price must be between $0.01 and $1,000 a bar' })
  try {
    const saved = await saveMake.mutateAsync({
      id: props.make?.id,
      values: {
        soap_recipe_id: form.recipeId,
        made_on: form.madeOn,
        ready_on: form.readyOn,
        ingredients: writeIngredients(items.ingredients),
        lye_grams: lye.value,
        superfat_pct: form.superfat,
        milk_grams: milk.value,
        bars_estimate: form.barsEstimate,
        bars,
        price_per_bar_cents: price,
        notes: form.notes.trim() || null,
        finished_on: form.finished ? (props.make?.finished_on ?? todayISO()) : null,
      },
    })
    open.value = false
    emit('saved', saved)
  } catch (e) {
    toast.add({ color: 'error', title: 'Could not save', description: (e as Error).message })
  }
}

async function onDelete() {
  await removeMake.mutateAsync(props.make!.id)
  open.value = false
  emit('deleted')
}
</script>

<template>
  <UModal v-model:open="open" :title="make ? 'Edit soap make' : 'New soap make'">
    <template #body>
      <form id="soap-make-form" class="space-y-3" @submit.prevent="submit">
        <UFormField label="Recipe" required>
          <USelectMenu
            v-model="form.recipeId"
            :items="recipeItems"
            value-key="value"
            placeholder="Pick a recipe…"
            class="w-full"
          />
        </UFormField>
        <p v-if="!recipes.length" class="text-sm text-muted">
          No recipes to pick. Owners add recipes, or restore hidden ones, on the Soap page.
        </p>
        <div class="grid grid-cols-2 gap-3">
          <UFormField label="Made" required>
            <UInput v-model="form.madeOn" type="date" required class="w-full" />
          </UFormField>
          <UFormField label="Ready" required :hint="recipe && !readyEdited ? cureLabel(recipe.cure_days) : undefined">
            <UInput
              v-model="form.readyOn"
              type="date"
              :min="form.madeOn"
              required
              class="w-full"
              @update:model-value="readyEdited = true"
            />
          </UFormField>
        </div>

        <template v-if="recipe">
          <div class="grid grid-cols-2 gap-3">
            <UFormField label="Batch size" hint="Oils">
              <UInput
                v-model="form.batch"
                inputmode="decimal"
                class="w-full"
                aria-label="Batch size in grams"
                @change="onBatchChange"
              >
                <template #trailing><span class="text-xs text-muted">g</span></template>
              </UInput>
            </UFormField>
            <UFormField label="Lye (NaOH)" required>
              <UInput v-model="form.lye" inputmode="decimal" class="w-full" aria-label="Lye in grams">
                <template #trailing><span class="text-xs text-muted">g</span></template>
              </UInput>
            </UFormField>
          </div>
          <LyeCheckNote v-if="check" :check="check" />

          <div class="rounded-md border border-default p-3 space-y-2">
            <IngredientsEditor v-if="editingIngredients" v-model="form.rows" :oils="data.oils" />
            <template v-else>
              <div class="flex items-baseline gap-2">
                <p class="text-sm font-medium flex-1">Ingredients as made</p>
                <UButton size="xs" variant="ghost" @click="editingIngredients = true">Change amounts</UButton>
              </div>
              <ul class="text-sm space-y-0.5" data-testid="make-ingredients">
                <li v-for="row in form.rows" :key="row.key" class="flex gap-2">
                  <span class="flex-1 min-w-0">{{ row.name }}</span>
                  <span class="tabular-nums text-muted">{{ gramsLabel(Number(row.grams)) }}</span>
                </li>
              </ul>
            </template>
          </div>
        </template>

        <div class="grid grid-cols-2 gap-3">
          <UFormField label="Milk used" hint="Optional">
            <UInput
              v-model="form.milk"
              inputmode="decimal"
              class="w-full"
              aria-label="Milk used in grams"
              @update:model-value="milkEdited = true"
            >
              <template #trailing><span class="text-xs text-muted">g</span></template>
            </UInput>
          </UFormField>
          <UFormField label="Bars" :hint="form.barsEstimate ? 'Once cut' : 'Optional'">
            <UInput
              v-model="form.bars"
              inputmode="numeric"
              :placeholder="form.barsEstimate ? `≈ ${form.barsEstimate}` : ''"
              class="w-full"
              aria-label="Bars"
            />
          </UFormField>
          <UFormField
            label="Price"
            :hint="
              recipe?.price_per_bar_cents && form.price === priceText(recipe.price_per_bar_cents)
                ? 'Recipe’s'
                : 'Optional'
            "
          >
            <UInput
              v-model="form.price"
              inputmode="decimal"
              placeholder="0.00"
              class="w-full"
              aria-label="Price per bar"
              @update:model-value="priceEdited = true"
            >
              <template #leading><span class="text-sm text-muted">$</span></template>
              <template #trailing><span class="text-xs text-muted">/bar</span></template>
            </UInput>
          </UFormField>
        </div>
        <NotesField v-model="form.notes" />
        <UCheckbox
          v-if="make"
          v-model="form.finished"
          :label="
            make.finished_on ? `Finished ${formatDate(make.finished_on)}` : 'Finished: all used, sold or given away'
          "
        />
      </form>
    </template>
    <template #footer>
      <div class="flex gap-2 w-full">
        <UButton v-if="make" color="error" variant="ghost" :loading="removeMake.isPending.value" @click="onDelete"
          >Delete</UButton
        >
        <UButton class="ms-auto" color="neutral" variant="ghost" @click="open = false">Cancel</UButton>
        <UButton type="submit" form="soap-make-form" :loading="saveMake.isPending.value">Save</UButton>
      </div>
    </template>
  </UModal>
</template>
