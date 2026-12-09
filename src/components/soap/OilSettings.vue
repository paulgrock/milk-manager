<script setup lang="ts">
import { useToast } from '@nuxt/ui/composables'
import { useSoapMutations } from '@/composables/useSoap'
import type { SoapOil } from '@/lib/soap'

// An owner's controls for one oil: name, SAP value, where the value came from, and hiding.
const props = defineProps<{ oil: SoapOil }>()
const toast = useToast()
const { saveOil } = useSoapMutations()

function update(values: Partial<Pick<SoapOil, 'name' | 'sap_naoh' | 'sap_source' | 'hidden'>>) {
  if (values.name !== undefined && !values.name.trim()) return
  saveOil.mutate(
    { id: props.oil.id, values: { name: props.oil.name, ...values } },
    { onError: (e) => toast.add({ color: 'error', title: 'Could not save', description: e.message }) },
  )
}

const sapText = (sap: number | null) => (sap != null ? Number(sap).toFixed(4) : '')

function updateSap(e: Event) {
  const input = e.target as HTMLInputElement
  const t = input.value.trim().replace(',', '.')
  const sap = t ? Math.round(Number(t) * 10000) / 10000 : null
  if (sap !== null && (!/^\d*\.?\d+$/.test(t) || sap <= 0 || sap >= 1)) {
    toast.add({ color: 'error', title: 'SAP value must be between 0 and 1, such as 0.1300' })
    input.value = sapText(props.oil.sap_naoh)
    return
  }
  if (sap === (props.oil.sap_naoh != null ? Number(props.oil.sap_naoh) : null)) return
  update({ sap_naoh: sap })
}
</script>

<template>
  <div class="flex flex-wrap items-center gap-x-3 gap-y-2" :class="oil.hidden ? 'opacity-60' : ''">
    <UInput
      :model-value="oil.name"
      maxlength="60"
      class="flex-1 min-w-40"
      :aria-label="`${oil.name} name`"
      @change="(e: Event) => update({ name: (e.target as HTMLInputElement).value })"
    />
    <UButton
      size="xs"
      color="neutral"
      variant="ghost"
      class="w-16 justify-center sm:order-last"
      @click="update({ hidden: !oil.hidden })"
    >
      {{ oil.hidden ? 'Restore' : 'Hide' }}
    </UButton>
    <div class="flex items-center gap-2 w-full sm:w-auto">
      <UInput
        :model-value="sapText(oil.sap_naoh)"
        inputmode="decimal"
        placeholder="—"
        class="w-24 shrink-0"
        :aria-label="`${oil.name} SAP value`"
        @change="updateSap"
      />
      <UInput
        :model-value="oil.sap_source ?? ''"
        maxlength="200"
        placeholder="Where it’s from"
        class="flex-1 min-w-0 sm:w-56"
        :aria-label="`${oil.name} SAP source`"
        @change="(e: Event) => update({ sap_source: (e.target as HTMLInputElement).value.trim() || null })"
      />
    </div>
  </div>
</template>
