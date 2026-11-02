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

// Server-side LRU cache and Quota Circuit Breaker for /api/embed
const EMBED_CACHE_MAX = 512;
const embedCache = new Map<string, number[]>();
export const embedState = { cooldownUntil: 0 };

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
  if (errMsg.includes('429') || errMsg.includes('RESOURCE_EXHAUSTED') || errMsg.includes('Quota exceeded')) {
    return 15 * 60 * 1000; // 15 minutes cooldown on quota exhaustion
  }
  return 60 * 1000; // 1 minute cooldown on transient failure
}


export const DEFAULT_TURN_SYSTEM_INSTRUCTION =
  'Anda adalah Guardian Engine OS v2.0. Jalankan alur kerja 6-Langkah secara ketat. Output pertama adalah internal_guardian_monologue wajib teks ringkas, diikuti dengan block JSON lengkap. Gunakan "graph_updates" (bind/unbind/reweight) untuk menyimpan fakta persisten / mengubah memory. HATI-HATI: Gunakan "unbind" HANYA untuk membuang memori yang sudah tidak relevan/selesai, JANGAN hapus history alur penting!';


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

