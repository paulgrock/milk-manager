<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { useToast } from '@nuxt/ui/composables'
import { useHerd } from '@/composables/useHerd'
import { useSoapData, useSoapMutations } from '@/composables/useSoap'
import { formatDate, todayISO } from '@/lib/dates'
import { isReadySoon, readyLabel } from '@/lib/cheese'
import { STATUS_ICONS, barsLabel, cureLabel, makeBars, parsePercent, soapStatus } from '@/lib/soap'
import OilSettings from '@/components/soap/OilSettings.vue'
import SoapMakeModal from '@/components/soap/SoapMakeModal.vue'

const today = todayISO()
const toast = useToast()
const { isOwner } = useHerd()
const { query, data, lyePurity } = useSoapData()
const { saveOil, saveLyePurity } = useSoapMutations()

// Each recipe with its makes coming ready in the next week, soonest first.
const byRecipe = computed(() =>
  data.value.recipes.map((recipe) => {
    const makes = data.value.makes.filter((m) => m.soap_recipe_id === recipe.id)
    const current = makes.filter((m) => isReadySoon(m, today)).sort((a, b) => a.ready_on.localeCompare(b.ready_on))
    return { recipe, total: makes.length, current }
  }),
)
const withCurrent = computed(() => byRecipe.value.filter((r) => r.current.length))
// Every recipe stays a tap away; a hidden one never made is left out.
const listed = computed(() => byRecipe.value.filter((r) => r.total || !r.recipe.hidden))

const modalOpen = ref(false)

// The oil list: anyone can add an oil; only owners set SAP values, rename and hide.
const draft = reactive({ name: '', sap: '' })
async function addOil() {
  const name = draft.name.trim()
  if (!name) return
  const t = draft.sap.trim().replace(',', '.')
  const sap = t ? Number(t) : null
  if (sap !== null && (!/^\d*\.?\d+$/.test(t) || sap <= 0 || sap >= 1))
    return toast.add({ color: 'error', title: 'SAP value must be between 0 and 1, such as 0.1300' })
  try {
    await saveOil.mutateAsync({
      values: { name, sap_naoh: isOwner.value ? sap : null, sort_order: data.value.oils.length + 1 },
    })
    Object.assign(draft, { name: '', sap: '' })
  } catch (e) {
    const message = (e as Error).message
    toast.add({
      color: 'error',
      title: 'Could not add',
      description: message.includes('duplicate') ? 'That oil is already in the list.' : message,
    })
  }
}

function updatePurity(e: Event) {
  const input = e.target as HTMLInputElement
  const pct = parsePercent(input.value, 50, 100)
  if (pct == null) {
    toast.add({ color: 'error', title: 'Lye purity must be between 50% and 100%' })
    input.value = String(lyePurity.value)
    return
  }
  if (pct === lyePurity.value) return
  saveLyePurity.mutate(pct, {
    onError: (err) => toast.add({ color: 'error', title: 'Could not save', description: err.message }),
  })
}
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-center gap-2">
      <h1 class="text-2xl font-semibold flex-1">Soap</h1>
      <UButton icon="i-lucide-plus" @click="modalOpen = true">New make</UButton>
    </div>

    <div v-if="query.isPending.value" class="space-y-2"><USkeleton v-for="i in 3" :key="i" class="h-20 w-full" /></div>

    <template v-else>
      <UCard v-if="!withCurrent.length" class="text-center">
        <p class="text-muted">Nothing coming ready in the next week. Tap a recipe below to see all its makes.</p>
      </UCard>

      <UCard
        v-for="{ recipe, current } in withCurrent"
        :key="recipe.id"
        :ui="{ header: 'p-0 sm:p-0', body: 'p-0 sm:p-0' }"
      >
        <template #header>
          <RouterLink :to="`/soap/recipes/${recipe.id}`" class="flex items-center gap-2 px-4 py-3 hover:bg-elevated/50">
            <h2 class="font-semibold flex-1">
              {{ recipe.name }} <span class="text-muted font-normal">({{ current.length }})</span>
            </h2>
            <UIcon name="i-lucide-chevron-right" class="text-muted size-5" />
          </RouterLink>
        </template>
        <ul class="divide-y divide-default">
          <li v-for="make in current" :key="make.id">
            <RouterLink
              :to="`/soap/makes/${make.id}`"
              class="px-4 py-3 hover:bg-elevated/50 flex flex-wrap items-center gap-x-3 gap-y-1"
            >
              <span class="flex-1 min-w-40">
                Made {{ formatDate(make.made_on) }}
                <span v-if="makeBars(make)" class="text-muted">
                  · <span class="whitespace-nowrap">{{ barsLabel(makeBars(make)!) }}</span></span
                >
              </span>
              <UBadge
                :color="soapStatus(make, today) === 'curing' ? 'neutral' : 'primary'"
                variant="subtle"
                :icon="STATUS_ICONS[soapStatus(make, today)]"
              >
                {{ readyLabel(make, today) }}
              </UBadge>
            </RouterLink>
          </li>
        </ul>
      </UCard>

      <UCard :ui="{ body: 'p-0 sm:p-0' }">
        <template #header>
          <div class="flex items-center gap-2">
            <h2 class="font-semibold flex-1">Recipes</h2>
            <UButton v-if="isOwner" to="/soap/recipes/new" size="sm" variant="soft" icon="i-lucide-plus">
              New recipe
            </UButton>
          </div>
        </template>
        <p v-if="!listed.length" class="px-4 py-3 text-sm text-muted">
          No recipes yet.{{ isOwner ? '' : ' An owner adds them.' }}
        </p>
        <ul class="divide-y divide-default">
          <li v-for="{ recipe, total } in listed" :key="recipe.id">
            <RouterLink
              :to="`/soap/recipes/${recipe.id}`"
              class="px-4 py-2 hover:bg-elevated/50 flex items-center gap-3"
              :class="recipe.hidden ? 'opacity-60' : ''"
            >
              <span class="flex-1 min-w-0 font-medium">{{ recipe.name }}</span>
              <span class="text-sm text-muted text-end">{{
                [cureLabel(recipe.cure_days), total ? `${total} make${total === 1 ? '' : 's'}` : 'No makes yet']
                  .filter(Boolean)
                  .join(' · ')
              }}</span>
              <UIcon name="i-lucide-chevron-right" class="text-muted size-4 shrink-0" />
            </RouterLink>
          </li>
        </ul>
      </UCard>

      <UCard>
        <template #header>
          <h2 class="font-semibold">Oils</h2>
          <p class="text-sm text-muted">
            The oils the farm’s recipes use, each with its SAP value: grams of sodium hydroxide per gram of oil, matched
            to Bramble Berry’s lye calculator. The lye check uses these.
            {{ isOwner ? '' : 'Only owners can change a SAP value.' }}
          </p>
        </template>
        <ul class="divide-y divide-default -my-2">
          <li v-for="o in data.oils" :key="o.id" class="py-2">
            <OilSettings v-if="isOwner" :oil="o" />
            <div v-else class="flex flex-wrap items-center gap-x-3" :class="o.hidden ? 'opacity-60' : ''">
              <span class="flex-1 font-medium">{{ o.name }}</span>
              <span class="text-sm text-muted tabular-nums">{{
                o.sap_naoh != null ? Number(o.sap_naoh).toFixed(4) : 'No SAP value'
              }}</span>
              <span v-if="o.sap_source" class="w-full text-xs text-muted">{{ o.sap_source }}</span>
            </div>
          </li>
        </ul>
        <form class="flex flex-wrap items-end gap-2 mt-4" @submit.prevent="addOil">
          <UFormField label="Add an oil" class="flex-1 min-w-40">
            <UInput v-model="draft.name" placeholder="Lard, avocado oil…" maxlength="60" class="w-full" />
          </UFormField>
          <UFormField v-if="isOwner" label="SAP value">
            <UInput v-model="draft.sap" inputmode="decimal" placeholder="0.1300" class="w-24" />
          </UFormField>
          <UButton type="submit" variant="soft" :loading="saveOil.isPending.value">Add</UButton>
        </form>

        <div class="mt-4 pt-4 border-t border-default flex flex-wrap items-center gap-x-3 gap-y-1">
          <p class="flex-1 min-w-48 text-sm">
            <span class="font-medium">Lye purity</span>
            <span class="block text-xs text-muted"
              >How much of the lye is sodium hydroxide. Bramble Berry assumes 97%.</span
            >
          </p>
          <UInput
            v-if="isOwner"
            :model-value="String(lyePurity)"
            inputmode="decimal"
            class="w-24"
            aria-label="Lye purity percent"
            @change="updatePurity"
          >
            <template #trailing><span class="text-sm text-muted">%</span></template>
          </UInput>
          <span v-else class="text-sm">{{ lyePurity }}%</span>
        </div>
      </UCard>
    </template>

    <SoapMakeModal v-model:open="modalOpen" />
  </div>
</template>
