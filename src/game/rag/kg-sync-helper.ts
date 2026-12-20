export interface ActiveWorldWeightView {
  maxWorlds: number;
  active: ArrayLike<number>;
  worlds: ArrayLike<{ docWeights: ArrayLike<number> } | null | undefined>;
}

export interface StaleDocReconciliationPlan {
  unbindIds: Array<{ docKey: string; docId: number }>;
  purgeDocs: Array<{ docKey: string; docId: number }>;
}

const ACTIVE_WEIGHT_EPS = 1e-10;

export function buildKnowledgeGraphDocKey(
  entity: string,
  fact: string,
  hashFn: (value: string) => string
): string {
  return `kg_${entity}_${hashFn(String(fact))}`;
}

export function isDocActiveInOtherWorld(
  docId: number,
  multiWorld: ActiveWorldWeightView | null | undefined,
  currentSlot: number
): boolean {
  if (!multiWorld) return false;
  for (let w = 0; w < multiWorld.maxWorlds; w++) {
    if (w === currentSlot || !multiWorld.active[w]) continue;
    const world = multiWorld.worlds[w];
    if (world && (world.docWeights[docId] ?? 0) > ACTIVE_WEIGHT_EPS) {
      return true;
    }
  }
  return false;
}

/**
 * Computes which prefixed documents (`kg_*` or `static_*`) are no longer present
 * in the active key set and splits them into:
 * - `unbindIds`: still live in the target world slot, so zero their hologram weight.
 * - `purgeDocs`: not live in any OTHER active world slot, so delete from BaseIndexer,
 *   ChunkStore, docFHRR, docIdMap, docKeyMap, and CSR to prevent stale BM25/Hybrid hits.
 */
export function planStaleDocReconciliation(
  docIdMap: ReadonlyMap<string, number>,
  prefix: string,
  activeKeys: ReadonlySet<string>,
  multiWorld: ActiveWorldWeightView | null | undefined,
  targetSlot: number
): StaleDocReconciliationPlan {
  const unbindIds: Array<{ docKey: string; docId: number }> = [];
  const purgeDocs: Array<{ docKey: string; docId: number }> = [];
  const targetWorld = multiWorld?.worlds[targetSlot];

  for (const [docKey, docId] of docIdMap.entries()) {
    if (!docKey.startsWith(prefix) || activeKeys.has(docKey)) continue;

    if (targetWorld && (targetWorld.docWeights[docId] ?? 0) > ACTIVE_WEIGHT_EPS) {
      unbindIds.push({ docKey, docId });
    }

    if (!isDocActiveInOtherWorld(docId, multiWorld, targetSlot)) {
      purgeDocs.push({ docKey, docId });
    }
  }

  return { unbindIds, purgeDocs };
}

/**
 * Filters the preset lorebook database so only entries explicitly activated for the
 * current story (`activeLoreKeys`) and not overridden in `knowledgeGraph` are indexed
 * as `static_*` RAG documents. Prevents unrelated preset stories from leaking into
 * custom stories.
 */
export function selectScopedPresetLorebookEntries(
  lorebook: Record<string, string> | null | undefined,
  activeLoreKeys?: readonly string[] | null,
  knowledgeGraph?: Record<string, unknown> | null
): Array<[string, string]> {
  if (!lorebook || typeof lorebook !== 'object') return [];
  if (!Array.isArray(activeLoreKeys) || activeLoreKeys.length === 0) return [];

  const activeSet = new Set<string>();
  for (const key of activeLoreKeys) {
    if (typeof key === 'string') {
      const normalized = key.trim().toLowerCase();
      if (normalized.length > 0) activeSet.add(normalized);
    }
  }
  if (activeSet.size === 0) return [];

  const kgEntitiesLower = new Set<string>();
  if (knowledgeGraph && typeof knowledgeGraph === 'object') {
    for (const [entity, facts] of Object.entries(knowledgeGraph)) {
      if (Array.isArray(facts) && facts.length > 0) {
        kgEntitiesLower.add(entity.trim().toLowerCase());
      }
    }
  }

  const out: Array<[string, string]> = [];
  for (const [key, value] of Object.entries(lorebook)) {
    const normalized = key.trim().toLowerCase();
    if (!normalized || !activeSet.has(normalized)) continue;
    if (kgEntitiesLower.has(normalized)) continue;
    if (typeof value !== 'string' || value.trim().length === 0) continue;
    out.push([key, value]);
  }
  return out;
}
