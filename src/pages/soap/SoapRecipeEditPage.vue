<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useToast } from '@nuxt/ui/composables'
import { useHerd } from '@/composables/useHerd'
import { useSoapData, useSoapMutations } from '@/composables/useSoap'
import {
  fromRows,
  lyeCheck,
  newRow,
  parseGrams,
  parsePercent,
  readIngredients,
  readRows,
  toRows,
  writeIngredients,
  type IngredientRow,
} from '@/lib/soap'
import { parseMoney } from '@/lib/finances'
import IngredientsEditor from '@/components/soap/IngredientsEditor.vue'
import LyeCheckNote from '@/components/soap/LyeCheckNote.vue'

// A soap recipe's own page for writing it: new at /soap/recipes/new, else /soap/recipes/:recipe/edit. Owners only.
const route = useRoute()
const router = useRouter()
const toast = useToast()
const { isOwner } = useHerd()
const { query, data, lyePurity } = useSoapData()
const { saveRecipe, removeRecipe } = useSoapMutations()

const recipe = computed(() => data.value.recipes.find((r) => r.id === route.params.recipe))
const isNew = computed(() => !route.params.recipe)
const hasMakes = computed(() => data.value.makes.some((m) => m.soap_recipe_id === recipe.value?.id))
const backTo = computed(() => (recipe.value ? `/soap/recipes/${recipe.value.id}` : '/soap'))

const form = reactive({
  name: '',
  rows: [] as IngredientRow[],
  lye: '',
  superfat: '5',
  cureDays: 42,
  bars: '',
  price: '',
  steps: '',
})
const loaded = ref(false)
watch(
  [recipe, () => query.isPending.value],
  () => {
    if (loaded.value || query.isPending.value) return
    const r = recipe.value
    if (!isNew.value && !r) return
    Object.assign(form, {
      name: r?.name ?? '',
      rows: r ? toRows(readIngredients(r.ingredients)) : [newRow(), newRow()],
      lye: r ? String(Number(r.lye_grams)) : '',
      superfat: String(r ? Number(r.superfat_pct) : 5),
      cureDays: r?.cure_days ?? 42,
      bars: r?.bars_per_batch != null ? String(r.bars_per_batch) : '',
      price: r?.price_per_bar_cents ? (r.price_per_bar_cents / 100).toFixed(2) : '',
      steps: r?.steps ?? '',
    })
    loaded.value = true
  },
  { immediate: true },
)

// The check follows the form as it's typed.
const check = computed(() => {
  const lye = parseGrams(form.lye)
  const superfat = parsePercent(form.superfat, 0, 30)
  if (!lye.ok || lye.value == null || superfat == null) return null
  return lyeCheck(readRows(form.rows, data.value.oils), lye.value, data.value.oils, superfat, lyePurity.value)
})

async function submit() {
  const name = form.name.trim()
  if (!name) return toast.add({ color: 'error', title: 'Name the recipe' })
  const ingredients = fromRows(form.rows, data.value.oils)
  if (!ingredients.ok) return toast.add({ color: 'error', title: ingredients.message })
  if (!ingredients.ingredients.some((i) => i.oil_id))
    return toast.add({ color: 'error', title: 'Add at least one oil from the farm’s list' })
  const lye = parseGrams(form.lye, 'Lye')
  if (!lye.ok) return toast.add({ color: 'error', title: lye.message })
  if (lye.value == null) return toast.add({ color: 'error', title: 'Enter the lye from your lye calculator' })
  const superfat = parsePercent(form.superfat, 0, 30)
  if (superfat == null) return toast.add({ color: 'error', title: 'Superfat must be between 0% and 30%' })
  const bars = form.bars.trim() ? Number(form.bars) : null
  if (bars != null && !(Number.isInteger(bars) && bars >= 1 && bars <= 1000))
    return toast.add({ color: 'error', title: 'Bars per batch must be a whole number' })
  const price = parseMoney(form.price)
  if (price === 'invalid' || (price !== null && price > 100000))
    return toast.add({ color: 'error', title: 'Price must be between $0.01 and $1,000 a bar' })
  try {
    const saved = await saveRecipe.mutateAsync({
      id: recipe.value?.id,
      values: {
        name,
        ingredients: writeIngredients(ingredients.ingredients),
        lye_grams: lye.value,
        superfat_pct: superfat,
        cure_days: form.cureDays,
        bars_per_batch: bars,
        price_per_bar_cents: price,
        steps: form.steps.trim() || null,
      },
    })
    void router.push(`/soap/recipes/${saved.id}`)
  } catch (e) {
    const message = (e as Error).message
    toast.add({
      color: 'error',
      title: 'Could not save',
      description: message.includes('duplicate') ? 'There’s already a recipe with that name.' : message,
    })
  }
}

async function setHidden(hidden: boolean) {
  try {
    await saveRecipe.mutateAsync({
      id: recipe.value!.id,
      values: { name: recipe.value!.name, lye_grams: recipe.value!.lye_grams, hidden },
    })
  } catch (e) {
    toast.add({ color: 'error', title: 'Could not save', description: (e as Error).message })
  }
}

async function onDelete() {
  try {
    await removeRecipe.mutateAsync(recipe.value!.id)
    void router.replace('/soap')
  } catch (e) {
    toast.add({ color: 'error', title: 'Could not delete', description: (e as Error).message })
  }
}
</script>

<template>
  <div v-if="query.isPending.value" class="space-y-3">
    <USkeleton class="h-12 w-full" />
    <USkeleton class="h-64 w-full" />
  </div>

  <UAlert
    v-else-if="!isOwner"
    color="neutral"
    variant="subtle"
    title="Only owners can write soap recipes"
    :actions="[{ label: 'Back to soap', to: '/soap' }]"
  />

  <UAlert
    v-else-if="!isNew && !recipe"
    color="error"
    variant="subtle"
    title="Recipe not found"
    :actions="[{ label: 'Back to soap', to: '/soap' }]"
  />

  <div v-else class="space-y-4">
    <div class="flex items-center gap-2">
      <UButton :to="backTo" color="neutral" variant="ghost" icon="i-lucide-arrow-left" aria-label="Back" />
      <h1 class="text-2xl font-semibold flex-1 min-w-0">{{ isNew ? 'New recipe' : `Edit ${recipe!.name}` }}</h1>
    </div>

    <form class="space-y-4" @submit.prevent="submit">
      <UCard>
        <div class="space-y-4">
          <UFormField label="Name" required>
            <UInput v-model="form.name" maxlength="60" placeholder="Lavender oatmeal…" class="w-full" />
          </UFormField>

          <IngredientsEditor v-model="form.rows" :oils="data.oils" />

          <div class="grid grid-cols-2 gap-3">
            <UFormField label="Lye (NaOH)" required help="From your calculator">
              <UInput v-model="form.lye" inputmode="decimal" class="w-full" aria-label="Lye in grams">
                <template #trailing><span class="text-xs text-muted">g</span></template>
              </UInput>
            </UFormField>
            <UFormField label="Superfat" required>
              <UInput v-model="form.superfat" inputmode="decimal" class="w-full" aria-label="Superfat percent">
                <template #trailing><span class="text-xs text-muted">%</span></template>
              </UInput>
            </UFormField>
          </div>
          <LyeCheckNote v-if="check" :check="check" />
          <p class="text-xs text-muted">
            Checked against the oils’ SAP values at {{ lyePurity }}% lye purity, like Bramble Berry. A warning never
            stops you saving.
          </p>
        </div>
      </UCard>

      <UCard>
        <div class="space-y-3">
          <div class="grid grid-cols-2 gap-3">
            <UFormField label="Cure time">
              <UInputNumber v-model="form.cureDays" :min="0" :max="365" class="w-full" aria-label="Cure days" />
              <template #hint><span class="text-xs">days</span></template>
            </UFormField>
            <UFormField label="Bars per batch" hint="Optional">
              <UInput v-model="form.bars" inputmode="numeric" class="w-full" />
            </UFormField>
          </div>
          <UFormField label="Price per bar" hint="Optional">
            <UInput
              v-model="form.price"
              inputmode="decimal"
              placeholder="0.00"
              class="w-full"
              aria-label="Price per bar"
            >
              <template #leading><span class="text-sm text-muted">$</span></template>
            </UInput>
          </UFormField>
          <UFormField label="Steps" hint="Optional">
            <UTextarea v-model="form.steps" :rows="6" autoresize maxlength="10000" class="w-full" />
          </UFormField>
        </div>
      </UCard>

      <div class="flex flex-wrap gap-2">
        <template v-if="recipe">
          <UButton
            v-if="!hasMakes"
            color="error"
            variant="ghost"
            :loading="removeRecipe.isPending.value"
            @click="onDelete"
          >
            Delete
          </UButton>
          <UButton color="neutral" variant="ghost" @click="setHidden(!recipe.hidden)">
            {{ recipe.hidden ? 'Restore' : 'Hide' }}
          </UButton>
        </template>
        <UButton class="ms-auto" color="neutral" variant="ghost" :to="backTo">Cancel</UButton>
        <UButton type="submit" :loading="saveRecipe.isPending.value">Save</UButton>
      </div>
      <p v-if="recipe && hasMakes" class="text-xs text-muted text-end">
        A recipe with makes can be hidden from the make form, not deleted.
      </p>
    </form>
  </div>
</template>
