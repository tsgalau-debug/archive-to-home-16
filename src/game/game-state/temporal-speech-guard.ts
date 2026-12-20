import type {
  ChronicleEntry,
  NarrativeBlock,
} from '../game-state.types';
import {
  containsWordBoundaryToken,
  normalizeEntityName,
} from './epistemic-scene-guard.shared';

export const WEEKDAY_NAMES = [
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
  'Minggu',
] as const;

export type TimeOfDayBand = 'dini hari' | 'pagi' | 'siang' | 'sore' | 'malam';

export interface TemporalChronicleEvent {
  turnIndex: number;
  day: number;
  weekday: string;
  time: string;
  timeBand: TimeOfDayBand;
  wasNight: boolean;
  dayDiff: number;
  relativeLabel: string;
  location: string;
  summary: string;
  keywords: string[];
}

export interface DeterministicTemporalGuardInput {
  currentDay: number;
  currentTime: string;
  temporalEvents: TemporalChronicleEvent[];
  draftNarrative: string;
  draftBlocks: NarrativeBlock[];
  draftDay?: number | undefined;
  draftTime?: string | undefined;
}

export interface TemporalViolationDetail {
  type:
    | 'past_called_today'
    | 'past_night_called_last_night'
    | 'distant_past_called_yesterday'
    | 'today_called_yesterday'
    | 'day_regression';
  speaker?: string | undefined;
  clause: string;
  matchedEventTurn?: number | undefined;
  matchedEventDay?: number | undefined;
  matchedEventWeekday?: string | undefined;
  reason: string;
}

export interface DeterministicTemporalGuardResult {
  temporalViolationDetected: boolean;
  dayRegressionDetected: boolean;
  violations: TemporalViolationDetail[];
  shouldRegenerate: boolean;
}

const TEMPORAL_STOP_WORDS = new Set([
  'yang', 'dengan', 'untuk', 'dalam', 'pada', 'dari', 'atau', 'akan', 'juga',
  'sudah', 'telah', 'sedang', 'bisa', 'dapat', 'karena', 'seperti', 'ketika',
  'sambil', 'menuju', 'kepada', 'tentang', 'antara', 'tanpa', 'secara', 'mereka',
  'dirinya', 'sendiri', 'masih', 'belum', 'hanya', 'tidak', 'bukan', 'sangat',
  'tempat', 'lokasi', 'sekitar', 'keadaan', 'suasana', 'langkah', 'tindakan',
  'hari', 'pagi', 'siang', 'sore', 'malam', 'kemarin', 'semalam', 'tadi',
  'lalu', 'sekarang', 'nanti', 'besok', 'waktu', 'pukul', 'jam', 'mulai',
  'senin', 'selasa', 'rabu', 'kamis', 'jumat', 'sabtu', 'minggu',
  'berkata', 'bertanya', 'menjawab', 'menatap', 'melihat', 'berjalan', 'duduk',
  'berdiri', 'masuk', 'keluar', 'pergi', 'datang', 'kembali', 'tetap', 'baru',
  'the', 'with', 'from', 'into', 'that', 'this', 'were', 'have', 'been', 'about',
]);

const TODAY_DEICTIC_RE = /\b(hari\s+ini|pagi\s+ini|siang\s+ini|sore\s+ini|malam\s+ini)\b/i;
const LAST_NIGHT_DEICTIC_RE = /\b(tadi\s+malam|semalam)\b/i;
const YESTERDAY_DEICTIC_RE = /\b(malam\s+kemarin|kemarin\s+malam|kemarin(?:\s+(?:pagi|siang|sore))?)\b/i;
const PAST_CONTRAST_ANCHOR_RE =
  /\b(sejak|dari\s+kemarin|berbeda\s+(?:dengan|dari)|setelah\s+kejadian|kemarin|malam\s+kemarin|hari\s+lalu|malam\s+lalu|tempo\s+hari|senin|selasa|rabu|kamis|jumat|sabtu|minggu)\b/i;

export function getWeekdayName(day?: number | null): string {
  const safeDay = Math.max(1, Math.floor(Number(day) || 1));
  return WEEKDAY_NAMES[(safeDay - 1) % WEEKDAY_NAMES.length]!;
}

export function parseHourFromTime(timeStr?: string | null): number | null {
  if (!timeStr || typeof timeStr !== 'string') return null;
  const m = /^(\d{1,2}):(\d{1,2})/.exec(timeStr.trim());
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (!Number.isFinite(hh) || !Number.isFinite(mm) || hh < 0 || mm < 0 || mm >= 60) {
    return null;
  }
  return ((Math.floor(hh) % 24) + 24) % 24;
}

export function getTimeOfDayBand(timeStr?: string | null): TimeOfDayBand {
  const hour = parseHourFromTime(timeStr);
  if (hour === null) return 'pagi';
  if (hour < 5) return 'dini hari';
  if (hour < 11) return 'pagi';
  if (hour < 15) return 'siang';
  if (hour < 18) return 'sore';
  return 'malam';
}

export function isNightTimeBand(timeStr?: string | null): boolean {
  const hour = parseHourFromTime(timeStr);
  if (hour === null) return false;
  return hour >= 18 || hour < 5;
}

export function formatDayWithWeekday(day?: number | null): string {
  const safeDay = Math.max(1, Math.floor(Number(day) || 1));
  return `Hari ${safeDay} (${getWeekdayName(safeDay)})`;
}

export function describeRelativeDayLabel(
  eventDay: number,
  eventTime: string | undefined,
  currentDay: number,
): string {
  const safeCurrent = Math.max(1, Math.floor(Number(currentDay) || 1));
  const safeEvent = Math.max(1, Math.floor(Number(eventDay) || 1));
  const diff = safeCurrent - safeEvent;
  const weekday = getWeekdayName(safeEvent);
  const band = getTimeOfDayBand(eventTime);
  const night = isNightTimeBand(eventTime);

  if (diff <= 0) {
    return `Hari ini (${weekday} ${band})`;
  }
  if (diff === 1) {
    return night
      ? `Malam kemarin (${weekday} malam)`
      : `Kemarin ${band} (${weekday})`;
  }
  return night
    ? `${diff} hari lalu (${weekday} malam / ${diff} malam lalu)`
    : `${diff} hari lalu (${weekday} ${band})`;
}

export function resolveChronicleEntriesTemporalCoords(
  chronicle: ChronicleEntry[],
  fallbackCurrentDay = 1,
  fallbackCurrentTime = '08:00',
): Array<{ day: number; weekday: string; time: string; timeBand: TimeOfDayBand; wasNight: boolean }> {
  if (!Array.isArray(chronicle) || chronicle.length === 0) return [];
  const hasAnyExplicitDay = chronicle.some((e) => {
    const d = e?.mc_state?.day;
    return typeof d === 'number' && Number.isFinite(d) && d >= 1;
  });
  let runningDay = !hasAnyExplicitDay && fallbackCurrentDay > 1
    ? Math.max(1, Math.floor(fallbackCurrentDay))
    : 1;
  let runningTime = '08:00';
  const result: Array<{
    day: number;
    weekday: string;
    time: string;
    timeBand: TimeOfDayBand;
    wasNight: boolean;
  }> = [];

  for (let i = 0; i < chronicle.length; i++) {
    const entry = chronicle[i];
    const rawDay = entry?.mc_state?.day;
    if (typeof rawDay === 'number' && Number.isFinite(rawDay) && rawDay >= 1) {
      runningDay = Math.max(runningDay, Math.floor(rawDay));
    } else if (i === chronicle.length - 1 && runningDay === 1 && fallbackCurrentDay > 1 && chronicle.length === 1) {
      runningDay = Math.max(1, Math.floor(fallbackCurrentDay));
    }

    const rawTime = entry?.mc_state?.time;
    if (rawTime && parseHourFromTime(rawTime) !== null) {
      runningTime = rawTime.trim();
    } else if (i === chronicle.length - 1 && parseHourFromTime(fallbackCurrentTime) !== null && (chronicle.length === 1 || !hasAnyExplicitDay)) {
      runningTime = fallbackCurrentTime;
    }

    result.push({
      day: runningDay,
      weekday: getWeekdayName(runningDay),
      time: runningTime,
      timeBand: getTimeOfDayBand(runningTime),
      wasNight: isNightTimeBand(runningTime),
    });
  }

  return result;
}

function extractTemporalKeywords(
  text: string,
  excludedTokens: Set<string>,
): string[] {
  const raw = (text || '').toLowerCase().match(/\b[\p{L}\p{N}_]{4,}\b/gu) ?? [];
  const seen = new Set<string>();
  for (const tok of raw) {
    if (!TEMPORAL_STOP_WORDS.has(tok) && !excludedTokens.has(tok)) {
      seen.add(tok);
    }
  }
  return Array.from(seen);
}

export function collectTemporalChronicleEvents(
  chronicle: ChronicleEntry[],
  currentDay: number,
  _currentTime = '08:00',
  excludeNames: string[] = [],
  maxLookback = 30,
): TemporalChronicleEvent[] {
  if (!Array.isArray(chronicle) || chronicle.length === 0) return [];
  const safeCurrentDay = Math.max(1, Math.floor(Number(currentDay) || 1));
  const coords = resolveChronicleEntriesTemporalCoords(chronicle, safeCurrentDay);
  const startIdx = Math.max(0, chronicle.length - maxLookback);

  const excludedTokens = new Set<string>();
  for (const rawName of excludeNames) {
    for (const part of normalizeEntityName(rawName).split(/\s+/)) {
      if (part.length >= 3) excludedTokens.add(part);
    }
  }

  const events: TemporalChronicleEvent[] = [];
  for (let i = startIdx; i < chronicle.length; i++) {
    const entry = chronicle[i];
    const coord = coords[i];
    if (!entry || !coord) continue;

    const parts: string[] = [];
    if (entry.mc_state?.action) parts.push(entry.mc_state.action);
    if (entry.mc_state?.dialogue && entry.mc_state.dialogue !== '...') {
      parts.push(entry.mc_state.dialogue);
    }
    if (entry.narrative) parts.push(entry.narrative);
    for (const blk of entry.narrative_blocks || []) {
      if (blk?.action) parts.push(blk.action);
      if (blk?.narration) parts.push(blk.narration);
      if (blk?.dialogue && blk.dialogue !== '...') parts.push(blk.dialogue);
    }

    const summary = parts.join(' ').replace(/\s+/g, ' ').trim().slice(0, 320);
    if (!summary) continue;

    const entryLoc =
      entry.sceneLocation ||
      entry.mc_state?.locationName ||
      entry.mc_state?.location ||
      'Lokasi Cerita';

    const localExcluded = new Set(excludedTokens);
    for (const locTok of normalizeEntityName(entryLoc).split(/\s+/)) {
      if (locTok.length >= 3) localExcluded.add(locTok);
    }

    const keywords = extractTemporalKeywords(summary, localExcluded).slice(0, 14);
    const dayDiff = Math.max(0, safeCurrentDay - coord.day);

    events.push({
      turnIndex: i + 1,
      day: coord.day,
      weekday: coord.weekday,
      time: coord.time,
      timeBand: coord.timeBand,
      wasNight: coord.wasNight,
      dayDiff,
      relativeLabel: describeRelativeDayLabel(coord.day, coord.time, safeCurrentDay),
      location: entryLoc,
      summary,
      keywords,
    });
  }

  return events;
}

export function buildTemporalAnchoringDirective(
  temporalEvents: TemporalChronicleEvent[],
  currentDay: number,
  currentTime: string,
): string {
  const safeDay = Math.max(1, Math.floor(Number(currentDay) || 1));
  const currentWeekday = getWeekdayName(safeDay);
  const currentBand = getTimeOfDayBand(currentTime);

  const pastEvents = temporalEvents.filter((ev) => ev.day < safeDay);
  const todayEvents = temporalEvents.filter((ev) => ev.day === safeDay);

  const calendarTrail: string[] = [];
  const minCalendarDay = Math.max(1, safeDay - 3);
  for (let d = minCalendarDay; d <= safeDay; d++) {
    const label =
      d === safeDay
        ? 'Hari ini'
        : safeDay - d === 1
          ? 'Kemarin'
          : `${safeDay - d} hari lalu`;
    calendarTrail.push(`Hari ${d} = ${getWeekdayName(d)} (${label})`);
  }

  const lines: string[] = [
    'ATURAN WAKTU, NAMA HARI & REFERENSI UCAPAN (TEMPORAL GUARD — ANTI BIAS BASI):',
    `WAKTU KANONIS AKTIF SAAT INI: Hari ke-${safeDay} (${currentWeekday}), Jam ${currentTime} (${currentBand}).`,
    `Kalender Cerita: ${calendarTrail.join(' | ')}.`,
  ];

  if (pastEvents.length > 0) {
    const yesterdayWeekday = getWeekdayName(safeDay - 1);
    lines.push(
      'PEMISAHAN TIMELINE MASA LALU vs STATE SAAT INI (WAJIB DIPATUHI):',
      `- Catatan dari hari sebelumnya (Hari < ${safeDay}) adalah ARSIP MASA LALU yang sudah berlalu, BUKAN kondisi atau kejadian hari ini (${currentWeekday}).`,
      `- Jika peristiwa terjadi KEMARIN (Hari ${safeDay - 1} / ${yesterdayWeekday}): DILARANG menyebutnya "hari ini", "pagi ini", "siang ini", "sore ini", atau "malam ini". Gunakan "kemarin" atau "hari ${yesterdayWeekday}".`,
      `- Jika peristiwa terjadi MALAM KEMARIN (${yesterdayWeekday} malam) atau malam hari lebih lama: DILARANG menyebutnya "tadi malam" atau "semalam" pada ucapan maupun narasi; sebut "malam kemarin", "malam ${yesterdayWeekday}", atau "X malam lalu" / "malam [Nama Hari]".`,
      `- Jika peristiwa terjadi 2+ HARI LALU (misal histori Hari 1 saat sekarang Hari ${safeDay} / ${currentWeekday}): DILARANG keras menyebutnya "hari ini", "kemarin", maupun "tadi malam". Wajib sebut jarak harinya ("${safeDay - 1} hari lalu") atau nama harinya ("hari ${getWeekdayName(1)}" / "malam ${getWeekdayName(1)}").`,
      'Arsip peristiwa dari hari-hari sebelumnya:',
    );
    for (const ev of pastEvents.slice(-8)) {
      lines.push(
        `  * [Giliran #${ev.turnIndex} | Hari ${ev.day} (${ev.weekday}), ${ev.time} — ${ev.relativeLabel} @ ${ev.location}]: ${ev.summary}`,
      );
    }
  } else {
    lines.push(
      `- Ini masih Hari ke-1 (${currentWeekday}). Peristiwa hari ini disebut dengan waktu hari ini (${currentWeekday}), jangan menyebutnya "kemarin".`,
    );
  }

  if (todayEvents.length > 0) {
    lines.push(`Ringkasan kejadian HARI INI (${currentWeekday}, Hari ke-${safeDay}):`);
    for (const ev of todayEvents.slice(-4)) {
      lines.push(
        `  * [Giliran #${ev.turnIndex} | Hari ini ${ev.time} (${ev.timeBand}) @ ${ev.location}]: ${ev.summary}`,
      );
    }
  }

  return lines.join('\n');
}

function countKeywordOverlap(clause: string, keywords: string[]): number {
  let hits = 0;
  for (const kw of keywords) {
    if (containsWordBoundaryToken(clause, kw)) {
      hits++;
    }
  }
  return hits;
}

export function runDeterministicTemporalGuard(
  input: DeterministicTemporalGuardInput,
): DeterministicTemporalGuardResult {
  const currentDay = Math.max(1, Math.floor(Number(input.currentDay) || 1));
  const currentWeekday = getWeekdayName(currentDay);
  const violations: TemporalViolationDetail[] = [];

  let dayRegressionDetected = false;
  if (
    typeof input.draftDay === 'number' &&
    Number.isFinite(input.draftDay) &&
    input.draftDay >= 1 &&
    Math.floor(input.draftDay) < currentDay
  ) {
    dayRegressionDetected = true;
    violations.push({
      type: 'day_regression',
      clause: `mc_state.day=${input.draftDay}`,
      reason: `State draf mundur dari Hari ${currentDay} (${currentWeekday}) ke Hari ${Math.floor(input.draftDay)} (${getWeekdayName(input.draftDay)}).`,
    });
  }

  const pastEvents = input.temporalEvents.filter((ev) => ev.day < currentDay && ev.keywords.length > 0);
  const yesterdayEvents = pastEvents.filter((ev) => ev.dayDiff === 1);
  const olderEvents = pastEvents.filter((ev) => ev.dayDiff >= 2);
  const todayEvents = input.temporalEvents.filter((ev) => ev.day === currentDay && ev.keywords.length > 0);

  const clauseSources: Array<{ speaker?: string; text: string }> = [];
  if (input.draftNarrative) {
    clauseSources.push({ text: input.draftNarrative });
  }
  for (const blk of input.draftBlocks || []) {
    const combined = [blk?.narration, blk?.action, blk?.dialogue]
      .filter((s) => s && s !== '...')
      .join(' ')
      .trim();
    if (combined) {
      clauseSources.push({
        ...(blk?.name ? { speaker: blk.name } : {}),
        text: combined,
      });
    }
  }

  const seenViolationKeys = new Set<string>();
  const addViolation = (v: TemporalViolationDetail) => {
    const key = `${v.type}:${v.matchedEventTurn ?? 0}:${v.speaker ?? 'narration'}`;
    if (!seenViolationKeys.has(key)) {
      seenViolationKeys.add(key);
      violations.push(v);
    }
  };

  for (const src of clauseSources) {
    const sentences = src.text
      .split(/(?<=[.!?])\s+|\n+|;\s*/)
      .map((c) => c.trim())
      .filter(Boolean);

    for (const sentence of sentences) {
      const sentenceHasCausalContrastAnchor =
        /\b(?:sejak|setelah|akibat|berawal\s+dari|berbeda\s+(?:dengan|dari)|dibanding(?:kan)?\s+(?:dengan)?)\b[^.!?;]*\b(?:kemarin|hari\s+lalu|malam\s+lalu|tempo\s+hari|senin|selasa|rabu|kamis|jumat|sabtu|minggu)\b/i.test(
          sentence,
        );

      const subClauses = sentence
        .split(/,\s*|\s+\b(?:dan|lalu|kemudian|tetapi|namun|padahal|sedangkan|sementara)\b\s+/i)
        .map((c) => c.trim())
        .filter(Boolean);

      const clausesToCheck = subClauses.length > 0 ? subClauses : [sentence];

      for (const clause of clausesToCheck) {
        const hasTodayPhrase =
          TODAY_DEICTIC_RE.test(clause) &&
          !/\b(?:bukan|tidak|tak)\s+(?:terjadi\s+)?(?:hari|pagi|siang|sore|malam)\s+ini\b/i.test(
            clause,
          );
        const hasLastNightPhrase =
          LAST_NIGHT_DEICTIC_RE.test(clause) &&
          !/\b(?:bukan|tidak|tak)\s+(?:terjadi\s+)?(?:tadi\s+malam|semalam)\b/i.test(
            clause,
          );
        const hasYesterdayPhrase =
          YESTERDAY_DEICTIC_RE.test(clause) &&
          !/\b(?:bukan|tidak|tak)\s+(?:terjadi\s+)?(?:malam\s+kemarin|kemarin\s+malam|kemarin)\b/i.test(
            clause,
          );

        if (!hasTodayPhrase && !hasLastNightPhrase && !hasYesterdayPhrase) {
          continue;
        }

        const matchesTodayEvent = todayEvents.some(
          (ev) => countKeywordOverlap(clause, ev.keywords) >= 2,
        );
        const matchesYesterdayEvent = yesterdayEvents.some(
          (ev) => countKeywordOverlap(clause, ev.keywords) >= 2,
        );

        // 1. Past event (dayDiff >= 1) mistakenly referred to as "hari ini / pagi ini / siang ini / sore ini / malam ini"
        if (
          hasTodayPhrase &&
          !matchesTodayEvent &&
          !sentenceHasCausalContrastAnchor &&
          !PAST_CONTRAST_ANCHOR_RE.test(clause)
        ) {
          const matchedPast = pastEvents.find(
            (ev) => countKeywordOverlap(clause, ev.keywords) >= 2,
          );
          if (matchedPast) {
            addViolation({
              type: 'past_called_today',
              speaker: src.speaker,
              clause: clause.slice(0, 220),
              matchedEventTurn: matchedPast.turnIndex,
              matchedEventDay: matchedPast.day,
              matchedEventWeekday: matchedPast.weekday,
              reason: `Peristiwa dari Hari ${matchedPast.day} (${matchedPast.weekday}) disebut sebagai "hari ini/waktu ini" saat state aktif berada di Hari ${currentDay} (${currentWeekday}).`,
            });
          }
        }

        // 2. Night from yesterday or older ("malam kemarin" / dayDiff >= 1) mistakenly called "tadi malam" / "semalam"
        if (hasLastNightPhrase) {
          const matchesSameDayPreDawn = todayEvents.some((ev) => {
            const hr = parseHourFromTime(ev.time);
            return hr !== null && hr < 6 && countKeywordOverlap(clause, ev.keywords) >= 2;
          });
          if (!matchesSameDayPreDawn) {
            const matchedPast = pastEvents.find(
              (ev) => countKeywordOverlap(clause, ev.keywords) >= 2,
            );
            if (matchedPast) {
              const suggested =
                matchedPast.dayDiff === 1
                  ? `"malam kemarin" atau "malam ${matchedPast.weekday}"`
                  : `"${matchedPast.dayDiff} malam lalu" atau "malam ${matchedPast.weekday}"`;
              addViolation({
                type: 'past_night_called_last_night',
                speaker: src.speaker,
                clause: clause.slice(0, 220),
                matchedEventTurn: matchedPast.turnIndex,
                matchedEventDay: matchedPast.day,
                matchedEventWeekday: matchedPast.weekday,
                reason: `Peristiwa dari Hari ${matchedPast.day} (${matchedPast.weekday}, ${matchedPast.time}) disebut "tadi malam/semalam"; seharusnya disebut ${suggested}.`,
              });
            }
          }
        }

        // 3. Older event (dayDiff >= 2, e.g., Day 1 at Day 3) mistakenly called "kemarin" / "malam kemarin"
        if (hasYesterdayPhrase && !matchesYesterdayEvent) {
          const matchedOlder = olderEvents.find((ev) => {
            const hasExplicitWeekday = containsWordBoundaryToken(clause, ev.weekday);
            const hasDaysAgoPhrase = /\b\d+\s+(?:hari|malam)\s+lalu\b/i.test(clause);
            return (
              !hasExplicitWeekday &&
              !hasDaysAgoPhrase &&
              countKeywordOverlap(clause, ev.keywords) >= 2
            );
          });
          if (matchedOlder) {
            addViolation({
              type: 'distant_past_called_yesterday',
              speaker: src.speaker,
              clause: clause.slice(0, 220),
              matchedEventTurn: matchedOlder.turnIndex,
              matchedEventDay: matchedOlder.day,
              matchedEventWeekday: matchedOlder.weekday,
              reason: `Peristiwa dari Hari ${matchedOlder.day} (${matchedOlder.weekday}, ${matchedOlder.dayDiff} hari lalu) disebut "kemarin"; seharusnya "${matchedOlder.dayDiff} hari lalu" atau "hari ${matchedOlder.weekday}".`,
            });
          } else if (todayEvents.length > 0 && !matchesYesterdayEvent) {
            const matchedTodayWronglyCalledYesterday = todayEvents.find(
              (ev) => countKeywordOverlap(clause, ev.keywords) >= 2,
            );
            if (
              matchedTodayWronglyCalledYesterday &&
              !PAST_CONTRAST_ANCHOR_RE.test(clause.replace(YESTERDAY_DEICTIC_RE, ''))
            ) {
              addViolation({
                type: 'today_called_yesterday',
                speaker: src.speaker,
                clause: clause.slice(0, 220),
                matchedEventTurn: matchedTodayWronglyCalledYesterday.turnIndex,
                matchedEventDay: matchedTodayWronglyCalledYesterday.day,
                matchedEventWeekday: matchedTodayWronglyCalledYesterday.weekday,
                reason: `Peristiwa yang terjadi hari ini (Hari ${currentDay} / ${currentWeekday}) disebut "kemarin".`,
              });
            }
          }
        }
      }
    }
  }

  const temporalViolationDetected = violations.length > 0;
  return {
    temporalViolationDetected,
    dayRegressionDetected,
    violations,
    shouldRegenerate: temporalViolationDetected,
  };
}
