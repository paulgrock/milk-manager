<script setup lang="ts">
import { computed, reactive, watch } from 'vue'
import { useToast } from '@nuxt/ui/composables'
import { useHerd } from '@/composables/useHerd'
import { useSoapData, useSoapMutations } from '@/composables/useSoap'
import { parseMoney } from '@/lib/finances'
import { parsePercent, type SoapOil } from '@/lib/soap'

// Adds an oil, or edits one: its name, SAP value, the most of a batch it should be, and its price.
// Anyone adds an oil; only owners edit one or set a SAP value.
const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{ oil?: SoapOil | null }>()

const toast = useToast()
const { isOwner } = useHerd()
const { data } = useSoapData()
const { saveOil } = useSoapMutations()

const form = reactive({ name: '', sap: '', maxPct: '', note: '', price: '' })
const num = (n: number | null | undefined) => (n != null ? String(Number(n)) : '')

watch(open, (isOpen) => {
  if (!isOpen) return
  const o = props.oil
  Object.assign(form, {
    name: o?.name ?? '',
    sap: o?.sap_naoh != null ? Number(o.sap_naoh).toFixed(4) : '',
    maxPct: num(o?.max_pct),
    note: o?.limit_note ?? '',
    price: o?.price_per_oz_cents ? (o.price_per_oz_cents / 100).toFixed(2) : '',
  })
})

const title = computed(() => (props.oil ? `Edit ${props.oil.name}` : 'Add an oil'))

const fail = (title: string) => toast.add({ color: 'error', title })

async function save() {
  const name = form.name.trim()
  if (!name) return fail('The oil needs a name')

  const sapText = form.sap.trim().replace(',', '.')
  const sap = sapText ? Math.round(Number(sapText) * 10000) / 10000 : null
  if (sap !== null && (!/^\d*\.?\d+$/.test(sapText) || sap <= 0 || sap >= 1))
    return fail('SAP value must be between 0 and 1, such as 0.1300')

  const maxPct = form.maxPct.trim() ? parsePercent(form.maxPct, 1, 100) : null
  if (form.maxPct.trim() && maxPct == null) return fail('Max must be between 1% and 100%')

  const price = parseMoney(form.price)
  if (price === 'invalid' || (price !== null && price > 100000)) return fail('Price must be an amount, such as 0.40')

  const values = {
    name,
    max_pct: maxPct,
    limit_note: form.note.trim() || null,
    price_per_oz_cents: price,
    ...(isOwner.value ? { sap_naoh: sap } : {}),
  }
  try {
    if (props.oil) await saveOil.mutateAsync({ id: props.oil.id, values })
    else await saveOil.mutateAsync({ values: { ...values, sort_order: data.value.oils.length + 1 } })
    open.value = false
  } catch (e) {
    const message = (e as Error).message
    toast.add({
      color: 'error',
      title: 'Could not save',
      description: message.includes('duplicate') ? 'That oil is already in the list.' : message,
    })
  }
}
</script>

<template>
  <UModal v-model:open="open" :title="title">
    <template #body>
      <form id="soap-oil-form" class="space-y-4" @submit.prevent="save">
        <UFormField label="Name" required>
          <UInput v-model="form.name" maxlength="60" placeholder="Lard, avocado oil…" class="w-full" />
        </UFormField>
        <UFormField
          v-if="isOwner"
          label="SAP value"
          help="Ounces of sodium hydroxide per ounce of oil. The lye check uses it."
        >
          <UInput v-model="form.sap" inputmode="decimal" placeholder="0.1300" class="w-32" />
        </UFormField>
        <p v-else class="text-sm text-muted">An owner adds the SAP value.</p>
        <div class="grid grid-cols-2 gap-3">
          <UFormField label="Max of a batch">
            <UInput v-model="form.maxPct" inputmode="decimal" placeholder="No limit" class="w-full">
              <template #trailing><span class="text-xs text-muted">%</span></template>
            </UInput>
          </UFormField>
          <UFormField label="Price">
            <UInput v-model="form.price" inputmode="decimal" placeholder="0.00" class="w-full">
              <template #leading><span class="text-sm text-muted">$</span></template>
              <template #trailing><span class="text-xs text-muted">/oz</span></template>
            </UInput>
          </UFormField>
        </div>
        <UFormField label="Why the max" hint="Optional" help="Shown with the warning when a recipe goes over.">
          <UInput v-model="form.note" maxlength="120" placeholder="More can crack the bars" class="w-full" />
        </UFormField>
      </form>
    </template>
    <template #footer>
      <div class="flex gap-2 w-full">
        <UButton class="ms-auto" color="neutral" variant="ghost" @click="open = false">Cancel</UButton>
        <UButton type="submit" form="soap-oil-form" :loading="saveOil.isPending.value">Save</UButton>
      </div>
    </template>
  </UModal>
</template>
