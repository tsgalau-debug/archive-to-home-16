import type {
  ChronicleEntry,
  NarrativeBlock,
  NpcState
} from '../game-state.types';
import {
  getWeekdayName,
  type TemporalChronicleEvent,
} from './temporal-speech-guard';
import {
  containsWordBoundaryToken,
  normalizeEntityName,
} from './epistemic-scene-guard.shared';

export { containsWordBoundaryToken, normalizeEntityName };

export interface PrivateChronicleEvent {
  turnIndex: number;
  summary: string;
  location: string;
  witnesses: string[];
  keywords: string[];
}

export interface WorldNpcPresenceSnapshot {
  key: string;
  name: string;
  location: string;
  activity?: string | undefined;
  isAtScene: boolean;
}

export interface ReconcileScenePresenceInput {
  mcName: string;
  prevNpcStates: Record<string, NpcState>;
  prevMcLocation: string;
  nextMcLocation: string;
  entry: ChronicleEntry;
}

export interface ReconcileScenePresenceResult {
  reconciledEntryNpcState: NpcState[];
  reconciledWorldNpcs: NpcState[];
  reconciledNpcNames: string[];
  departedNpcNames: string[];
  arrivedNpcNames: string[];
}

export interface DeterministicDraftGuardInput {
  mcName: string;
  currentLocation: string;
  privateEvents: PrivateChronicleEvent[];
  worldNpcs: WorldNpcPresenceSnapshot[];
  draftNarrative: string;
  draftBlocks: NarrativeBlock[];
  draftNpcState: NpcState[];
}

export interface DeterministicDraftGuardResult {
  mode: 'deterministic-fallback';
  leakDetected: boolean;
  presenceMismatchDetected: boolean;
  severityScore: number;
  recommendedRepair: 'accept' | 'reconcile_npc_state' | 'regenerate_with_guard';
  shouldRegenerate: boolean;
  leakedSubjects: string[];
  mismatchedNpcs: string[];
}

const STOP_WORDS = new Set([
  'yang', 'dengan', 'untuk', 'dalam', 'pada', 'dari', 'atau', 'akan', 'juga',
  'sudah', 'telah', 'sedang', 'bisa', 'dapat', 'karena', 'seperti', 'ketika',
  'sambil', 'menuju', 'kepada', 'tentang', 'antara', 'tanpa', 'secara', 'mereka',
  'dirinya', 'sendiri', 'masih', 'belum', 'hanya', 'tidak', 'bukan', 'sangat',
  'tempat', 'lokasi', 'sekitar', 'keadaan', 'suasana', 'langkah', 'tindakan',
  'the', 'with', 'from', 'into', 'that', 'this', 'were', 'have', 'been', 'about'
]);

const DEPARTURE_CUES = [
  /\bpergi\s+(?:meninggalkan|keluar|ke|menuju)\b/i,
  /\bmeninggalkan\s+(?:ruangan|tempat|lokasi|kediaman|area|balai|kamar)\b/i,
  /\bberjalan\s+(?:keluar|menjauh|pergi)\b/i,
  /\bmundur\s+(?:keluar|menjauh|pergi)\b/i,
  /\bberpamitan\s+(?:lalu\s+)?(?:pergi|keluar|pulang)\b/i,
  /\bpulang\s+ke\b/i,
];

const ARRIVAL_CUES = [
  /\bdatang\b/i,
  /\bmasuk\s+(?:ke|dalam|ke\s+dalam)\b/i,
  /\bmuncul\b/i,
  /\btiba\s+di\b/i,
  /\bmenghampiri\b/i,
  /\bmendekati\b/i,
  /\bhadir\b/i,
  /\bmenyambut\b/i,
];

const NON_PRESENCE_MENTION_CUES = [
  /\b(?:mengingat|teringat|memikirkan|membicarakan|menyebut|membahas|mencari|menunggu|khawatir\s+tentang)\b/i,
  /\b(?:foto|lukisan|patung|pesan|surat|berita|kabar|nama)\b/i,
];

export function locationsMatch(locA?: string | null, locB?: string | null): boolean {
  const a = normalizeEntityName(locA);
  const b = normalizeEntityName(locB);
  if (!a || !b) return false;
  return a === b || a.includes(b) || b.includes(a);
}

function extractDistinctKeywords(text: string): string[] {
  const raw = (text || '').toLowerCase().match(/\b[\p{L}\p{N}_]{4,}\b/gu) ?? [];
  const seen = new Set<string>();
  for (const tok of raw) {
    if (!STOP_WORDS.has(tok)) {
      seen.add(tok);
    }
  }
  return Array.from(seen);
}

function findMatchingNpcKey(
  candidateName: string,
  npcStates: Record<string, NpcState>
): string | null {
  const norm = normalizeEntityName(candidateName);
  if (!norm) return null;
  for (const [key, npc] of Object.entries(npcStates)) {
    const kNorm = normalizeEntityName(key);
    const nNorm = normalizeEntityName(npc?.nama);
    if (norm === nNorm || norm === kNorm) {
      return key;
    }
  }
  return null;
}

export function extractEntryWitnesses(
  entry: ChronicleEntry,
  npcStates: Record<string, NpcState>,
  fallbackLocation?: string
): string[] {
  const mcNorm = normalizeEntityName(entry.mc_state?.name);
  const sceneLoc =
    entry.sceneLocation ||
    entry.mc_state?.locationName ||
    entry.mc_state?.location ||
    fallbackLocation ||
    '';

  const seenNorm = new Set<string>();
  const witnesses: string[] = [];
  const addWitness = (raw?: string | null) => {
    const trimmed = (raw || '').trim();
    const norm = normalizeEntityName(trimmed);
    if (!trimmed || !norm || (mcNorm && norm === mcNorm) || seenNorm.has(norm)) return;
    seenNorm.add(norm);
    witnesses.push(trimmed);
  };

  if (Array.isArray(entry.witnesses)) {
    for (const w of entry.witnesses) addWitness(w);
    return witnesses;
  }

  if (Array.isArray(entry.npc_state)) {
    for (const n of entry.npc_state) {
      if (!n?.nama) continue;
      const npcLoc = n.lokasi || n.location || sceneLoc;
      if (!sceneLoc || !npcLoc || locationsMatch(npcLoc, sceneLoc)) {
        addWitness(n.nama);
      }
    }
  }

  if (Array.isArray(entry.narrative_blocks)) {
    for (const block of entry.narrative_blocks) {
      if (!block?.name) continue;
      const bNorm = normalizeEntityName(block.name);
      if (mcNorm && bNorm === mcNorm) continue;
      const matchedKey = findMatchingNpcKey(block.name, npcStates);
      if (matchedKey) {
        addWitness(npcStates[matchedKey]?.nama || block.name);
      }
    }
  }

  return witnesses;
}

export function collectPrivateEventsForScene(
  chronicle: ChronicleEntry[],
  currentSceneNpcs: string[],
  currentLocation: string,
  npcStates: Record<string, NpcState>,
  maxLookback = 15
): PrivateChronicleEvent[] {
  if (!Array.isArray(chronicle) || chronicle.length === 0) return [];
  const startIdx = Math.max(0, chronicle.length - maxLookback);
  const currentNormSet = new Set(currentSceneNpcs.map(normalizeEntityName).filter(Boolean));
  for (const npc of Object.values(npcStates || {})) {
    const npcLoc = npc?.lokasi || npc?.location || '';
    if (npc?.nama && currentLocation && locationsMatch(npcLoc, currentLocation)) {
      currentNormSet.add(normalizeEntityName(npc.nama));
    }
  }

  // Tokens tied to normal current location or character names shouldn't trigger false leak flags
  const publicBaselineTokens = new Set<string>([
    ...extractDistinctKeywords(currentLocation),
    ...Array.from(currentNormSet).flatMap((n) => extractDistinctKeywords(n)),
  ]);

  const privateEvents: PrivateChronicleEvent[] = [];
  for (let i = startIdx; i < chronicle.length; i++) {
    const entry = chronicle[i];
    if (!entry) continue;
    if (entry.visibility === 'public') continue;

    const entryLoc =
      entry.sceneLocation ||
      entry.mc_state?.locationName ||
      entry.mc_state?.location ||
      currentLocation;
    const witnesses = extractEntryWitnesses(entry, npcStates, entryLoc);
    const witnessNormSet = new Set(witnesses.map(normalizeEntityName));

    // If any NPC currently in the scene witnessed this turn, it is NOT private from this scene
    const sceneNpcKnows = Array.from(currentNormSet).some((n) => witnessNormSet.has(n));
    const isPrivateTurn =
      entry.visibility === 'private' ||
      witnesses.length === 0 ||
      (currentNormSet.size > 0 && !sceneNpcKnows);

    if (!isPrivateTurn) continue;

    const rawParts: string[] = [];
    if (entry.mc_state?.action) rawParts.push(entry.mc_state.action);
    if (entry.mc_state?.dialogue && entry.mc_state.dialogue !== '...') {
      rawParts.push(entry.mc_state.dialogue);
    }
    if (entry.narrative) rawParts.push(entry.narrative);
    for (const blk of entry.narrative_blocks || []) {
      if (blk?.action) rawParts.push(blk.action);
      if (blk?.narration) rawParts.push(blk.narration);
      if (blk?.dialogue && blk.dialogue !== '...') rawParts.push(blk.dialogue);
    }

    const summary = rawParts.join(' ').replace(/\s+/g, ' ').trim().slice(0, 320);
    if (!summary) continue;

    const keywords = extractDistinctKeywords(summary).filter(
      (k) => !publicBaselineTokens.has(k)
    );

    privateEvents.push({
      turnIndex: i + 1,
      summary,
      location: entryLoc || 'Lokasi Terpisah',
      witnesses,
      keywords: keywords.slice(0, 12),
    });
  }

  return privateEvents;
}

export function buildEpistemicIsolationDirective(
  privateEvents: PrivateChronicleEvent[],
  nonWitnessNpcNames: string[],
  mcName: string
): string {
  if (privateEvents.length === 0 || nonWitnessNpcNames.length === 0) {
    return '';
  }

  const lines = privateEvents.slice(-6).map((ev) => {
    const witnessNote =
      ev.witnesses.length > 0
        ? `Hanya diketahui oleh: ${ev.witnesses.join(', ')}`
        : `TIDAK ADA SAKSI NPC (aksi privat ${mcName})`;
    return `- [Giliran #${ev.turnIndex} @ ${ev.location}] (${witnessNote}): ${ev.summary}`;
  });

  return [
    'ATURAN ISOLASI PENGETAHUAN NPC (ANTI-OMNISCIENCE / EPISTEMIC GUARD):',
    `Daftar NPC yang TIDAK menyaksikan peristiwa privat di bawah ini: ${nonWitnessNpcNames.join(', ')}.`,
    'NPC di atas DILARANG KERAS bereaksi, menyindir, menegur, atau bertindak seolah tahu isi peristiwa berikut kecuali MC baru saja menceritakannya secara eksplisit di giliran ini:',
    ...lines,
  ].join('\n');
}

function getSentenceContainingName(text: string, name: string): string[] {
  const clauses = text.split(/(?<=[.!?])\s+|,\s*(?:sementara|sedangkan|namun|tetapi|lalu|dan)\s+|;\s*|\n+/i);
  return clauses.filter((s) => containsWordBoundaryToken(s, name));
}

function checkSentenceHasCue(sentences: string[], patterns: RegExp[]): boolean {
  return sentences.some((s) => patterns.some((rx) => rx.test(s)));
}

export function reconcileSceneNpcPresence(
  input: ReconcileScenePresenceInput
): ReconcileScenePresenceResult {
  const mcNorm = normalizeEntityName(input.mcName);
  const nextMcLoc = (input.nextMcLocation || input.prevMcLocation || 'Lokasi Saat Ini').trim();
  const prevMcLoc = (input.prevMcLocation || nextMcLoc).trim();

  const worldMap = new Map<string, NpcState>();
  const keyByNormName = new Map<string, string>();
  for (const [key, npc] of Object.entries(input.prevNpcStates || {})) {
    if (!npc) continue;
    const copy: NpcState = { ...npc, nama: npc.nama || key.replaceAll('_', ' ') };
    worldMap.set(key, copy);
    keyByNormName.set(normalizeEntityName(copy.nama), key);
    keyByNormName.set(normalizeEntityName(key), key);
  }

  const reconciledNpcNames: string[] = [];
  const arrivedNpcNames: string[] = [];
  const departedNpcNames: string[] = [];
  const seenReconciled = new Set<string>();

  const markReconciled = (name: string) => {
    const n = normalizeEntityName(name);
    if (n && !seenReconciled.has(n)) {
      seenReconciled.add(n);
      reconciledNpcNames.push(name);
    }
  };

  const fullNarrationText = [
    input.entry.narrative || '',
    ...(input.entry.narrative_blocks || []).map(
      (b) => `${b?.narration || ''} ${b?.action || ''} ${b?.dialogue || ''}`
    ),
  ]
    .join('\n')
    .trim();

  // 1. Apply incoming entry.npc_state updates into worldMap
  const incomingList = Array.isArray(input.entry.npc_state) ? input.entry.npc_state : [];
  const incomingNormNames = new Set<string>();
  const updatedIncomingEntries: NpcState[] = [];

  for (const rawNpc of incomingList) {
    if (!rawNpc?.nama) continue;
    const normName = normalizeEntityName(rawNpc.nama);
    if (!normName || (mcNorm && normName === mcNorm)) continue;
    incomingNormNames.add(normName);

    const existingKey = keyByNormName.get(normName);
    const existing = existingKey ? worldMap.get(existingKey) : undefined;
    const targetLoc = (rawNpc.lokasi || rawNpc.location || nextMcLoc).trim();

    // Check if the prose clearly says this NPC departed the scene without re-entering
    const sentences = getSentenceContainingName(fullNarrationText, rawNpc.nama);
    const blockCount = (input.entry.narrative_blocks || []).filter(
      (b) => normalizeEntityName(b?.name) === normName
    ).length;
    const hasDeparture = checkSentenceHasCue(sentences, DEPARTURE_CUES);
    const hasArrival = checkSentenceHasCue(sentences, ARRIVAL_CUES);

    let resolvedLoc = targetLoc;
    const resolvedAct = rawNpc.aktivitas || rawNpc.activity || existing?.aktivitas || 'Berada di sekitar lokasi';

    if (hasDeparture && !hasArrival && blockCount <= 1 && locationsMatch(targetLoc, nextMcLoc)) {
      resolvedLoc =
        existing?.lokasi && !locationsMatch(existing.lokasi, nextMcLoc)
          ? existing.lokasi
          : `Di luar ${nextMcLoc}`;
      departedNpcNames.push(rawNpc.nama);
      markReconciled(rawNpc.nama);
    } else if (!existing || !locationsMatch(existing.lokasi || existing.location, resolvedLoc)) {
      if (locationsMatch(resolvedLoc, nextMcLoc)) {
        arrivedNpcNames.push(rawNpc.nama);
      }
      markReconciled(rawNpc.nama);
    }

    const merged: NpcState = {
      ...(existing || {}),
      ...rawNpc,
      nama: rawNpc.nama,
      lokasi: resolvedLoc,
      location: resolvedLoc,
      aktivitas: resolvedAct,
      activity: resolvedAct,
      _fromSchedule: false,
    };

    const storageKey =
      existingKey || 'NPC_' + rawNpc.nama.replace(/[^a-zA-Z0-9]/g, '_').toUpperCase();
    worldMap.set(storageKey, merged);
    keyByNormName.set(normName, storageKey);
    if (locationsMatch(resolvedLoc, nextMcLoc)) {
      updatedIncomingEntries.push(merged);
    }
  }

  // 2. Reconcile known NPCs who spoke/acted in narrative_blocks or arrived in narrative, yet were omitted from entry.npc_state
  const blockActorMap = new Map<string, NarrativeBlock>();
  for (const block of input.entry.narrative_blocks || []) {
    if (!block?.name) continue;
    const bNorm = normalizeEntityName(block.name);
    if (!bNorm || (mcNorm && bNorm === mcNorm)) continue;
    blockActorMap.set(bNorm, block);
  }

  for (const [key, npc] of worldMap.entries()) {
    const npcName = npc.nama || key.replaceAll('_', ' ');
    const normName = normalizeEntityName(npcName);
    if (!normName || (mcNorm && normName === mcNorm)) continue;
    if (incomingNormNames.has(normName)) continue;

    const actorBlock = blockActorMap.get(normName);
    const sentences = getSentenceContainingName(fullNarrationText, npcName);
    const hasDeparture = checkSentenceHasCue(sentences, DEPARTURE_CUES);
    const hasArrival = checkSentenceHasCue(sentences, ARRIVAL_CUES);
    const onlyMentionedInThought =
      !actorBlock &&
      sentences.length > 0 &&
      checkSentenceHasCue(sentences, NON_PRESENCE_MENTION_CUES) &&
      !hasArrival;

    if (actorBlock) {
      const blockText = `${actorBlock.narration || ''} ${actorBlock.action || ''}`.trim();
      const departedInBlock = DEPARTURE_CUES.some((rx) => rx.test(blockText));
      const arrivedInBlock = ARRIVAL_CUES.some((rx) => rx.test(blockText));
      if (departedInBlock && !arrivedInBlock) {
        const awayLoc =
          locationsMatch(npc.lokasi || npc.location, nextMcLoc)
            ? `Di luar ${nextMcLoc}`
            : npc.lokasi || npc.location || `Di luar ${nextMcLoc}`;
        worldMap.set(key, {
          ...npc,
          lokasi: awayLoc,
          location: awayLoc,
          aktivitas: actorBlock.action || npc.aktivitas || 'Meninggalkan lokasi',
          _fromSchedule: false,
        });
        departedNpcNames.push(npcName);
        markReconciled(npcName);
        continue;
      }

      // NPC actively spoke/acted in the current scene -> sync location to nextMcLoc!
      const newActivity =
        actorBlock.action?.trim() ||
        (actorBlock.dialogue && actorBlock.dialogue !== '...'
          ? `Berbicara di ${nextMcLoc}`
          : npc.aktivitas || `Berada di ${nextMcLoc}`);
      const prevLoc = npc.lokasi || npc.location || '';
      if (!locationsMatch(prevLoc, nextMcLoc)) {
        arrivedNpcNames.push(npcName);
        markReconciled(npcName);
      } else if (newActivity !== npc.aktivitas) {
        markReconciled(npcName);
      }

      const syncedNpc: NpcState = {
        ...npc,
        lokasi: nextMcLoc,
        location: nextMcLoc,
        aktivitas: newActivity,
        activity: newActivity,
        _fromSchedule: false,
      };
      worldMap.set(key, syncedNpc);
      updatedIncomingEntries.push(syncedNpc);
      incomingNormNames.add(normName);
      continue;
    }

    if (hasArrival && !hasDeparture && !onlyMentionedInThought) {
      const syncedNpc: NpcState = {
        ...npc,
        lokasi: nextMcLoc,
        location: nextMcLoc,
        aktivitas: npc.aktivitas || `Tiba di ${nextMcLoc}`,
        activity: npc.aktivitas || `Tiba di ${nextMcLoc}`,
        _fromSchedule: false,
      };
      worldMap.set(key, syncedNpc);
      updatedIncomingEntries.push(syncedNpc);
      incomingNormNames.add(normName);
      arrivedNpcNames.push(npcName);
      markReconciled(npcName);
      continue;
    }

    if (hasDeparture && locationsMatch(npc.lokasi || npc.location, nextMcLoc)) {
      const awayLoc =
        prevMcLoc && !locationsMatch(prevMcLoc, nextMcLoc) ? prevMcLoc : `Di luar ${nextMcLoc}`;
      worldMap.set(key, {
        ...npc,
        lokasi: awayLoc,
        location: awayLoc,
        aktivitas: `Meninggalkan ${nextMcLoc}`,
        activity: `Meninggalkan ${nextMcLoc}`,
        _fromSchedule: false,
      });
      departedNpcNames.push(npcName);
      markReconciled(npcName);
    }
  }

  return {
    reconciledEntryNpcState: updatedIncomingEntries,
    reconciledWorldNpcs: Array.from(worldMap.values()),
    reconciledNpcNames,
    departedNpcNames,
    arrivedNpcNames,
  };
}

export function runDeterministicDraftGuard(
  input: DeterministicDraftGuardInput
): DeterministicDraftGuardResult {
  const mcNorm = normalizeEntityName(input.mcName);
  const leakedSubjects: string[] = [];
  const mismatchedNpcs: string[] = [];

  const worldByName = new Map<string, WorldNpcPresenceSnapshot>();
  for (const w of input.worldNpcs) {
    worldByName.set(normalizeEntityName(w.name), w);
  }

  const draftNpcByName = new Map<string, NpcState>();
  for (const n of input.draftNpcState) {
    if (n?.nama) {
      draftNpcByName.set(normalizeEntityName(n.nama), n);
    }
  }

  // 1. Check knowledge leakage against privateEvents
  const privateKeywords = new Map<string, PrivateChronicleEvent>();
  for (const ev of input.privateEvents) {
    for (const kw of ev.keywords) {
      if (!privateKeywords.has(kw)) {
        privateKeywords.set(kw, ev);
      }
    }
  }

  const sceneDialogueAndActions = input.draftBlocks
    .filter((b) => {
      const bn = normalizeEntityName(b?.name);
      return bn && (!mcNorm || bn !== mcNorm);
    })
    .map((b) => ({
      name: b.name,
      text: `${b.dialogue || ''} ${b.action || ''} ${b.narration || ''}`.toLowerCase(),
    }));

  const fullTextLower = `${input.draftNarrative || ''} ${sceneDialogueAndActions
    .map((s) => s.text)
    .join(' ')}`.toLowerCase();

  for (const ev of input.privateEvents) {
    if (ev.keywords.length === 0) continue;
    const evWitnessNorms = new Set(ev.witnesses.map(normalizeEntityName));
    for (const block of sceneDialogueAndActions) {
      const bNorm = normalizeEntityName(block.name);
      if (evWitnessNorms.has(bNorm)) continue;
      let hits = 0;
      for (const kw of ev.keywords) {
        if (containsWordBoundaryToken(block.text, kw)) {
          hits++;
        }
      }
      // Require >= 2 distinct private-event keywords in an unwitnessed NPC's dialogue/action
      if (hits >= 2 && !leakedSubjects.includes(block.name)) {
        leakedSubjects.push(block.name);
      }
    }
  }

  // 2. Check NPC scene-presence mismatch
  for (const block of input.draftBlocks) {
    const bName = (block?.name || '').trim();
    const bNorm = normalizeEntityName(bName);
    if (!bNorm || (mcNorm && bNorm === mcNorm)) continue;

    const inDraftNpc = draftNpcByName.get(bNorm);
    const knownWorld = worldByName.get(bNorm);
    if (knownWorld && !inDraftNpc) {
      mismatchedNpcs.push(bName);
    } else if (
      inDraftNpc &&
      inDraftNpc.lokasi &&
      !locationsMatch(inDraftNpc.lokasi, input.currentLocation)
    ) {
      mismatchedNpcs.push(bName);
    }
  }

  // Check if draftNpcState placed an off-scene NPC at currentLocation without any arrival prose
  for (const dNpc of input.draftNpcState) {
    if (!dNpc?.nama) continue;
    const dNorm = normalizeEntityName(dNpc.nama);
    if (!dNorm || (mcNorm && dNorm === mcNorm)) continue;
    const knownWorld = worldByName.get(dNorm);
    const dLoc = dNpc.lokasi || dNpc.location || input.currentLocation;
    if (
      knownWorld &&
      !knownWorld.isAtScene &&
      locationsMatch(dLoc, input.currentLocation) &&
      !containsWordBoundaryToken(fullTextLower, dNpc.nama)
    ) {
      if (!mismatchedNpcs.includes(dNpc.nama)) {
        mismatchedNpcs.push(dNpc.nama);
      }
    }
  }

  const leakDetected = leakedSubjects.length > 0;
  const presenceMismatchDetected = mismatchedNpcs.length > 0;
  const severityScore = leakDetected ? 2 : presenceMismatchDetected ? 1 : 0;

  let recommendedRepair: 'accept' | 'reconcile_npc_state' | 'regenerate_with_guard' = 'accept';
  if (leakDetected) {
    recommendedRepair = 'regenerate_with_guard';
  } else if (presenceMismatchDetected) {
    recommendedRepair = 'reconcile_npc_state';
  }

  return {
    mode: 'deterministic-fallback',
    leakDetected,
    presenceMismatchDetected,
    severityScore,
    recommendedRepair,
    shouldRegenerate: leakDetected,
    leakedSubjects,
    mismatchedNpcs,
  };
}

export function buildGuardCorrectionDirective(
  options: {
    leakDetected: boolean;
    presenceMismatchDetected: boolean;
    temporalViolationDetected?: boolean | undefined;
    leakedSubjects?: string[];
    mismatchedNpcs?: string[];
    temporalReasons?: string[];
    currentDay?: number | undefined;
    currentTime?: string | undefined;
    temporalEvents?: TemporalChronicleEvent[];
  },
  privateEvents: PrivateChronicleEvent[],
  currentLocation: string,
  worldNpcs: WorldNpcPresenceSnapshot[]
): string {
  const parts: string[] = [
    '[KOREKSI GUARD WAJIB — REGENERASI GILIRAN]:',
    'Draf giliran sebelumnya ditolak oleh Context Guard karena melanggar isolasi informasi, sinkronisasi lokasi NPC, atau akurasi kronologi waktu & ucapan.',
  ];

  let stepIdx = 1;

  if (options.leakDetected) {
    const subjects = options.leakedSubjects?.length
      ? ` (terdeteksi pada: ${options.leakedSubjects.join(', ')})`
      : '';
    parts.push(
      `${stepIdx++}. PELANGGARAN KEBOCORAN PENGETAHUAN${subjects}: NPC di adegan ini TIDAK PERNAH menyaksikan atau mendengar peristiwa privat berikut. Tulis ulang adegan agar NPC bertindak wajar tanpa mengetahui, menyinggung, atau merujuk hal-hal berikut:`
    );
    for (const ev of privateEvents.slice(-5)) {
      parts.push(`   - [Giliran #${ev.turnIndex} @ ${ev.location}]: ${ev.summary}`);
    }
  }

  if (options.presenceMismatchDetected) {
    const mismatchNote = options.mismatchedNpcs?.length
      ? ` (${options.mismatchedNpcs.join(', ')})`
      : '';
    const localNames = worldNpcs.filter((n) => n.isAtScene).map((n) => n.name);
    const distantList = worldNpcs
      .filter((n) => !n.isAtScene)
      .map((n) => `${n.name} @ ${n.location}`);
    parts.push(
      `${stepIdx++}. KETIDAKSINKRONAN LOKASI NPC${mismatchNote}: Lokasi MC saat ini adalah "${currentLocation}". NPC yang berada di lokasi ini: ${
        localNames.length > 0 ? localNames.join(', ') : 'tidak ada'
      }. NPC di lokasi lain: ${
        distantList.length > 0 ? distantList.join('; ') : 'tidak ada'
      }. Pastikan array "npc_state" HANYA berisi NPC yang benar-benar hadir di "${currentLocation}" (atau jika ada NPC yang datang/pergi, narasikan perpindahannya secara eksplisit dan perbarui field "lokasi" di "npc_state").`
    );
  }

  if (options.temporalViolationDetected) {
    const safeDay = Math.max(1, Math.floor(Number(options.currentDay) || 1));
    const currentWeekday = getWeekdayName(safeDay);
    const reasonText = options.temporalReasons?.length
      ? ` (${options.temporalReasons.join(' | ')})`
      : '';
    parts.push(
      `${stepIdx++}. PELANGGARAN KRONOLOGI WAKTU & UCAPAN${reasonText}: State aktif SAAT INI adalah Hari ke-${safeDay} (${currentWeekday}), Jam ${options.currentTime || '08:00'}. Perbaiki dialog dan narasi agar TIDAK menyebut peristiwa kemarin atau hari sebelumnya sebagai "hari ini", TIDAK menyebut peristiwa malam kemarin / malam sebelumnya sebagai "tadi malam", dan gunakan nama hari (${currentWeekday}, ${getWeekdayName(Math.max(1, safeDay - 1))}, dst.) atau jarak hari yang tepat. Pastikan "mc_state.day" >= ${safeDay}.`
    );
    for (const ev of (options.temporalEvents || []).filter((e) => e.day < safeDay).slice(-5)) {
      parts.push(
        `   - [Giliran #${ev.turnIndex} | Hari ${ev.day} (${ev.weekday}), ${ev.time} — ${ev.relativeLabel}]: ${ev.summary}`
      );
    }
  }

  if (stepIdx === 1) {
    const safeDay = Math.max(1, Math.floor(Number(options.currentDay) || 1));
    const currentWeekday = getWeekdayName(safeDay);
    const localNames = worldNpcs.filter((n) => n.isAtScene).map((n) => n.name);
    parts.push(
      `${stepIdx++}. PENYELARASAN ULANG KONSISTENSI ADEGAN: Guard mendeteksi anomali kontinuitas pada draf sebelumnya. Pastikan narasi dan dialog tetap berada pada Hari ke-${safeDay} (${currentWeekday}) jam ${options.currentTime || '08:00'} di lokasi "${currentLocation}", hanya melibatkan NPC yang benar-benar hadir (${localNames.length > 0 ? localNames.join(', ') : 'tidak ada'}), serta tidak membocorkan informasi dari adegan privat lain.`
    );
  }

  return parts.join('\n');
}
