import type { FactionState, NpcScheduleArchetype, NpcState, QuestState } from '../game-state.types';
import { capitalizeWords, type WorldGenesisOutput } from './world-genesis.types';
import {
  enrichNpcProfileDefaults,
  extractBuildingAnchor,
  extractCanonicalRoomOrBuilding,
  inferNpcRoleArchetype
} from './npc-schedule-synthesizer';

export type CustomWorldDomain =
  | 'domestic_slice_of_life'
  | 'mystery_investigation'
  | 'scifi_cyber_modern'
  | 'court_politics_dynasty'
  | 'martial_fantasy_adventure';

export const STRANGER_DEFAULT_TRUST = 35;
export const ACQUAINTANCE_DEFAULT_TRUST = 50;
export const FRIEND_DEFAULT_TRUST = 70;
export const HOSTILE_DEFAULT_TRUST = 25;

export interface CustomNpcTrustContextInput {
  explicitTrust?: number | undefined;
  npcName?: string | undefined;
  peran?: string | undefined;
  kepribadian?: string | undefined;
  tujuan?: string | undefined;
  aktivitas?: string | undefined;
  lokasi?: string | undefined;
  mcLocation?: string | undefined;
  mcName?: string | undefined;
  mcBackground?: string | undefined;
  worldSetting?: string | undefined;
  prologuePrompt?: string | undefined;
  scheduleArchetype?: NpcScheduleArchetype | undefined;
}

const NEVER_MET_OR_STRANGER_REGEX =
  /\b(?:belum\s+(?:pernah\s+)?(?:bertemu|kenal|mengenal|berjumpa|saling\s+kenal)|tidak\s+(?:saling\s+)?(?:kenal|mengenal|pernah\s+bertemu)|tak\s+dikenal|orang\s+asing|sosok\s+asing|baru\s+(?:pertama\s+kali\s+)?(?:melihat|bertemu|tiba)|rumor\s+tentang|kabar\s+tentang|dari\s+kejauhan|stranger|never\s+met)\b/i;

const HOSTILE_OR_RIVAL_REGEX =
  /\b(?:musuh|rival|penjahat|pembunuh|pengancam|buronan|memusuhi|mengancam|bermusuhan|lawan)\b/i;

const SUSPICIOUS_OR_COLD_REGEX = /\b(?:curiga|waspada|dingin|sinis|tegang)\b/i;

const CLOSE_FAMILY_OR_FRIEND_REGEX =
  /\b(?:keluarga|kerabat|adik|kakak|saudara|orang\s*tua|ibu|ayah|suami|istri|kekasih|pasangan|sahabat|teman\s+(?:dekat|lama|baik|masa\s+kecil)|teman|sobat|sekutu\s+setia|akrab)(?:ku|mu|nya)?\b/i;

const ACQUAINTANCE_OR_ALLY_REGEX =
  /\b(?:rekan|partner|pendamping|sekutu|guru|master|mentor|pembimbing|kenalan|asisten|murid|tetangga)(?:ku|mu|nya)?\b/i;

function extractClausesMentioningName(text: string | undefined, npcName: string | undefined): string {
  const raw = (text || '').trim();
  const name = (npcName || '').trim();
  if (!raw || name.length < 2) return '';
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const nameRegex = new RegExp(String.raw`\b${escaped}\b`, 'i');
  return raw
    .split(/[.!?;]+|\b(?:sementara|sedangkan|namun|tetapi)\b/i)
    .map(c => c.trim())
    .filter(c => c.length > 0 && nameRegex.test(c))
    .join(' ');
}

function looseLocationMatch(locA: string | undefined, locB: string | undefined): boolean {
  const a = (locA || '').toLowerCase().trim();
  const b = (locB || '').toLowerCase().trim();
  if (!a || !b) return true;
  return a === b || a.includes(b) || b.includes(a);
}

/**
 * Menginferensi skor kepercayaan (Trust) awal NPC custom secara kontekstual.
 * Jika belum pernah bertemu atau tidak ada konteks pertemanan/keluarga/rekan di profil maupun lore dunia,
 * NPC dimulai pada baseline netral-asing (35), bukan 70.
 */
export function inferInitialCustomNpcTrust(input: CustomNpcTrustContextInput): number {
  if (typeof input.explicitTrust === 'number' && Number.isFinite(input.explicitTrust)) {
    return Math.max(0, Math.min(100, Math.round(input.explicitTrust)));
  }

  const npcOwnText = [input.peran, input.kepribadian, input.tujuan, input.aktivitas]
    .filter(Boolean)
    .join(' ');

  const scopedWorldClauses = [
    extractClausesMentioningName(input.prologuePrompt, input.npcName),
    extractClausesMentioningName(input.mcBackground, input.npcName),
    extractClausesMentioningName(input.worldSetting, input.npcName)
  ]
    .filter(Boolean)
    .join(' ');

  const combinedSignal = `${npcOwnText} ${scopedWorldClauses}`.trim();
  if (!combinedSignal) {
    return STRANGER_DEFAULT_TRUST;
  }

  if (NEVER_MET_OR_STRANGER_REGEX.test(combinedSignal)) {
    return STRANGER_DEFAULT_TRUST;
  }

  if (HOSTILE_OR_RIVAL_REGEX.test(combinedSignal)) {
    return 20;
  }
  if (SUSPICIOUS_OR_COLD_REGEX.test(combinedSignal)) {
    return HOSTILE_DEFAULT_TRUST;
  }

  const mcName = (input.mcName || '').trim();
  const escapedMc = mcName ? mcName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : '';
  const hasTogetherWithMc =
    /\b(?:ditemani|bersama\s+(?:aku|saya|mc))\b/i.test(combinedSignal) ||
    (escapedMc.length > 0 && new RegExp(String.raw`\bbersama\s+${escapedMc}\b`, 'i').test(combinedSignal));

  if (CLOSE_FAMILY_OR_FRIEND_REGEX.test(combinedSignal) || hasTogetherWithMc) {
    if (
      /\b(?:keluarga|adik|kakak|suami|istri|kekasih|sahabat|teman\s+(?:dekat|lama|baik|masa\s+kecil))(?:ku|mu|nya)?\b/i.test(
        combinedSignal
      )
    ) {
      return 75;
    }
    return FRIEND_DEFAULT_TRUST;
  }

  if (
    ACQUAINTANCE_OR_ALLY_REGEX.test(combinedSignal) ||
    (input.scheduleArchetype === 'companion' && looseLocationMatch(input.lokasi, input.mcLocation))
  ) {
    return ACQUAINTANCE_DEFAULT_TRUST;
  }

  return STRANGER_DEFAULT_TRUST;
}

export interface ExtractedPrologueNpc {
  key: string;
  nama: string;
  peran: string;
  kepribadian: string;
  tujuan: string;
  gaya_bicara: string;
  scheduleArchetype: NpcScheduleArchetype;
  lokasi: string;
  aktivitas: string;
  mood: string;
  faksi: string;
  trust: number;
  fact: string;
}

const STOPWORD_PROPER_NOUNS = new Set([
  'aku', 'saya', 'dia', 'ia', 'mereka', 'kami', 'kita', 'anda', 'kamu', 'engkau',
  'di', 'ke', 'dari', 'pada', 'dalam', 'luar', 'atas', 'bawah', 'depan', 'belakang',
  'sudut', 'pojok', 'lantai', 'tatami', 'ruang', 'ruangan', 'tamu', 'tengah', 'utama',
  'kamar', 'dapur', 'teras', 'halaman', 'taman', 'koridor', 'lorong', 'jalan', 'jalur',
  'kediaman', 'rumah', 'vila', 'pondok', 'paviliun', 'istana', 'kastil', 'benteng',
  'desa', 'kota', 'kerajaan', 'kekaisaran', 'dunia', 'wilayah', 'distrik', 'sektor',
  'stasiun', 'dermaga', 'pelabuhan', 'gerbang', 'pasar', 'kedai', 'penginapan',
  'perpustakaan', 'kuil', 'menara', 'akademi', 'sekolah', 'kampus', 'kantor',
  'hari', 'pagi', 'siang', 'sore', 'senja', 'malam', 'fajar', 'waktu', 'jam',
  'angin', 'hujan', 'kabut', 'awan', 'langit', 'matahari', 'bulan', 'bintang', 'cahaya', 'bayangan',
  'pedang', 'katana', 'belati', 'tombak', 'busur', 'panah', 'tongkat', 'perisai', 'pistol',
  'senjata', 'perlengkapan', 'pakaian', 'jubah', 'tas', 'ransum', 'makanan', 'minuman', 'teh', 'kopi',
  'saat', 'ketika', 'sementara', 'sambil', 'setelah', 'sebelum', 'namun', 'tetapi', 'karena',
  'untuk', 'dengan', 'bersama', 'tanpa', 'sebagai', 'seorang', 'sang', 'para', 'ini', 'itu',
  'tiba', 'mulai', 'memulai', 'berdiri', 'duduk', 'melangkah', 'menatap', 'mengamati', 'berjalan',
  'protagonis', 'pengembara', 'petualang', 'pendekar', 'ksatria', 'shinobi', 'penyihir', 'kapten'
]);

/**
 * Mengklasifikasikan domain/genre cerita custom dari input judul, latar dunia, lokasi, peran MC, dan prolog.
 */
export function inferCustomWorldDomain(
  title: string,
  mcTitle: string,
  worldSetting: string,
  locationName: string,
  weapon: string,
  prompt: string
): CustomWorldDomain {
  const signalText = `${title} ${mcTitle} ${worldSetting} ${locationName} ${weapon} ${prompt}`.toLowerCase();

  if (
    /\b(stasiun\s+orbital|galaksi|kosmik|kuantum|foton|luar\s+angkasa|planet|koloni|pesawat|android|cyborg|mecha|reaktor|orbit|antariksa)\b/i.test(
      signalText
    )
  ) {
    return 'scifi_cyber_modern';
  }

  if (
    /\b(detektif|investigasi|kasus|polisi|komisaris|inspektur|forensik|saksi|tersangka|kejahatan|pembunuhan|misteri\s+kota|kantor\s+berita|jurnalis)\b/i.test(
      signalText
    )
  ) {
    return 'mystery_investigation';
  }

  if (
    /\b(istana|kerajaan|kekaisaran|tahta|mahkota|adipati|bangsawan|permaisuri|pangeran|putri|senat|dinasti|upeti|diplomasi\s+istana)\b/i.test(
      signalText
    ) &&
    !/\b(desa|hutan|pengembara)\b/i.test(locationName.toLowerCase())
  ) {
    return 'court_politics_dynasty';
  }

  const hasCombatOrFrontierCue =
    /\b(pertarungan|tempur|monster|dungeon|iblis|naga|siluman|perang|invasi|benteng|pasukan|prajurit|pembunuh|bandit|sindikat|klan|pendekar|ksatria)\b/i.test(
      signalText
    );

  const hasDomesticOrSliceOfLifeCue =
    /\b(kediaman|rumah|ruang\s+tamu|kamar|dapur|halaman|taman|sekolah|akademi|kampus|kelas|kafe|toko\s+roti|toko\s+buku|apartemen|asrama|tetangga|keluarga|adik|kakak|istri|suami|kekasih|sahabat|teman\s+masa\s+kecil|menyeduh\s+teh|sarapan|makan\s+malam|bersantai|damai|keseharian)\b/i.test(
      signalText
    );

  if (hasDomesticOrSliceOfLifeCue && !hasCombatOrFrontierCue) {
    return 'domestic_slice_of_life';
  }

  return 'martial_fantasy_adventure';
}

/**
 * Mengekstrak tokoh/NPC custom yang disebutkan secara eksplisit oleh pengguna di dalam prolog atau judul cerita.
 */
export function extractPrologueCustomNpcs(
  mcName: string,
  locationName: string,
  worldSetting: string,
  weapon: string,
  prologuePrompt: string,
  primaryFactionName: string
): ExtractedPrologueNpc[] {
  const prompt = (prologuePrompt || '').trim();
  if (!prompt) return [];

  const canonicalLoc = extractCanonicalRoomOrBuilding(locationName) || locationName || 'Lokasi Awal';
  const buildingAnchor = extractBuildingAnchor(canonicalLoc) || canonicalLoc;
  const excludedTokens = new Set<string>(STOPWORD_PROPER_NOUNS);

  const addExcludedPhrase = (phrase: string) => {
    for (const part of (phrase || '').toLowerCase().split(/[^a-zA-Z0-9]+/)) {
      if (part.length >= 2) excludedTokens.add(part);
    }
  };

  addExcludedPhrase(mcName);
  addExcludedPhrase(worldSetting);
  addExcludedPhrase(weapon);
  const locWithoutResidence = locationName.replace(/\b(?:kediaman|rumah|vila|pondok)\s+[A-Z][a-z]+/gi, '');
  addExcludedPhrase(locWithoutResidence);

  const candidateNames: string[] = [];
  const registerCandidate = (rawName: string) => {
    const cleaned = rawName.trim().replace(/^[,.;:!?()"']+|[,.;:!?()"']+$/g, '').trim();
    if (!cleaned || cleaned.length < 3 || cleaned.length > 28) return;
    const words = cleaned.split(/\s+/);
    if (words.length > 2) return;
    if (words.every(w => excludedTokens.has(w.toLowerCase()))) return;
    if (excludedTokens.has(words[0]!.toLowerCase())) return;
    if (cleaned.toLowerCase() === mcName.toLowerCase()) return;
    if (!candidateNames.some(n => n.toLowerCase() === cleaned.toLowerCase())) {
      candidateNames.push(cleaned);
    }
  };

  // Pola 1: Kata petunjuk relasional/interaksi ("bersama Aiko", "dengan Rina", "ditemani Hana", "menemui Kael", "adikku Sora", dll.)
  const relationalRegex =
    /\b(?:bersama(?:\s+dengan)?|ditemani(?:\s+oleh)?|bertemu(?:\s+dengan)?|menemui|menghampiri|menyapa|berbincang\s+dengan|berbicara\s+dengan|menunggu|adik(?:ku|\s+angkatku)?|kakak(?:ku|\s+angkatku)?|sahabat(?:ku)?|teman(?:ku)?|rekan(?:ku)?|guru(?:ku)?|master|paman|bibi|nyonya|tuan|nona|putri|pangeran)\s+([A-Z][a-zA-Z]{2,15}(?:\s+[A-Z][a-zA-Z]{2,15})?)/g;

  let m: RegExpExecArray | null;
  while ((m = relationalRegex.exec(prompt)) !== null) {
    if (m[1]) registerCandidate(m[1]);
  }

  // Pola 2: Subjek kata kerja aksi karakter ("Aiko yang sedang...", "Aiko duduk...", "Hana merapikan...", "Vael yang berdiri...")
  const subjectActionRegex =
    /\b([A-Z][a-z]{2,15})\s+(?:yang\s+(?:sedang\s+)?|sedang\s+)?(?:duduk|berdiri|menyeduh|merapikan|menatap|tersenyum|membaca|memegang|menyiapkan|menunggu|berjalan|memasak|berbicara|berkata|bertanya|menjaga)/g;

  while ((m = subjectActionRegex.exec(prompt)) !== null) {
    if (m[1]) registerCandidate(m[1]);
  }

  const results: ExtractedPrologueNpc[] = [];
  const clauses = prompt
    .split(/[.!?;]+|\bsementara\b|\bsedangkan\b/i)
    .map(c => c.trim())
    .filter(Boolean);

  for (const name of candidateNames.slice(0, 4)) {
    const nameLower = name.toLowerCase();
    const matchingClause =
      clauses.find(c => c.toLowerCase().includes(nameLower)) || prompt;

    // Ekstrak aktivitas kontekstual dari klausa tempat nama NPC tersebut muncul
    let activity = `Berada di ${canonicalLoc}.`;
    const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const afterNameMatch = new RegExp(
      String.raw`\b${escapedName}\s+(?:yang\s+)?(?:sedang\s+)?([^,.;!?]{6,90})`,
      'i'
    ).exec(matchingClause);

    if (afterNameMatch && afterNameMatch[1]) {
      const actRaw = afterNameMatch[1].trim();
      activity = actRaw.charAt(0).toUpperCase() + actRaw.slice(1);
      if (!activity.endsWith('.')) activity += '.';
    } else if (matchingClause.length >= 10 && matchingClause.length <= 120) {
      activity = matchingClause.charAt(0).toUpperCase() + matchingClause.slice(1);
      if (!activity.endsWith('.')) activity += '.';
    }

    const clauseLower = matchingClause.toLowerCase();
    const isNeverMet = NEVER_MET_OR_STRANGER_REGEX.test(clauseLower);
    const isHostile = HOSTILE_OR_RIVAL_REGEX.test(clauseLower) || SUSPICIOUS_OR_COLD_REGEX.test(clauseLower);
    const hasWarmCompanionCue =
      !isNeverMet &&
      !isHostile &&
      (/\b(?:adik|kakak|sahabat|teman|istri|suami|kekasih|keluarga|kerabat|akrab|setia)(?:ku|mu|nya)?\b/i.test(
        clauseLower
      ) ||
        /\b(?:bersama|ditemani)\b/i.test(clauseLower) &&
          /\b(?:hangat|ramah|tersenyum|menyeduh|bersantai|membantu|peduli)\b/i.test(clauseLower));
    const hasAcquaintanceCue =
      !isNeverMet &&
      !isHostile &&
      /\b(?:rekan|partner|pendamping|sekutu|guru|master|mentor|menemui|menghampiri|menyapa|berbincang|berbicara\s+dengan|membantu)(?:ku|mu|nya)?\b/i.test(
        clauseLower
      );

    let trust = STRANGER_DEFAULT_TRUST;
    let mood = 'Netral';
    let peran = `Tokoh di ${canonicalLoc}`;
    let kepribadian = 'Tenang, mandiri, dan menjaga privasi';
    let tujuan = `Menjalani aktivitasnya di ${canonicalLoc}`;
    let gayaBicara = 'Sopan namun berjarak';

    if (isNeverMet) {
      trust = STRANGER_DEFAULT_TRUST;
      mood = 'Netral';
      peran = `Sosok Asing di ${canonicalLoc}`;
      kepribadian = 'Tenang, menjaga jarak, dan belum saling mengenal';
      tujuan = `Menjalani urusannya sendiri di ${canonicalLoc}`;
      gayaBicara = 'Sopan namun berjarak';
    } else if (isHostile) {
      trust = HOSTILE_OR_RIVAL_REGEX.test(clauseLower) ? 20 : HOSTILE_DEFAULT_TRUST;
      mood = 'Waspada dan dingin';
      peran = `Sosok Waspada di ${canonicalLoc}`;
      kepribadian = 'Tajam, berhati-hati, dan tidak mudah percaya';
      tujuan = `Mengawasi gerak-gerik ${mcName} di ${canonicalLoc}`;
      gayaBicara = 'Tegas, singkat, dan penuh kewaspadaan';
    } else if (hasWarmCompanionCue) {
      trust = 75;
      mood = 'Ramah dan hangat';
      if (/\b(?:adik|kakak|istri|suami|keluarga|kerabat)(?:ku|mu|nya)?\b/i.test(clauseLower)) {
        peran = `Keluarga & Penghuni ${buildingAnchor}`;
      } else if (/\b(?:sahabat|teman)(?:ku|mu|nya)?\b/i.test(clauseLower)) {
        peran = `Sahabat Dekat ${mcName}`;
      } else {
        peran = `Penghuni & Kerabat ${buildingAnchor}`;
      }
      kepribadian = 'Hangat, telaten, dan peduli pada kenyamanan sekitar';
      tujuan = `Menjalani aktivitas bersama ${mcName} dan menjaga keharmonisan di ${buildingAnchor}`;
      gayaBicara = 'Akrab, lembut, dan penuh perhatian';
    } else if (hasAcquaintanceCue) {
      trust = ACQUAINTANCE_DEFAULT_TRUST;
      mood = 'Tenang dan sopan';
      if (/\b(?:rekan|partner|pendamping|sekutu)(?:ku|mu|nya)?\b/i.test(clauseLower)) {
        peran = `Rekan Seperjalanan ${mcName}`;
      } else if (/\b(?:guru|master|mentor)(?:ku|mu|nya)?\b/i.test(clauseLower)) {
        peran = `Mentor & Pembimbing di ${buildingAnchor}`;
      } else {
        peran = `Kenalan di ${buildingAnchor}`;
      }
      kepribadian = 'Tenang, perhatian, dan peka terhadap keadaan sekitar';
      tujuan = `Beraktivitas dan berinteraksi di ${buildingAnchor}`;
      gayaBicara = 'Natural, ramah seperlunya, dan santun';
    }

    const draftNpc: NpcState = {
      nama: name,
      peran,
      kepribadian,
      tujuan,
      gaya_bicara: gayaBicara,
      lokasi: canonicalLoc,
      aktivitas: activity,
      mood,
      faksi: primaryFactionName
    };
    const scheduleArchetype = inferNpcRoleArchetype(draftNpc);

    const cleanKey = 'NPC_CUSTOM_' + name.replace(/[^a-zA-Z0-9]/g, '_').toUpperCase();
    results.push({
      key: cleanKey,
      nama: name,
      peran,
      kepribadian,
      tujuan,
      gaya_bicara: gayaBicara,
      scheduleArchetype,
      lokasi: canonicalLoc,
      aktivitas: activity,
      mood,
      faksi: primaryFactionName,
      trust,
      fact: `${name} (${peran}) berada di ${canonicalLoc}: ${activity}`
    });
  }

  return results;
}

/**
 * Menyusun inventaris & perlengkapan awal yang kontekstual sesuai domain cerita (tanpa memutus kompatibilitas mata uang).
 */
export function resolveContextualStartingInventory(
  domain: CustomWorldDomain,
  weapon: string
): { inventory: string[]; bagName: string } {
  const cleanWeapon = (weapon || '').trim() || 'Perlengkapan Dasar';
  switch (domain) {
    case 'domestic_slice_of_life':
      return {
        inventory: [cleanWeapon, 'Pakaian Harian Rapi', 'Kudapan & Teh Hangat', '100 Keping Perak'],
        bagName: 'Tas Selempang'
      };
    case 'mystery_investigation':
      return {
        inventory: [cleanWeapon, 'Buku Catatan Investigasi', 'Lencana Identitas', '100 Keping Perak'],
        bagName: 'Tas Kerja Kulit'
      };
    case 'scifi_cyber_modern':
      return {
        inventory: [cleanWeapon, 'Jaket Taktis Siber', 'Kapsul Energi Stim', '100 Keping Perak'],
        bagName: 'Ransel Modular'
      };
    case 'court_politics_dynasty':
      return {
        inventory: [cleanWeapon, 'Jubah Kebangsawanan', 'Cincin Stempel Resmi', '100 Keping Perak'],
        bagName: 'Kantung Sutra'
      };
    default:
      return {
        inventory: [cleanWeapon, 'Pakaian Pengembara', 'Ransum Makanan', '100 Keping Perak'],
        bagName: 'Tas Pengembara'
      };
  }
}

/**
 * Synthesizer World Genesis Kontekstual untuk cerita custom (Tahap Dekomposisi 1).
 * Menghormati tokoh/NPC yang ditulis pengguna di prolog dan menyesuaikan faksi serta suasana awal dengan genre cerita.
 */
export function synthesizeCustomWorldGenesis(
  title: string,
  mcName: string,
  mcTitle: string,
  worldSetting: string,
  locationName: string,
  weapon: string,
  prompt: string
): WorldGenesisOutput {
  const safeLoc = (locationName || '').trim() || 'Gerbang Wilayah';
  const safeWorld = (worldSetting || '').trim() || 'Dunia Petualangan';
  const safeMc = (mcName || '').trim() || 'Protagonis';
  const safeRole = (mcTitle || '').trim() || 'Pengembara';
  const safeWeapon = (weapon || '').trim() || 'Perlengkapan Dasar';

  const cleanLocId = safeLoc.replace(/[^a-zA-Z0-9]/g, '_').toUpperCase();
  const locationId = `LOC_${cleanLocId || 'ORIGIN'}`;

  const domain = inferCustomWorldDomain(title, safeRole, safeWorld, safeLoc, safeWeapon, prompt);
  const canonicalLoc = extractCanonicalRoomOrBuilding(safeLoc) || safeLoc;
  const buildingAnchor = extractBuildingAnchor(canonicalLoc) || canonicalLoc;

  const locToken = capitalizeWords(
    buildingAnchor.split(/\s+/).find(w => w.length > 2 && !/^(kediaman|rumah|ruang|kamar)$/i.test(w)) ||
      safeLoc.split(/\s+/).find(w => w.length > 2) ||
      safeLoc.split(/\s+/)[0] ||
      'Wilayah'
  );
  const worldToken = capitalizeWords(
    safeWorld.split(/\s+/).find(w => w.length > 2) || safeWorld.split(/\s+/)[0] || 'Mandiri'
  );
  const titleToken = capitalizeWords(
    title.split(/\s+/).find(w => w.length > 2) || locToken
  );

  // 1. Bangun Faksi sesuai domain cerita
  let factions: Record<string, FactionState>;
  let primaryFactionName: string;
  let fallbackNpcs: Array<{
    key: string;
    nama: string;
    lokasi: string;
    aktivitas: string;
    mood: string;
    faksi: string;
    trust: number;
  }>;

  if (domain === 'domestic_slice_of_life') {
    const householdFaction = `Keluarga & Penghuni ${buildingAnchor}`;
    const neighborFaction = `Warga & Tetangga ${worldToken}`;
    const merchantFaction = `Serikat Pedagang & Pengrajin ${locToken}`;
    primaryFactionName = householdFaction;

    const elderName = `Tetua ${worldToken}`;
    const merchantName = `Pedagang ${locToken}`;
    const caretakerName = `Penjaga Lingkungan ${locToken}`;

    factions = {
      [householdFaction]: {
        name: householdFaction,
        description: `Lingkungan terdekat, kerabat, dan penghuni yang tinggal atau beraktivitas di ${buildingAnchor}.`,
        reputation: 45,
        leader: safeMc
      },
      [neighborFaction]: {
        name: neighborFaction,
        description: `Komunitas warga sekitar di ${safeWorld} yang menjaga keharmonisan keseharian.`,
        reputation: 20,
        leader: elderName
      },
      [merchantFaction]: {
        name: merchantFaction,
        description: `Para pedagang, pengrajin, dan penyedia kebutuhan harian di sekitar ${buildingAnchor}.`,
        reputation: 15,
        leader: merchantName
      }
    };

    fallbackNpcs = [
      {
        key: 'NPC_NEIGHBOR_ELDER',
        nama: elderName,
        lokasi: `Sekitar ${buildingAnchor}`,
        aktivitas: `Menyapa warga sekitar dan memperhatikan ketenangan lingkungan ${buildingAnchor}.`,
        mood: 'Tenang dan sopan',
        faksi: neighborFaction,
        trust: STRANGER_DEFAULT_TRUST
      },
      {
        key: 'NPC_LOCAL_MERCHANT',
        nama: merchantName,
        lokasi: `Pusat Pertokoan ${worldToken}`,
        aktivitas: 'Menata kebutuhan harian warga dan melayani pembeli.',
        mood: 'Sopan sebatas niaga',
        faksi: merchantFaction,
        trust: STRANGER_DEFAULT_TRUST
      },
      {
        key: 'NPC_LOCAL_CARETAKER',
        nama: caretakerName,
        lokasi: `Jalur Masuk ${buildingAnchor}`,
        aktivitas: `Merawat ketertiban dan kebersihan jalan di sekitar ${buildingAnchor}.`,
        mood: 'Tenang dan netral',
        faksi: neighborFaction,
        trust: STRANGER_DEFAULT_TRUST
      }
    ];
  } else if (domain === 'mystery_investigation') {
    const bureauFaction = `Biro Investigasi ${locToken}`;
    const informantFaction = `Jaringan Informan ${worldToken}`;
    const civicFaction = `Dewan Otoritas ${titleToken}`;
    primaryFactionName = bureauFaction;

    const inspectorName = `Inspektur ${locToken}`;
    const informantName = `Informan ${worldToken}`;
    const archivistName = `Arsiparis ${titleToken}`;

    factions = {
      [bureauFaction]: {
        name: bureauFaction,
        description: `Unit penyelidik dan penegak hukum yang menangani kasus-kasus pelik di ${safeLoc}.`,
        reputation: 25,
        leader: inspectorName
      },
      [informantFaction]: {
        name: informantFaction,
        description: `Jaringan pengumpul informasi jalanan dan saksi kunci di sepanjang ${safeWorld}.`,
        reputation: 5,
        leader: informantName
      },
      [civicFaction]: {
        name: civicFaction,
        description: `Pejabat dan pengelola arsip resmi yang mengatur administrasi di ${safeLoc}.`,
        reputation: 10,
        leader: archivistName
      }
    };

    fallbackNpcs = [
      {
        key: 'NPC_LEAD_INSPECTOR',
        nama: inspectorName,
        lokasi: canonicalLoc,
        aktivitas: `Menelaah berkas petunjuk awal dan mengawasi situasi di ${canonicalLoc}.`,
        mood: 'Fokus dan analitis',
        faksi: bureauFaction,
        trust: STRANGER_DEFAULT_TRUST
      },
      {
        key: 'NPC_STREET_INFORMANT',
        nama: informantName,
        lokasi: `Sudut Jalan ${safeLoc}`,
        aktivitas: 'Mengamati pergerakan orang-orang mencurigakan sambil mencatat kabar angin.',
        mood: 'Waspada dan berjarak',
        faksi: informantFaction,
        trust: 30
      },
      {
        key: 'NPC_CIVIC_ARCHIVIST',
        nama: archivistName,
        lokasi: `Ruang Catatan ${safeLoc}`,
        aktivitas: 'Merapikan dokumen riwayat wilayah dan laporan kejadian terbaru.',
        mood: 'Teliti dan formal',
        faksi: civicFaction,
        trust: STRANGER_DEFAULT_TRUST
      }
    ];
  } else if (domain === 'court_politics_dynasty') {
    const courtFactionName = `Dewan Bangsawan ${worldToken}`;
    const palaceGuardName = `Garda Istana ${safeLoc}`;
    const archiveGuildName = `Persekutuan Niaga & Arsip ${titleToken}`;
    primaryFactionName = courtFactionName;

    const leadGuard = `Komandan ${locToken}`;
    const leadCouncil = `Penasihat ${worldToken}`;
    const leadGuild = `Bendahara ${titleToken}`;

    factions = {
      [courtFactionName]: {
        name: courtFactionName,
        description: `Majelis penasihat dan bangsawan yang merumuskan kebijakan serta diplomasi di ${safeWorld}.`,
        reputation: 15,
        leader: leadCouncil
      },
      [palaceGuardName]: {
        name: palaceGuardName,
        description: `Kesatuan pengawal resmi yang menjaga protokol dan keamanan lingkungan ${safeLoc}.`,
        reputation: 10,
        leader: leadGuard
      },
      [archiveGuildName]: {
        name: archiveGuildName,
        description: `Perkumpulan pengelola perbendaharaan, niaga resmi, dan dokumen diplomatik.`,
        reputation: 10,
        leader: leadGuild
      }
    };

    fallbackNpcs = [
      {
        key: 'NPC_LOCAL_GUARD',
        nama: leadGuard,
        lokasi: canonicalLoc,
        aktivitas: `Mengawasi protokol keamanan dan memeriksa tamu di ${canonicalLoc}.`,
        mood: 'Tegas dan formal',
        faksi: palaceGuardName,
        trust: STRANGER_DEFAULT_TRUST
      },
      {
        key: 'NPC_COURT_COUNSELOR',
        nama: leadCouncil,
        lokasi: `Balai Pertemuan ${buildingAnchor}`,
        aktivitas: `Meninjau surat diplomatik dan agenda dewan wilayah ${safeWorld}.`,
        mood: 'Tenang dan berjarak',
        faksi: courtFactionName,
        trust: STRANGER_DEFAULT_TRUST
      },
      {
        key: 'NPC_LOCAL_MERCHANT',
        nama: leadGuild,
        lokasi: `Paviliun Niaga ${buildingAnchor}`,
        aktivitas: 'Memeriksa catatan logistik dan pasokan resmi wilayah.',
        mood: 'Teliti dan formal',
        faksi: archiveGuildName,
        trust: STRANGER_DEFAULT_TRUST
      }
    ];
  } else {
    const authorityFactionName = `Garda Perbatasan ${safeLoc}`;
    const explorerFactionName = `Serikat Pemandu & Penjelajah ${worldToken}`;
    const guildFactionName = `Persekutuan Pedagang & Pengrajin`;
    primaryFactionName = guildFactionName;

    const leadAuthority = `Kapten Penjaga ${locToken}`;
    const leadScout = `Pemandu ${worldToken}`;
    const leadGuild = `Ketua Serikat ${titleToken}`;

    factions = {
      [authorityFactionName]: {
        name: authorityFactionName,
        description: `Regu penjaga ketertiban dan jalur masuk di wilayah ${safeLoc}.`,
        reputation: 10,
        leader: leadAuthority
      },
      [explorerFactionName]: {
        name: explorerFactionName,
        description: `Komunitas pemandu rute, pembuat peta, dan penjelajah yang mengenal medan ${safeWorld}.`,
        reputation: 15,
        leader: leadScout
      },
      [guildFactionName]: {
        name: guildFactionName,
        description: `Perkumpulan bebas pedagang, pengrajin, dan pengelana lintas wilayah.`,
        reputation: 15,
        leader: leadGuild
      }
    };

    fallbackNpcs = [
      {
        key: 'NPC_LOCAL_GUARD',
        nama: leadAuthority,
        lokasi: canonicalLoc,
        aktivitas: `Mengawasi ketertiban pos gerbang dan memantau pendatang di ${canonicalLoc}.`,
        mood: 'Tegas dan siaga',
        faksi: authorityFactionName,
        trust: STRANGER_DEFAULT_TRUST
      },
      {
        key: 'NPC_LOCAL_MERCHANT',
        nama: leadGuild,
        lokasi: canonicalLoc,
        aktivitas: 'Menata barang perbekalan dan melayani pengunjung yang lewat.',
        mood: 'Netral dan cekatan',
        faksi: guildFactionName,
        trust: STRANGER_DEFAULT_TRUST
      },
      {
        key: 'NPC_ROUTE_GUIDE',
        nama: leadScout,
        lokasi: `Gerbang Utama ${buildingAnchor}`,
        aktivitas: `Memeriksa peta jalur terbaru dan kondisi rute di sekitar ${buildingAnchor}.`,
        mood: 'Sigap dan netral',
        faksi: explorerFactionName,
        trust: STRANGER_DEFAULT_TRUST
      }
    ];
  }

  // 2. Ekstrak NPC Custom dari Prolog Pengguna dan prioritaskan di urutan pertama
  const extractedNpcs = extractPrologueCustomNpcs(
    safeMc,
    safeLoc,
    safeWorld,
    safeWeapon,
    prompt,
    primaryFactionName
  );

  const npcStates: Record<string, NpcState> = {};
  const initialTrust: Record<string, number> = {};
  const knowledgeGraph: Record<string, string[]> = {
    [safeWorld]: [
      `Latar dunia "${safeWorld}" yang menjadi panggung utama perjalanan ${safeMc}.`,
      prompt ? `Konteks awal: ${prompt}` : `Memiliki dinamika sosial dan kisah yang berkembang mengikuti tindakan ${safeMc}.`
    ],
    [safeLoc]: [
      `Lokasi penting di ${safeWorld} tempat ${safeMc} memulai kisahnya.`,
      `Area kanonis: ${canonicalLoc}.`
    ],
    [safeWeapon]: [
      `${safeWeapon} merupakan perlengkapan utama yang dibawa oleh ${safeMc} (${safeRole}).`
    ],
    [safeMc]: [
      `Dikenal sebagai ${safeRole} yang berada di ${safeLoc}.`,
      prompt || `Memulai langkah awal di ${safeWorld}.`
    ]
  };

  for (const customNpc of extractedNpcs) {
    npcStates[customNpc.key] = enrichNpcProfileDefaults(
      {
        nama: customNpc.nama,
        peran: customNpc.peran,
        role: customNpc.peran,
        kepribadian: customNpc.kepribadian,
        personality: customNpc.kepribadian,
        tujuan: customNpc.tujuan,
        goal: customNpc.tujuan,
        gaya_bicara: customNpc.gaya_bicara,
        voiceStyle: customNpc.gaya_bicara,
        scheduleArchetype: customNpc.scheduleArchetype,
        lokasi: customNpc.lokasi,
        location: customNpc.lokasi,
        aktivitas: customNpc.aktivitas,
        activity: customNpc.aktivitas,
        mood: customNpc.mood,
        faksi: customNpc.faksi,
        status: 'Healthy'
      },
      safeLoc,
      customNpc.trust
    );
    initialTrust[customNpc.nama] = customNpc.trust;
    knowledgeGraph[customNpc.nama] = [
      customNpc.fact,
      `Kepribadian: ${customNpc.kepribadian}. Tujuan: ${customNpc.tujuan}.`,
      customNpc.trust < 40
        ? `Belum saling mengenal secara pribadi dengan ${safeMc} (Asing, Trust ${customNpc.trust}/100).`
        : `Memiliki hubungan awal (Trust ${customNpc.trust}/100) dengan ${safeMc}.`
    ];
  }

  // Tambahkan NPC pendukung domain hingga minimal 3 NPC terdaftar di dunia
  for (const fb of fallbackNpcs) {
    if (Object.keys(npcStates).length >= 3 && extractedNpcs.length > 0) {
      break;
    }
    const alreadyExists = Object.values(npcStates).some(
      existing => existing.nama.toLowerCase() === fb.nama.toLowerCase()
    );
    if (!alreadyExists) {
      npcStates[fb.key] = enrichNpcProfileDefaults(
        {
          nama: fb.nama,
          lokasi: fb.lokasi,
          location: fb.lokasi,
          aktivitas: fb.aktivitas,
          activity: fb.aktivitas,
          mood: fb.mood,
          faksi: fb.faksi,
          status: 'Healthy'
        },
        safeLoc,
        fb.trust
      );
      initialTrust[fb.nama] = fb.trust;
    }
  }

  // 3. Bangun Misi Awal (Q-001) yang mencerminkan prolog & NPC custom pengguna
  const primaryCustomNpc = extractedNpcs[0];
  const questObjectives = primaryCustomNpc
    ? [
        `Berinteraksi dengan ${primaryCustomNpc.nama} di ${canonicalLoc}`,
        `Cermati situasi dan detail di sekitar ${safeLoc}`,
        `Tentukan langkah pertama ${safeMc} selanjutnya`
      ]
    : [
        `Kenali keadaan sekitar dan temui tokoh di ${safeLoc}`,
        `Jalin interaksi dengan pihak-pihak di ${safeWorld}`,
        `Manfaatkan ${safeWeapon} secara bijak sesuai situasi`
      ];

  const initialQuest: QuestState = {
    title: `Langkah Pertama di ${canonicalLoc}`,
    description: primaryCustomNpc
      ? `Menjalani situasi awal bersama ${extractedNpcs.map(n => n.nama).join(', ')} di ${canonicalLoc} (${safeWorld}).`
      : `Beradaptasi dengan situasi di ${safeLoc} (${safeWorld}) dan menentukan arah perjalanan ${safeMc}.`,
    status: 'active',
    objectives: questObjectives
  };

  knowledgeGraph['Misi Awal'] = [initialQuest.description];

  const activeLoreKeys = [
    safeWorld,
    safeLoc,
    safeWeapon,
    ...extractedNpcs.map(n => n.nama)
  ];

  const customNpcLog =
    extractedNpcs.length > 0
      ? `[World Genesis] Tokoh prolog terdeteksi & didaftarkan ke Direktori NPC: ${extractedNpcs.map(n => `${n.nama} (${n.lokasi})`).join(', ')}.`
      : `[World Genesis] 3 tokoh pendukung awal disintesis untuk ${safeLoc}.`;

  return {
    locationId,
    factions,
    knowledgeGraph,
    npcStates,
    activeLoreKeys,
    quests: {
      'Q-001': initialQuest
    },
    initialTrust,
    initialLogs: [
      `[World Genesis] Inisialisasi dunia "${safeWorld}" (Domain: ${domain}) untuk kisah "${title || safeMc}" (${safeMc} - ${safeRole}).`,
      customNpcLog,
      `[Lore] Knowledge Graph kontekstual diinjeksikan ke dalam memori RAG.`
    ]
  };
}
