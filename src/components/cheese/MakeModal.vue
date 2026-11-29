<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useToast } from '@nuxt/ui/composables'
import { useCheeseData, useCheeseMutations } from '@/composables/useCheese'
import { formatDate, todayISO } from '@/lib/dates'
import {
  MILK_TREATMENT_LABELS,
  agingLabel,
  estimatedWeightOz,
  parseGallons,
  parseOunces,
  weightLabel,
  readyDate,
  type CheeseMake,
  type CheeseType,
  type MilkTreatment,
} from '@/lib/cheese'
import { parseMoney } from '@/lib/finances'
import NotesField from '@/components/NotesField.vue'

// typeId picks the cheese for a new make, as from a cheese type's page.
const props = defineProps<{ make?: CheeseMake; typeId?: string }>()
const emit = defineEmits<{ deleted: [] }>()
const open = defineModel<boolean>('open', { required: true })
const toast = useToast()
const { data } = useCheeseData()
const { saveMake, removeMake, saveType } = useCheeseMutations()

const form = reactive({
  typeId: undefined as string | undefined,
  madeOn: todayISO(),
  readyOn: todayISO(),
  gallons: '',
  treatment: undefined as MilkTreatment | undefined,
  price: '',
  // Ounces, once weighed; blank shows an estimate from the milk instead.
  weight: '',
  notes: '',
  finished: false,
})
// The ready date follows the type and made date, and the price the type, until changed by hand.
const readyEdited = ref(false)
const priceEdited = ref(false)
const priceText = (cents: number | null | undefined) => (cents ? (cents / 100).toFixed(2) : '')

watch(open, (isOpen) => {
  if (!isOpen) return
  const m = props.make
  Object.assign(form, {
    typeId: m?.cheese_type_id ?? props.typeId,
    madeOn: m?.made_on ?? todayISO(),
    readyOn: m?.ready_on ?? todayISO(),
    gallons: m?.milk_gallons != null ? String(Number(m.milk_gallons)) : '',
    // A new make starts with the milk the last one used; most farms always do the same.
    treatment: ((m ? m.milk_treatment : data.value.makes[0]?.milk_treatment) ?? undefined) as MilkTreatment | undefined,
    price: priceText(m?.price_per_oz_cents),
    weight: m?.weight_oz != null ? String(Number(m.weight_oz)) : '',
    notes: m?.notes ?? '',
    finished: !!m?.finished_on,
  })
  readyEdited.value = !!m
  priceEdited.value = !!m
  newType.value = undefined
  // A cheese picked for us may be the same as last time, so the watches below wouldn't fire.
  const picked = !m && data.value.types.find((t) => t.id === form.typeId)
  if (picked) {
    form.readyOn = readyDate(form.madeOn, picked.aging_days)
    form.price = priceText(picked.price_per_oz_cents)
  }
})

const types = computed(() => data.value.types.filter((t) => !t.hidden || t.id === form.typeId))
const typeItems = computed(() =>
  types.value.map((t) => ({ label: t.name, value: t.id, suffix: agingLabel(t.aging_days) })),
)
const type = computed(() => data.value.types.find((t) => t.id === form.typeId))
const estimate = computed(() => {
  const gallons = parseGallons(form.gallons)
  return gallons.ok
    ? estimatedWeightOz(gallons.value, type.value?.yield_pct != null ? Number(type.value.yield_pct) : null)
    : null
})
const treatmentItems = Object.entries(MILK_TREATMENT_LABELS).map(([value, label]) => ({ value, label }))

watch([() => form.typeId, () => form.madeOn], () => {
  if (!readyEdited.value && type.value && form.madeOn) form.readyOn = readyDate(form.madeOn, type.value.aging_days)
})
watch(
  () => form.typeId,
  () => {
    if (!priceEdited.value && type.value) form.price = priceText(type.value.price_per_oz_cents)
  },
)

// A cheese that isn't in the list yet: typed into the dropdown, added here.
const newType = ref<{ name: string; days: number }>()
function onCreate(name: string) {
  newType.value = { name: name.trim(), days: 0 }
}
async function addType() {
  if (!newType.value?.name) return
  try {
    const created: CheeseType = await saveType.mutateAsync({
      values: { name: newType.value.name, aging_days: newType.value.days, sort_order: data.value.types.length + 1 },
    })
    form.typeId = created.id
    readyEdited.value = false
    form.readyOn = readyDate(form.madeOn, created.aging_days)
    if (!priceEdited.value) form.price = ''
    newType.value = undefined
  } catch (e) {
    const message = (e as Error).message
    toast.add({
      color: 'error',
      title: 'Could not add cheese',
      description: message.includes('duplicate') ? 'That cheese is already in the list.' : message,
    })
  }
}

async function submit() {
  if (!form.typeId) return toast.add({ color: 'error', title: 'Pick the cheese' })
  if (form.readyOn < form.madeOn)
    return toast.add({ color: 'error', title: 'Ready date can’t be before the day it was made' })
  const gallons = parseGallons(form.gallons)
  if (!gallons.ok) return toast.add({ color: 'error', title: gallons.message })
  const price = parseMoney(form.price)
  if (price === 'invalid' || (price !== null && price > 100000))
    return toast.add({ color: 'error', title: 'Price must be between $0.01 and $1,000 an ounce' })
  const weight = parseOunces(form.weight)
  if (!weight.ok) return toast.add({ color: 'error', title: weight.message })
  try {
    await saveMake.mutateAsync({
      id: props.make?.id,
      values: {
        cheese_type_id: form.typeId,
        made_on: form.madeOn,
        ready_on: form.readyOn,
        milk_gallons: gallons.value,
        milk_treatment: form.treatment ?? null,
        price_per_oz_cents: price,
        weight_oz: weight.value,
        notes: form.notes.trim() || null,
        finished_on: form.finished ? (props.make?.finished_on ?? todayISO()) : null,
      },
    })
    open.value = false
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
  <UModal v-model:open="open" :title="make ? 'Edit make' : 'New make'">
    <template #body>
      <form id="make-form" class="space-y-3" @submit.prevent="submit">
        <UFormField label="Cheese" required>
          <UInputMenu
            v-model="form.typeId"
            :items="typeItems"
            value-key="value"
            placeholder="Pick or type a new one…"
            create-item
            open-on-click
            class="w-full"
            @create="onCreate"
          />
        </UFormField>
        <div v-if="newType" class="rounded-md border border-default p-3 space-y-2">
          <p class="text-sm">
            Add <strong>{{ newType.name }}</strong> to your cheeses
          </p>
          <div class="flex items-end gap-2">
            <UFormField label="Usually ages (days)" class="flex-1">
              <UInputNumber v-model="newType.days" :min="0" :max="1095" class="w-full" />
            </UFormField>
            <UButton :loading="saveType.isPending.value" @click="addType">Add</UButton>
            <UButton color="neutral" variant="ghost" @click="newType = undefined">Cancel</UButton>
          </div>
          <p class="text-xs text-muted">0 for fresh cheese, ready the day it’s made.</p>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <UFormField label="Made" required>
            <UInput v-model="form.madeOn" type="date" required class="w-full" />
          </UFormField>
          <UFormField label="Ready" required :hint="type && !readyEdited ? agingLabel(type.aging_days) : undefined">
            <UInput
              v-model="form.readyOn"
              type="date"
              :min="form.madeOn"
              required
              class="w-full"
              @update:model-value="readyEdited = true"
            />
          </UFormField>
          <UFormField label="Milk used" hint="Optional">
            <UInput v-model="form.gallons" inputmode="decimal" class="w-full">
              <template #trailing><span class="text-xs text-muted">gal</span></template>
            </UInput>
          </UFormField>
          <UFormField label="Milk" hint="Optional">
            <URadioGroup v-model="form.treatment" :items="treatmentItems" orientation="horizontal" class="pt-1.5" />
          </UFormField>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <UFormField
            label="Price"
            :hint="
              type?.price_per_oz_cents && form.price === priceText(type.price_per_oz_cents)
                ? `${type.name}’s`
                : 'Optional'
            "
          >
            <UInput
              v-model="form.price"
              inputmode="decimal"
              placeholder="0.00"
              class="w-full"
              aria-label="Price per ounce"
              @update:model-value="priceEdited = true"
            >
              <template #leading><span class="text-sm text-muted">$</span></template>
              <template #trailing><span class="text-xs text-muted">/oz</span></template>
            </UInput>
          </UFormField>
          <UFormField label="Weight" hint="Optional">
            <UInput
              v-model="form.weight"
              inputmode="decimal"
              :placeholder="estimate ? `≈ ${estimate}` : ''"
              class="w-full"
              aria-label="Weight in ounces"
            >
              <template #trailing><span class="text-xs text-muted">oz</span></template>
            </UInput>
          </UFormField>
          <p v-if="estimate && !form.weight" class="col-span-2 -mt-1 text-xs text-muted">
            About {{ weightLabel(estimate) }} from {{ +Number(form.gallons).toFixed(2) }} gal at
            {{ +Number(type!.yield_pct).toFixed(1) }}% yield. Weigh it to replace the estimate.
          </p>
        </div>
        <NotesField v-model="form.notes" />
        <UCheckbox
          v-if="make"
          v-model="form.finished"
          :label="
            make.finished_on ? `Finished ${formatDate(make.finished_on)}` : 'Finished: all eaten, sold or given away'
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
        <UButton type="submit" form="make-form" :loading="saveMake.isPending.value">Save</UButton>
      </div>
    </template>
  </UModal>
</template>
