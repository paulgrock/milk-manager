<script setup lang="ts">
import { useToast } from '@nuxt/ui/composables'
import { useCheeseMutations } from '@/composables/useCheese'
import type { CheeseType } from '@/lib/cheese'
import { parseMoney } from '@/lib/finances'

// An owner's controls for one cheese type: name, aging time, price per ounce, yield and hiding.
const props = defineProps<{ type: CheeseType }>()
const toast = useToast()
const { saveType } = useCheeseMutations()

function update(
  values: Partial<Pick<CheeseType, 'name' | 'aging_days' | 'price_per_oz_cents' | 'yield_pct' | 'hidden'>>,
) {
  if (values.name !== undefined && !values.name.trim()) return
  saveType.mutate(
    { id: props.type.id, values: { name: props.type.name, ...values } },
    { onError: (e) => toast.add({ color: 'error', title: 'Could not save', description: e.message }) },
  )
}

const priceText = (cents: number | null) => (cents ? (cents / 100).toFixed(2) : '')

function updatePrice(e: Event) {
  const input = e.target as HTMLInputElement
  const cents = parseMoney(input.value)
  if (cents === 'invalid' || (cents !== null && cents > 100000)) {
    toast.add({ color: 'error', title: 'Price must be between $0.01 and $1,000 an ounce' })
    input.value = priceText(props.type.price_per_oz_cents)
    return
  }
  if (cents === props.type.price_per_oz_cents) return
  update({ price_per_oz_cents: cents })
}

const yieldText = (pct: number | null) => (pct != null ? String(+Number(pct).toFixed(1)) : '')

// Percent of the milk's weight that ends up as cheese; blank leaves weights unestimated.
function updateYield(e: Event) {
  const input = e.target as HTMLInputElement
  const t = input.value.trim().replace(',', '.').replace('%', '')
  const pct = t ? Math.round(Number(t) * 10) / 10 : null
  if (pct !== null && (!/^\d*\.?\d+$/.test(t) || pct < 1 || pct > 60)) {
    toast.add({ color: 'error', title: 'Yield must be between 1% and 60%' })
    input.value = yieldText(props.type.yield_pct)
    return
  }
  if (pct === (props.type.yield_pct != null ? Number(props.type.yield_pct) : null)) return
  update({ yield_pct: pct })
}
</script>

<template>
  <div class="flex flex-wrap items-center gap-x-3 gap-y-2" :class="type.hidden ? 'opacity-60' : ''">
    <UInput
      :model-value="type.name"
      maxlength="60"
      class="flex-1 min-w-40"
      :aria-label="`${type.name} name`"
      @change="(e: Event) => update({ name: (e.target as HTMLInputElement).value })"
    />
    <!-- On a phone, Hide sits beside the name and the numbers wrap below it; wider, Hide goes last. -->
    <UButton
      size="xs"
      color="neutral"
      variant="ghost"
      class="w-16 justify-center sm:order-last"
      @click="update({ hidden: !type.hidden })"
    >
      {{ type.hidden ? 'Restore' : 'Hide' }}
    </UButton>
    <div class="flex flex-wrap items-center gap-x-3 gap-y-2 justify-end w-full sm:w-auto">
      <div class="flex items-center gap-2">
        <UInputNumber
          :model-value="type.aging_days"
          :min="0"
          :max="1095"
          class="w-28"
          :aria-label="`${type.name} aging days`"
          @update:model-value="(v: unknown) => update({ aging_days: Number(v) || 0 })"
        />
        <span class="text-sm text-muted">days</span>
      </div>
      <div class="flex items-center gap-2">
        <UInput
          :model-value="priceText(type.price_per_oz_cents)"
          inputmode="decimal"
          placeholder="0.00"
          class="w-24"
          :aria-label="`${type.name} price per ounce`"
          @change="updatePrice"
        >
          <template #leading><span class="text-sm text-muted">$</span></template>
        </UInput>
        <span class="text-sm text-muted">/oz</span>
      </div>
      <div class="flex items-center gap-2">
        <UInput
          :model-value="yieldText(type.yield_pct)"
          inputmode="decimal"
          placeholder="—"
          class="w-20"
          :aria-label="`${type.name} yield percent`"
          @change="updateYield"
        >
          <template #trailing><span class="text-sm text-muted">%</span></template>
        </UInput>
        <span class="text-sm text-muted">yield</span>
      </div>
    </div>
  </div>
</template>
