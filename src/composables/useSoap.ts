import { computed } from 'vue'
import { useMutation, useQuery } from '@tanstack/vue-query'
import { refreshQueries } from '@/lib/queryClient'
import { fetchAll, supabase, unwrap } from '@/lib/supabase'
import type { SoapMake, SoapOil, SoapRecipe } from '@/lib/soap'
import type { Database } from '@/lib/database.types'
import { useHerd } from './useHerd'

type Tables = Database['public']['Tables']
export type SoapMakeValues = Omit<Tables['soap_makes']['Insert'], 'herd_id'>
export type SoapRecipeValues = Omit<Tables['soap_recipes']['Insert'], 'herd_id'>
export type SoapOilValues = Omit<Tables['soap_oils']['Insert'], 'herd_id'>

export const soapKey = (herdId: string) => ['soap', herdId] as const

export type SoapData = { oils: SoapOil[]; recipes: SoapRecipe[]; makes: SoapMake[] }
const empty: SoapData = { oils: [], recipes: [], makes: [] }

const byName = (a: { name: string }, b: { name: string }) =>
  a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })

export function useSoapData() {
  const { herdId, herd } = useHerd()
  const query = useQuery({
    queryKey: computed(() => soapKey(herdId.value)),
    queryFn: async (): Promise<SoapData> => {
      const [oils, recipes, makes] = await Promise.all([
        fetchAll<SoapOil>((from, to) =>
          supabase.from('soap_oils').select('*').eq('herd_id', herdId.value).order('id').range(from, to),
        ),
        fetchAll<SoapRecipe>((from, to) =>
          supabase.from('soap_recipes').select('*').eq('herd_id', herdId.value).order('id').range(from, to),
        ),
        fetchAll<SoapMake>((from, to) =>
          supabase.from('soap_makes').select('*').eq('herd_id', herdId.value).order('id').range(from, to),
        ),
      ])
      oils.sort((a, b) => a.sort_order - b.sort_order || byName(a, b))
      recipes.sort(byName)
      makes.sort((a, b) => b.made_on.localeCompare(a.made_on) || b.created_at.localeCompare(a.created_at))
      return { oils, recipes, makes }
    },
    enabled: computed(() => !!herdId.value),
  })
  return {
    query,
    data: computed(() => query.data.value ?? empty),
    /** The farm's lye purity, as a percent. */
    lyePurity: computed(() => Number(herd.value?.lye_purity_pct ?? 97)),
  }
}

/** Oils, recipes, makes and the lye purity: saved online. */
export function useSoapMutations() {
  const { herdId, refreshMemberships } = useHerd()
  const onSuccess = () => refreshQueries(soapKey(herdId.value))

  const saveMake = useMutation({
    mutationFn: async ({ id, values }: { id?: string; values: SoapMakeValues }): Promise<SoapMake> => {
      if (id) return unwrap(await supabase.from('soap_makes').update(values).eq('id', id).select().single())
      return unwrap(
        await supabase
          .from('soap_makes')
          .insert({ ...values, herd_id: herdId.value })
          .select()
          .single(),
      )
    },
    onSuccess,
  })
  const removeMake = useMutation({
    mutationFn: async (id: string) => unwrap(await supabase.from('soap_makes').delete().eq('id', id)),
    onSuccess,
  })
  const saveRecipe = useMutation({
    mutationFn: async ({ id, values }: { id?: string; values: SoapRecipeValues }): Promise<SoapRecipe> => {
      if (id) return unwrap(await supabase.from('soap_recipes').update(values).eq('id', id).select().single())
      return unwrap(
        await supabase
          .from('soap_recipes')
          .insert({ ...values, herd_id: herdId.value })
          .select()
          .single(),
      )
    },
    onSuccess,
  })
  const removeRecipe = useMutation({
    mutationFn: async (id: string) => unwrap(await supabase.from('soap_recipes').delete().eq('id', id)),
    onSuccess,
  })
  const saveOil = useMutation({
    mutationFn: async ({ id, values }: { id?: string; values: SoapOilValues }): Promise<SoapOil> => {
      if (id) return unwrap(await supabase.from('soap_oils').update(values).eq('id', id).select().single())
      return unwrap(
        await supabase
          .from('soap_oils')
          .insert({ ...values, herd_id: herdId.value })
          .select()
          .single(),
      )
    },
    onSuccess,
  })
  const saveLyePurity = useMutation({
    mutationFn: async (pct: number) =>
      unwrap(await supabase.from('herds').update({ lye_purity_pct: pct }).eq('id', herdId.value)),
    onSuccess: () => refreshMemberships(),
  })

  return { saveMake, removeMake, saveRecipe, removeRecipe, saveOil, saveLyePurity }
}
