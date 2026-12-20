import type {
  FactionState,
  NpcDailySchedule,
  NpcState,
  QuestState
} from '../game-state.types';

export interface WorldGenesisOutput {
  factions: Record<string, FactionState>;
  knowledgeGraph: Record<string, string[]>;
  npcStates: Record<string, NpcState>;
  npcSchedules?: Record<string, NpcDailySchedule>;
  activeLoreKeys: string[];
  quests: Record<string, QuestState>;
  initialTrust: Record<string, number>;
  locationId: string;
  initialLogs: string[];
}

export function capitalizeWords(str: string): string {
  return str
    .split(/\s+/)
    .map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}
