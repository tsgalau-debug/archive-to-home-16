/* Ported from the original server: deterministic fallbacks and caches. */
// Helper function to produce deterministic semantic projection vectors when API key is missing or quota is on cooldown
export function textToVector(text: string, dim = 768): number[] {
  const vec = new Float32Array(dim);
  const normalized = (text || '').toLowerCase();
  const tokens = normalized.match(/\b[a-z0-9_]{2,}\b/g) ?? [];

  const projectFeature = (feature: string, weight: number) => {
    let h1 = 0x81_1C_9D_C5;
    let h2 = 0x01_00_01_93;
    for (let i = 0; i < feature.length; i++) {
      const ch = feature.codePointAt(i) ?? 0;
      h1 = Math.imul(h1 ^ ch, 0x01_00_01_93);
      h2 = Math.imul(h2 ^ (ch + i * 31), 0x5B_D1_E9_95);
    }
    for (let p = 0; p < 6; p++) {
      const mixed = Math.imul(h1 ^ (h2 + p * 0x9E_37_79_B9), 0x85_EB_CA_6B) >>> 0;
      const idx = mixed % dim;
      const sign = (mixed & 0x1_00_00) === 0 ? 1 : -1;
      vec[idx] += sign * weight;
    }
  };

  if (tokens.length === 0) {
    projectFeature(normalized || '_empty_', 1);
  } else {
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i] ?? '';
      projectFeature(`tok:${tok}`, 1);
      if (tok.length >= 4) {
        for (let g = 0; g <= tok.length - 3; g++) {
          projectFeature(`tri:${tok.slice(g, g + 3)}`, 0.35);
        }
      }
      if (i + 1 < tokens.length) {
        projectFeature(`bi:${tok}_${tokens[i + 1] ?? ''}`, 0.45);
      }
    }
  }

  let norm = 0;
  for (let i = 0; i < dim; i++) norm += vec[i] * vec[i];
  if (norm > 0) {
    norm = 1 / Math.sqrt(norm);
    for (let i = 0; i < dim; i++) vec[i] *= norm;
  }
  return [...vec];
}

// Server-side LRU cache and Quota Circuit Breaker for /api/embed and /api/turn
const EMBED_CACHE_MAX = 512;
const embedCache = new Map<string, number[]>();
export const embedState = { cooldownUntil: 0 };
export const guardState = { cooldownUntil: 0 };
export const turnCooldownUntil = new Map<string, number>();

export function clearServerAiCooldowns(): void {
  embedState.cooldownUntil = 0;
  guardState.cooldownUntil = 0;
  turnCooldownUntil.clear();
}

export function extractAiErrorStatus(err: unknown): number {
  if (err && typeof err === 'object' && 'status' in err) {
    const status = (err as { status?: unknown }).status;
    if (typeof status === 'number' && status >= 400 && status < 600) {
      return status;
    }
  }
  const name = err instanceof Error ? err.name : '';
  if (name === 'PaymentRequiredError') return 402;
  if (name === 'RateLimitError') return 429;
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('402') || msg.includes('PAYMENT_REQUIRED')) return 402;
  if (msg.includes('403') || msg.includes('PERMISSION_DENIED')) return 403;
  if (msg.includes('400') || msg.includes('API_KEY_INVALID')) return 400;
  if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('Quota exceeded')) return 429;
  if (msg.includes('404') || msg.includes('NOT_FOUND')) return 404;
  if (msg.includes('503') || msg.includes('UNAVAILABLE')) return 503;
  return 500;
}

export function getCachedEmbedding(text: string): number[] | undefined {
  const hit = embedCache.get(text);
  if (hit) {
    embedCache.delete(text);
    embedCache.set(text, hit);
  }
  return hit;
}

export function setCachedEmbedding(text: string, values: number[]): void {
  if (embedCache.size >= EMBED_CACHE_MAX) {
    const oldestKey = embedCache.keys().next().value;
    if (typeof oldestKey === 'string') {
      embedCache.delete(oldestKey);
    }
  }
  embedCache.set(text, values);
}

export function parseQuotaCooldownMs(errMsg: string): number {
  const retryMatch = /"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/i.exec(errMsg) ?? /retry in (\d+)h(\d+)m/i.exec(errMsg);
  if (retryMatch) {
    if (retryMatch[2] !== undefined) {
      const hours = Number.parseInt(retryMatch[1] ?? '0', 10);
      const mins = Number.parseInt(retryMatch[2] ?? '0', 10);
      return Math.min(12 * 3600 * 1000, Math.max(60_000, (hours * 3600 + mins * 60) * 1000));
    }
    const seconds = Number.parseFloat(retryMatch[1] ?? '300');
    if (Number.isFinite(seconds) && seconds > 0) {
      return Math.min(12 * 3600 * 1000, Math.max(60_000, Math.round(seconds * 1000)));
    }
  }
  if (errMsg.includes('429') || errMsg.includes('RESOURCE_EXHAUSTED') || errMsg.includes('Quota exceeded') || errMsg.includes('RateLimitError')) {
    return 15 * 60 * 1000; // 15 minutes cooldown on quota exhaustion
  }
  return 60 * 1000; // 1 minute cooldown on transient failure
}


export const DEFAULT_TURN_SYSTEM_INSTRUCTION =
  'Anda adalah Guardian Engine OS v7.0 (Universal Multi-Story Core). Jalankan alur kerja 6-Langkah (CHRONOS, CONTEXTUS, ANIMA, LOGICA, SCRIPTOR, ASSEMBLER) dalam monolog eksekutif ringkas (maksimal 6 baris), diikuti SATU blok ```json valid berisi "new_full_chronicle_entry". Patuhi isolasi pengetahuan NPC (anti-omniscience), akurasi kronologi waktu/hari, dan konsistensi lokasi NPC. Gunakan "graph_updates" (bind/unbind/reweight) untuk fakta persisten baru dan jangan menghapus riwayat penting dengan "unbind".';


export function generateFallbackTurn(fullPrompt: string): string {
  const choiceMatch = /Player Choice:\s*"([^"]+)"/i.exec(fullPrompt);
  const nameMatch = /-\s*Nama:\s*([^\n(]+)/i.exec(fullPrompt);
  const locMatch = /-\s*Lokasi:\s*([^\n(]+)/i.exec(fullPrompt);
  const weaponMatch = /-\s*Senjata Utama:\s*([^\n]+)/i.exec(fullPrompt);

  const rawHint = choiceMatch?.[1] || fullPrompt.slice(-100);
  const safeHint = rawHint.replaceAll(/["\\]/g, ' ').trim() || 'Melanjutkan petualangan';
  const mcName = (nameMatch?.[1]?.trim() || 'Protagonis').replaceAll(/["\\]/g, '');
  const locName = (locMatch?.[1]?.trim() || 'Wilayah Petualangan').replaceAll(/["\\]/g, '');
  const weaponName = (weaponMatch?.[1]?.trim() || 'perlengkapan utama').replaceAll(/["\\]/g, '');

  return `Internal Guardian Monologue:
[CHRONOS: Normal Flow] [CONTEXTUS: Baseline Simulation] [ANIMA: Steady] [LOGICA: Deterministic Continuity]
Sistem mengeksekusi giliran secara deterministik untuk tindakan pemain: "${safeHint}".

\`\`\`json
{
  "new_full_chronicle_entry": {
    "narrative": "${mcName} mencermati situasi sekelilingnya dengan waspada setelah mengambil tindakan. Suasana di ${locName} bergerak dinamis seiring langkah yang diambil.",
    "narrative_blocks": [
      {
        "name": "${mcName}",
        "narration": "${mcName} memperhatikan setiap sudut di ${locName} dan memastikan ${weaponName} miliknya tetap siap.",
        "dialogue": "...",
        "action": "Mengamati keadaan sekitar"
      }
    ],
    "choices": [
      {
        "id": "C-1",
        "text": "Menyelidiki jalur utama menuju pusat ${locName}",
        "weight": 0.85
      },
      {
        "id": "C-2",
        "text": "Mendekati keramaian terdekat untuk mencari informasi",
        "weight": 0.75
      },
      {
        "id": "C-3",
        "text": "Beristirahat sejenak sambil memeriksa ${weaponName}",
        "weight": 0.65
      }
    ]
  }
}
\`\`\``;
}

export interface DecisionGuardAnswerNoul {
  type: 'noul';
  noul: number;
  confidence: number;
}

export interface DecisionGuardAnswerChoice {
  type: 'choice';
  choice: string;
  confidence: number;
  probabilities?: Record<string, number>;
}

export interface DecisionGuardAnswerScore {
  type: 'score';
  score: number;
  confidence: number;
  probabilities?: Record<string, number>;
}

export type DecisionGuardRawAnswer =
  | DecisionGuardAnswerNoul
  | DecisionGuardAnswerChoice
  | DecisionGuardAnswerScore;

export interface EvaluatedDecisionGuardResult {
  leakDetected: boolean;
  presenceMismatchDetected: boolean;
  temporalViolationDetected: boolean;
  leakProbability: number;
  leakConfidence: number;
  presenceProbability: number;
  presenceConfidence: number;
  temporalProbability: number;
  temporalConfidence: number;
  severityScore: number;
  severityConfidence: number;
  criticalSeverityProbability: number;
  recommendedRepair: 'accept' | 'reconcile_npc_state' | 'regenerate_with_guard';
  shouldRegenerate: boolean;
}

function clampUnit(value: unknown, fallback = 0): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(1, Math.max(0, value));
}

function getChoiceTopMargin(probabilities?: Record<string, number>): number {
  if (!probabilities || typeof probabilities !== 'object') return 1;
  const sorted = Object.values(probabilities)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
    .sort((a, b) => b - a);
  if (sorted.length < 2) return 1;
  return Math.max(0, (sorted[0] ?? 0) - (sorted[1] ?? 0));
}

export function evaluateDecisionGuardResults(
  answers: Record<string, DecisionGuardRawAnswer | undefined> | undefined
): EvaluatedDecisionGuardResult {
  const leakAns = answers?.['npc_knowledge_leak'];
  const presenceAns = answers?.['npc_presence_mismatch'];
  const temporalAns = answers?.['temporal_reference_violation'];
  const severityAns = answers?.['scene_npc_continuity_severity'];
  const repairAns = answers?.['recommended_repair'];

  // Gemini Decision 2 returns full [0, 1] calibrated probabilities (no [0.01, 0.99] clamping)
  const leakProbability = leakAns?.type === 'noul' ? clampUnit(leakAns.noul, 0) : 0;
  const leakConfidence =
    leakAns?.type === 'noul'
      ? clampUnit(leakAns.confidence, Math.max(leakProbability, 1 - leakProbability))
      : 0.5;
  const presenceProbability = presenceAns?.type === 'noul' ? clampUnit(presenceAns.noul, 0) : 0;
  const presenceConfidence =
    presenceAns?.type === 'noul'
      ? clampUnit(presenceAns.confidence, Math.max(presenceProbability, 1 - presenceProbability))
      : 0.5;
  const temporalProbability = temporalAns?.type === 'noul' ? clampUnit(temporalAns.noul, 0) : 0;
  const temporalConfidence =
    temporalAns?.type === 'noul'
      ? clampUnit(temporalAns.confidence, Math.max(temporalProbability, 1 - temporalProbability))
      : 0.5;

  const rawScore = severityAns?.type === 'score' && Number.isFinite(severityAns.score) ? severityAns.score : 0;
  const severityScore = Math.min(2, Math.max(0, rawScore));
  // Gemini Decision 2 uses spread-aware confidence on score answers (drops when probability splits across extremes)
  const severityConfidence =
    severityAns?.type === 'score' ? clampUnit(severityAns.confidence, 1) : 1;
  const criticalSeverityProbability =
    severityAns?.type === 'score' ? clampUnit(severityAns.probabilities?.['2'], 0) : 0;

  let confidentChoice: 'accept' | 'reconcile_npc_state' | 'regenerate_with_guard' | null = null;
  if (
    repairAns?.type === 'choice' &&
    clampUnit(repairAns.confidence, 0) >= 0.6 &&
    getChoiceTopMargin(repairAns.probabilities) >= 0.12 &&
    (repairAns.choice === 'accept' ||
      repairAns.choice === 'reconcile_npc_state' ||
      repairAns.choice === 'regenerate_with_guard')
  ) {
    confidentChoice = repairAns.choice;
  }

  const confidentCriticalSeverity =
    (severityScore >= 1.4 && severityConfidence >= 0.55) ||
    (criticalSeverityProbability >= 0.65 && severityScore >= 1.35);

  const leakDetected =
    (leakProbability >= 0.7 && leakConfidence >= 0.7) ||
    (leakProbability >= 0.58 &&
      leakConfidence >= 0.58 &&
      (confidentChoice === 'regenerate_with_guard' || confidentCriticalSeverity));
  const presenceMismatchDetected = presenceProbability >= 0.65 && presenceConfidence >= 0.65;
  const temporalViolationDetected =
    (temporalProbability >= 0.7 && temporalConfidence >= 0.7) ||
    (temporalProbability >= 0.58 &&
      temporalConfidence >= 0.58 &&
      (confidentChoice === 'regenerate_with_guard' || confidentCriticalSeverity));

  const shouldRegenerate =
    leakDetected ||
    temporalViolationDetected ||
    confidentChoice === 'regenerate_with_guard' ||
    confidentCriticalSeverity ||
    (presenceMismatchDetected &&
      severityScore >= 1.35 &&
      (severityConfidence >= 0.55 || criticalSeverityProbability >= 0.6));

  let recommendedRepair: 'accept' | 'reconcile_npc_state' | 'regenerate_with_guard' = 'accept';
  if (shouldRegenerate) {
    recommendedRepair = 'regenerate_with_guard';
  } else if (presenceMismatchDetected || confidentChoice === 'reconcile_npc_state') {
    recommendedRepair = 'reconcile_npc_state';
  } else if (confidentChoice) {
    recommendedRepair = confidentChoice;
  }

  return {
    leakDetected,
    presenceMismatchDetected,
    temporalViolationDetected,
    leakProbability,
    leakConfidence,
    presenceProbability,
    presenceConfidence,
    temporalProbability,
    temporalConfidence,
    severityScore,
    severityConfidence,
    criticalSeverityProbability,
    recommendedRepair,
    shouldRegenerate,
  };
}



