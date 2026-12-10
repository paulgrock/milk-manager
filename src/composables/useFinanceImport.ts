import { computed } from 'vue'
import { useMutation, useQuery } from '@tanstack/vue-query'
import { refreshQueries } from '@/lib/queryClient'
import { supabase, unwrap } from '@/lib/supabase'
import { choiceKey, type CategoryChoices, type ImportRow, type Snapshot } from '@/lib/financeImport'
import type { FinanceKind } from '@/lib/finances'
import { financesKey } from './useFinances'
import { useHerd } from './useHerd'

const importsKey = (herdId: string) => ['finance-imports', herdId] as const

/** The herd's Money Manager imports and remembered category choices. Owners only. */
export function useFinanceImports() {
  const { herdId, isOwner } = useHerd()
  const query = useQuery({
    queryKey: computed(() => importsKey(herdId.value)),
    queryFn: async () => {
      const [imports, choices] = await Promise.all([
        supabase
          .from('finance_imports')
          .select('feed, version, changed_at, imported_at')
          .eq('herd_id', herdId.value)
          .order('imported_at', { ascending: false }),
        supabase
          .from('finance_import_categories')
          .select('feed, source_category, kind, category')
          .eq('herd_id', herdId.value),
      ])
      return { imports: unwrap(imports), choices: unwrap(choices) }
    },
    enabled: computed(() => !!herdId.value && isOwner.value),
  })

  const imports = computed(() => query.data.value?.imports ?? [])
  /** The highest version imported from each feed. */
  const lastVersions = computed(() => {
    const m = new Map<string, number>()
    for (const i of imports.value) m.set(i.feed, Math.max(m.get(i.feed) ?? 0, i.version))
    return m
  })
  const latest = computed(() => imports.value[0])
  const choicesFor = (feed: string): CategoryChoices =>
    new Map(
      (query.data.value?.choices ?? [])
        .filter((c) => c.feed === feed)
        .map((c) => [choiceKey(c.source_category, c.kind), c.category]),
    )
  return { query, lastVersions, latest, choicesFor }
}

export interface ImportRequest {
  snapshot: Snapshot
  rows: ImportRow[]
  remove: string[]
  choices: { source_category: string; kind: FinanceKind; category: string }[]
}

export function useImportFinances() {
  const { herdId } = useHerd()
  return useMutation({
    mutationFn: async ({ snapshot, rows, remove, choices }: ImportRequest) =>
      unwrap(
        await supabase.rpc('import_finance_snapshot', {
          p_herd_id: herdId.value,
          p_feed: snapshot.feed,
          p_version: snapshot.version,
          p_changed_at: snapshot.changed_at,
          p_rows: rows as never,
          p_remove: remove,
          p_categories: choices as never,
        }),
      ),
    onSuccess: () => Promise.all([refreshQueries(financesKey(herdId.value)), refreshQueries(importsKey(herdId.value))]),
  })
}
