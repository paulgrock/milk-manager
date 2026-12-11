<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useToast } from '@nuxt/ui/composables'
import { useHerd } from '@/composables/useHerd'
import { useSoapData, useSoapMutations } from '@/composables/useSoap'
import {
  DEFAULT_LYE_CONCENTRATION_PCT,
  LIQUID_NAME,
  batchOz,
  expectedLye,
  fromShares,
  isLiquid,
  lyeCheck,
  milkForLye,
  newShareRow,
  ozLabel,
  parseOz,
  parsePercent,
  readIngredients,
  readShares,
  toShareRows,
  writeIngredients,
  type Ingredient,
  type ShareRow,
} from '@/lib/soap'
import { parseMoney } from '@/lib/finances'
import ShareEditor from '@/components/soap/ShareEditor.vue'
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

const round2 = (n: number) => Math.round(n * 100) / 100

const form = reactive({
  name: '',
  oilsOz: '',
  rows: [] as ShareRow[],
  // The lye is worked out from the oils; the soaper can type their own instead, which is then checked.
  lyeOwn: false,
  lye: '',
  superfat: '5',
  concentration: String(DEFAULT_LYE_CONCENTRATION_PCT),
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
    const items = r ? readIngredients(r.ingredients) : []
    const superfat = r ? Number(r.superfat_pct) : 5
    // A saved lye that isn't what the oils work out to was typed in by hand.
    const worked = expectedLye(items, data.value.oils, superfat, lyePurity.value)
    const lyeOwn = !!r && !('oz' in worked && Math.abs(round2(worked.oz) - Number(r.lye_oz)) <= 0.01)
    Object.assign(form, {
      name: r?.name ?? '',
      oilsOz: r ? String(batchOz(items)) : '',
      rows: r ? toShareRows(items) : [newShareRow(), newShareRow()],
      lyeOwn,
      lye: r ? String(Number(r.lye_oz)) : '',
      superfat: String(superfat),
      concentration: String(r ? Number(r.lye_concentration_pct) : DEFAULT_LYE_CONCENTRATION_PCT),
      cureDays: r?.cure_days ?? 42,
      bars: r?.bars_per_batch != null ? String(r.bars_per_batch) : '',
      price: r?.price_per_bar_cents ? (r.price_per_bar_cents / 100).toFixed(2) : '',
      steps: r?.steps ?? '',
    })
    loaded.value = true
  },
  { immediate: true },
)

// The calculator follows the form as it's typed.
const oilsOz = computed(() => {
  const oz = parseOz(form.oilsOz)
  return oz.ok ? oz.value : null
})
const live = computed<Ingredient[]>(() => (oilsOz.value ? readShares(form.rows, data.value.oils, oilsOz.value) : []))
const superfat = computed(() => parsePercent(form.superfat, 0, 30))
const concentration = computed(() => parsePercent(form.concentration, 20, 50))
// What the oils say the lye should be: { oz } or the oils with no SAP value.
const worked = computed(() =>
  live.value.length && superfat.value != null
    ? expectedLye(live.value, data.value.oils, superfat.value, lyePurity.value)
    : null,
)
const workedLye = computed(() => (worked.value && 'oz' in worked.value ? round2(worked.value.oz) : null))
const cantWork = computed(() => (worked.value && 'missing' in worked.value ? worked.value.missing : []))
// The lye written down: the soaper's own, or the worked-out amount.
const ownLye = computed(() => {
  const lye = parseOz(form.lye)
  return lye.ok ? lye.value : null
})
const usingOwn = computed(() => form.lyeOwn || cantWork.value.length > 0)
const lye = computed(() => (usingOwn.value ? ownLye.value : workedLye.value))
const milk = computed(() =>
  lye.value != null && concentration.value != null ? milkForLye(lye.value, concentration.value) : null,
)
const check = computed(() =>
  usingOwn.value && ownLye.value != null && superfat.value != null && live.value.length
    ? lyeCheck(live.value, ownLye.value, data.value.oils, superfat.value, lyePurity.value)
    : null,
)
function useOwn(own: boolean) {
  form.lyeOwn = own
  if (own && !form.lye.trim() && workedLye.value != null) form.lye = String(workedLye.value)
}

async function submit() {
  const name = form.name.trim()
  if (!name) return toast.add({ color: 'error', title: 'Name the recipe' })
  const oils = parseOz(form.oilsOz, 'The oils’ weight')
  if (!oils.ok) return toast.add({ color: 'error', title: oils.message })
  if (oils.value == null) return toast.add({ color: 'error', title: 'How much do the oils weigh?' })
  const ingredients = fromShares(form.rows, data.value.oils, oils.value)
  if (!ingredients.ok) return toast.add({ color: 'error', title: ingredients.message })
  if (superfat.value == null) return toast.add({ color: 'error', title: 'Superfat must be between 0% and 30%' })
  if (concentration.value == null)
    return toast.add({ color: 'error', title: 'Lye concentration must be between 20% and 50%' })
  if (usingOwn.value) {
    const own = parseOz(form.lye, 'Lye')
    if (!own.ok) return toast.add({ color: 'error', title: own.message })
    if (own.value == null) return toast.add({ color: 'error', title: 'Enter the lye' })
  }
  if (lye.value == null || milk.value == null) return toast.add({ color: 'error', title: 'Enter the lye' })
  const items = [
    ...ingredients.ingredients.filter((i) => !isLiquid(i)),
    { oil_id: null, name: LIQUID_NAME, oz: milk.value, liquid: true },
  ]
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
        ingredients: writeIngredients(items),
        lye_oz: lye.value,
        superfat_pct: superfat.value,
        lye_concentration_pct: concentration.value,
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
      values: { name: recipe.value!.name, lye_oz: recipe.value!.lye_oz, hidden },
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
            <UInput v-model="form.name" maxlength="60" placeholder="Capraccino…" class="w-full" />
          </UFormField>

          <ShareEditor v-model="form.rows" v-model:oils-oz="form.oilsOz" :oils="data.oils" />

          <div class="grid grid-cols-2 gap-3">
            <UFormField label="Superfat" required>
              <UInput v-model="form.superfat" inputmode="decimal" class="w-full" aria-label="Superfat percent">
                <template #trailing><span class="text-xs text-muted">%</span></template>
              </UInput>
            </UFormField>
            <UFormField label="Lye concentration" required>
              <UInput
                v-model="form.concentration"
                inputmode="decimal"
                class="w-full"
                aria-label="Lye concentration percent"
              >
                <template #trailing><span class="text-xs text-muted">%</span></template>
              </UInput>
            </UFormField>
          </div>

          <div class="rounded-md border border-default p-3 space-y-3">
            <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span class="flex-1 font-medium">Lye (NaOH)</span>
              <span v-if="!usingOwn" class="tabular-nums font-medium" data-testid="lye-calculated">{{
                workedLye != null ? ozLabel(workedLye) : '—'
              }}</span>
              <UButton v-if="!cantWork.length" size="xs" variant="ghost" @click="useOwn(!form.lyeOwn)">
                {{ form.lyeOwn ? 'Work it out' : 'Use my own' }}
              </UButton>
            </div>
            <p v-if="cantWork.length" class="text-sm text-warning">
              Can’t work out the lye: {{ cantWork.join(', ') }} {{ cantWork.length === 1 ? 'has' : 'have' }} no SAP
              value. Enter your own.
            </p>
            <template v-if="usingOwn">
              <UInput v-model="form.lye" inputmode="decimal" class="w-32" aria-label="Lye in ounces">
                <template #trailing><span class="text-xs text-muted">oz</span></template>
              </UInput>
              <LyeCheckNote v-if="check" :check="check" />
            </template>
            <div class="flex items-center gap-3 pt-3 border-t border-default">
              <span class="flex-1 font-medium">{{ LIQUID_NAME }}</span>
              <span class="tabular-nums font-medium" data-testid="milk-calculated">{{
                milk != null ? ozLabel(milk) : '—'
              }}</span>
            </div>
            <p class="text-xs text-muted">
              Worked out from the oils’ SAP values at {{ lyePurity }}% lye purity.
            </p>
          </div>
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
