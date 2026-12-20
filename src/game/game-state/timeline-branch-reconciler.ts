import type {
  TimelineAncestorSnapshot,
  TimelineBranchSnapshot
} from '../game-state.types';
import { countInventoryItems } from './mc-progression-reducer';

export function cloneDeep<T>(obj: T): T {
  if (obj === undefined || obj === null) return obj;
  return JSON.parse(JSON.stringify(obj));
}

export function buildForkedBranchSnapshot(
  sourceSnap: TimelineBranchSnapshot,
  branchId: string,
  parentId: string,
  forkTurn: number,
  branchName: string
): TimelineBranchSnapshot {
  const ancestor: TimelineAncestorSnapshot = {
    chronicleLength: sourceSnap.chronicle.length,
    mcState: cloneDeep(sourceSnap.mcState),
    npcStates: cloneDeep(sourceSnap.npcStates),
    npcSchedules: cloneDeep(sourceSnap.npcSchedules || {}),
    factions: cloneDeep(sourceSnap.factions),
    knowledgeGraph: cloneDeep(sourceSnap.knowledgeGraph),
    knowledgeWeights: cloneDeep(sourceSnap.knowledgeWeights || {}),
    quests: cloneDeep(sourceSnap.quests)
  };

  return {
    ...sourceSnap,
    knowledgeWeights: cloneDeep(sourceSnap.knowledgeWeights || {}),
    logs: [
      ...(sourceSnap.logs || []),
      `[Timeline] Garis waktu "${branchName}" (${branchId}) dicabangkan dari "${parentId}" pada Giliran ${forkTurn}.`
    ],
    forkTurn,
    parentTimelineId: parentId,
    ancestorSnapshot: ancestor
  };
}

export function reconcileThreeWayBranchMerge(
  branchSnap: TimelineBranchSnapshot | undefined,
  baseTargetSnap: TimelineBranchSnapshot,
  branchId: string,
  targetId: string,
  trunkPriority: boolean,
  mergeResult?: { autoResolved?: number; flaggedForLLM?: number; finalCoherence?: number }
): TimelineBranchSnapshot {
  const targetSnap = cloneDeep(baseTargetSnap);
  if (!targetSnap.knowledgeWeights) {
    targetSnap.knowledgeWeights = {};
  }

  if (branchSnap) {
    const ancestor = branchSnap.ancestorSnapshot;
    const forkLen = ancestor?.chronicleLength ?? 0;

    // 1. Reconcile Chronicle: preserve shared prefix (including nested forks merged to trunk) and append branch episodes without duplicating already-merged turns
    const turnSignature = (entry: TimelineBranchSnapshot['chronicle'][number]) =>
      JSON.stringify({
        narrative: entry?.narrative ?? '',
        blocks: entry?.narrative_blocks ?? null,
        time: entry?.mc_state?.time ?? null,
        day: entry?.mc_state?.day ?? null
      });
    let sliceStart = 0;
    const maxShared = Math.min(forkLen, targetSnap.chronicle.length, branchSnap.chronicle.length);
    while (
      sliceStart < maxShared &&
      turnSignature(targetSnap.chronicle[sliceStart]!) === turnSignature(branchSnap.chronicle[sliceStart]!)
    ) {
      sliceStart++;
    }
    const mergedCounts = new Map<string, number>();
    for (const existing of targetSnap.chronicle.slice(sliceStart)) {
      const sig = turnSignature(existing);
      mergedCounts.set(sig, (mergedCounts.get(sig) ?? 0) + 1);
    }
    const branchNewEntries = branchSnap.chronicle.slice(sliceStart);
    for (const entry of branchNewEntries) {
      const sig = turnSignature(entry);
      const alreadyCount = mergedCounts.get(sig) ?? 0;
      if (alreadyCount > 0) {
        mergedCounts.set(sig, alreadyCount - 1);
        continue;
      }
      const clonedEntry = cloneDeep(entry);
      targetSnap.chronicle.push(clonedEntry);
    }

    // 2. Reconcile Knowledge Graph & Priority Weights (3-way union + branch unbind/edit pruning + weight reconciliation)
    const ancestorKg = ancestor?.knowledgeGraph || {};
    const branchKg = branchSnap.knowledgeGraph || {};

    for (const [entity, aFacts] of Object.entries(ancestorKg)) {
      if (!Array.isArray(aFacts) || !targetSnap.knowledgeGraph[entity]) continue;
      const bFactSet = new Set(branchKg[entity] || []);
      targetSnap.knowledgeGraph[entity] = targetSnap.knowledgeGraph[entity]!.filter(f => {
        const wasInAncestor = aFacts.includes(f);
        const removedInBranch = wasInAncestor && !bFactSet.has(f);
        if (!removedInBranch) return true;
        const wKey = `${entity}::${f}`;
        const aW = ancestor?.knowledgeWeights?.[wKey] ?? 1.0;
        const tW = targetSnap.knowledgeWeights?.[wKey] ?? aW;
        const targetModifiedWeight = tW !== aW;
        if (!targetModifiedWeight || !trunkPriority) {
          if (targetSnap.knowledgeWeights) delete targetSnap.knowledgeWeights[wKey];
          return false;
        }
        return true;
      });
      if (targetSnap.knowledgeGraph[entity]!.length === 0) {
        delete targetSnap.knowledgeGraph[entity];
      }
    }

    for (const [entity, facts] of Object.entries(branchKg)) {
      if (!targetSnap.knowledgeGraph[entity]) {
        targetSnap.knowledgeGraph[entity] = [];
      }
      const existingFacts = new Set(targetSnap.knowledgeGraph[entity]);
      for (const f of facts) {
        if (!existingFacts.has(f)) {
          targetSnap.knowledgeGraph[entity]!.push(f);
          existingFacts.add(f);
        }
      }
    }
    for (const [wKey, bWeight] of Object.entries(branchSnap.knowledgeWeights || {})) {
      const [entity, ...factParts] = wKey.split('::');
      const factStr = factParts.join('::');
      if (entity && factStr && !targetSnap.knowledgeGraph[entity]?.includes(factStr)) {
        continue;
      }
      const tWeight = targetSnap.knowledgeWeights[wKey];
      const aWeight = ancestor?.knowledgeWeights?.[wKey];
      if (tWeight === undefined) {
        targetSnap.knowledgeWeights[wKey] = bWeight;
      } else {
        const targetUnchanged = aWeight !== undefined && tWeight === aWeight;
        if (targetUnchanged || !trunkPriority || bWeight > tWeight) {
          targetSnap.knowledgeWeights[wKey] = bWeight;
        }
      }
    }

    // 3. Reconcile Quests (3-way diff against ancestor)
    for (const [qId, bQuest] of Object.entries(branchSnap.quests || {})) {
      const tQuest = targetSnap.quests[qId];
      const aQuest = ancestor?.quests?.[qId];
      if (!tQuest) {
        targetSnap.quests[qId] = cloneDeep(bQuest);
      } else {
        const targetUnchanged = aQuest && JSON.stringify(tQuest) === JSON.stringify(aQuest);
        if (targetUnchanged || !trunkPriority || bQuest.status === 'completed') {
          targetSnap.quests[qId] = cloneDeep(bQuest);
        }
      }
    }

    // 4. Reconcile NPC States, Schedules & Factions (3-way diff + reputation delta)
    if (!targetSnap.npcSchedules) {
      targetSnap.npcSchedules = {};
    }
    for (const [npcKey, bNpc] of Object.entries(branchSnap.npcStates || {})) {
      const tNpc = targetSnap.npcStates[npcKey];
      const aNpc = ancestor?.npcStates?.[npcKey];
      if (!tNpc) {
        targetSnap.npcStates[npcKey] = cloneDeep(bNpc);
      } else {
        const targetUnchanged = aNpc && JSON.stringify(tNpc) === JSON.stringify(aNpc);
        if (targetUnchanged || !trunkPriority) {
          targetSnap.npcStates[npcKey] = cloneDeep(bNpc);
        }
      }
    }
    for (const [schedKey, bSched] of Object.entries(branchSnap.npcSchedules || {})) {
      if (!targetSnap.npcSchedules[schedKey] || !trunkPriority) {
        targetSnap.npcSchedules[schedKey] = cloneDeep(bSched);
      }
    }

    for (const [fKey, bFac] of Object.entries(branchSnap.factions || {})) {
      const tFac = targetSnap.factions[fKey];
      const aFac = ancestor?.factions?.[fKey];
      if (!tFac) {
        targetSnap.factions[fKey] = cloneDeep(bFac);
      } else if (aFac) {
        const deltaBranch = (bFac.reputation ?? 0) - (aFac.reputation ?? 0);
        const deltaTarget = (tFac.reputation ?? 0) - (aFac.reputation ?? 0);
        if (deltaBranch !== 0 && deltaTarget === 0) {
          tFac.reputation = Math.max(-100, Math.min(100, (tFac.reputation ?? 0) + deltaBranch));
        } else if (deltaBranch !== 0 && deltaTarget !== 0) {
          tFac.reputation = trunkPriority
            ? Math.max(-100, Math.min(100, tFac.reputation ?? 0))
            : Math.max(-100, Math.min(100, (aFac.reputation ?? 0) + deltaTarget + deltaBranch));
        }
      } else if (!trunkPriority) {
        targetSnap.factions[fKey] = cloneDeep(bFac);
      }
    }

    // 5. Reconcile MC State (Count-aware Inventory multiset delta, Trust deltas, Level/EXP progression)
    const ancestorCounts = countInventoryItems(ancestor?.mcState?.inventory || []);
    const branchCounts = countInventoryItems(branchSnap.mcState.inventory || []);
    const nextInv = [...(targetSnap.mcState.inventory || [])];
    const targetCounts = countInventoryItems(nextInv);

    for (const [item, bCount] of branchCounts.entries()) {
      const aCount = ancestorCounts.get(item) ?? 0;
      const tCount = targetCounts.get(item) ?? 0;
      const branchAdded = bCount - aCount;
      if (branchAdded > 0) {
        const targetAdded = tCount - aCount;
        const toAdd =
          targetAdded <= 0
            ? branchAdded
            : trunkPriority
              ? Math.max(0, branchAdded - targetAdded)
              : branchAdded;
        for (let i = 0; i < toAdd; i++) {
          nextInv.push(item);
        }
      }
    }
    for (const [item, aCount] of ancestorCounts.entries()) {
      const bCount = branchCounts.get(item) ?? 0;
      const branchRemoved = aCount - bCount;
      if (branchRemoved > 0) {
        const tCount = targetCounts.get(item) ?? 0;
        if (tCount === aCount || !trunkPriority) {
          let leftToRemove = branchRemoved;
          for (let i = nextInv.length - 1; i >= 0 && leftToRemove > 0; i--) {
            if (nextInv[i] === item) {
              nextInv.splice(i, 1);
              leftToRemove--;
            }
          }
        }
      }
    }
    targetSnap.mcState.inventory = nextInv;

    const branchTrust = branchSnap.mcState.trust || {};
    const ancestorTrust = ancestor?.mcState?.trust || {};
    const targetTrust = { ...(targetSnap.mcState.trust || {}) };
    for (const [k, bVal] of Object.entries(branchTrust)) {
      const bParsed = Number(bVal);
      const bNum = Number.isFinite(bParsed) ? bParsed : 0;
      const aRaw = ancestorTrust[k];
      const hasAncestor = aRaw !== undefined;
      const aParsed = hasAncestor ? Number(aRaw) : bNum;
      const aNum = Number.isFinite(aParsed) ? aParsed : bNum;
      const tRaw = targetTrust[k];
      const hasTarget = tRaw !== undefined;
      const tParsed = hasTarget ? Number(tRaw) : aNum;
      const tNum = Number.isFinite(tParsed) ? tParsed : aNum;
      const delta = bNum - aNum;
      if (delta !== 0) {
        if (tNum === aNum || !trunkPriority) {
          targetTrust[k] = Math.max(0, Math.min(100, tNum + delta));
        }
      } else if (!hasTarget || (!hasAncestor && !trunkPriority)) {
        targetTrust[k] = bNum;
      }
    }
    targetSnap.mcState.trust = targetTrust;

    if ((branchSnap.mcState.level ?? 1) > (targetSnap.mcState.level ?? 1)) {
      targetSnap.mcState.level = branchSnap.mcState.level;
      targetSnap.mcState.exp = branchSnap.mcState.exp;
      targetSnap.mcState.maxExp = branchSnap.mcState.maxExp;
    }
    if (!trunkPriority && branchSnap.storySummary) {
      targetSnap.storySummary = branchSnap.storySummary;
    }
  }

  const existingAudits = new Set((targetSnap.guardAudits || []).map((a) => a.id));
  const mergedAudits = [...(targetSnap.guardAudits || [])];
  for (const audit of branchSnap?.guardAudits || []) {
    if (audit?.id && !existingAudits.has(audit.id)) {
      existingAudits.add(audit.id);
      mergedAudits.push(cloneDeep(audit));
    }
  }
  targetSnap.guardAudits = mergedAudits.slice(-50);

  const cohPct = (((mergeResult?.finalCoherence ?? 1) * 100)).toFixed(1);
  targetSnap.logs = [
    ...(targetSnap.logs || []),
    `[3-Way Merge] Cabang "${branchId}" direkonsiliasi ke "${targetId}" (${mergeResult?.autoResolved ?? 0} otomatis, ${mergeResult?.flaggedForLLM ?? 0} konflik, koherensi ${cohPct}%).`
  ];

  return targetSnap;
}
