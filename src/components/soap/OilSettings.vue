<script setup lang="ts">
import { computed } from 'vue'
import type { DropdownMenuItem } from '@nuxt/ui'
import { useToast } from '@nuxt/ui/composables'
import { useSoapMutations } from '@/composables/useSoap'
import { oilSummary, type SoapOil } from '@/lib/soap'

// One oil in the farm's list: its name and settings. Owners get a menu to edit or hide it.
const props = defineProps<{ oil: SoapOil; editable: boolean }>()
const emit = defineEmits<{ edit: [] }>()
const toast = useToast()
const { saveOil } = useSoapMutations()

function toggleHidden() {
  saveOil.mutate(
    { id: props.oil.id, values: { name: props.oil.name, hidden: !props.oil.hidden } },
    { onError: (e) => toast.add({ color: 'error', title: 'Could not save', description: e.message }) },
  )
}

const menu = computed<DropdownMenuItem[]>(() => [
  { label: 'Edit', icon: 'i-lucide-pencil', onSelect: () => emit('edit') },
  props.oil.hidden
    ? { label: 'Restore', icon: 'i-lucide-eye', onSelect: toggleHidden }
    : { label: 'Hide', icon: 'i-lucide-eye-off', onSelect: toggleHidden },
])
</script>

<template>
  <div class="flex items-center gap-2" :class="oil.hidden ? 'opacity-60' : ''">
    <div class="flex-1 min-w-0">
      <p class="font-medium">
        {{ oil.name }}<span v-if="oil.hidden" class="text-xs text-muted font-normal"> · Hidden</span>
      </p>
      <p class="text-xs text-muted tabular-nums">{{ oilSummary(oil) }}</p>
    </div>
    <UDropdownMenu v-if="editable" :items="menu">
      <UButton color="neutral" variant="ghost" icon="i-lucide-ellipsis-vertical" :aria-label="`More for ${oil.name}`" />
    </UDropdownMenu>
  </div>
</template>
