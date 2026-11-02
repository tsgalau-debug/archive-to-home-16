import { useSyncExternalStore } from "react";
import { getEngineVersion, inject, subscribeEngine } from "./ng";
import { GameStateService } from "./game-state.service";
import { EngineService } from "./engine.service";
import { LoreEngineService } from "./rag/lore-engine.service";
import { ChronosEngineService } from "./chronos-engine.service";

/** Re-render whenever any engine signal changes or state ticks. Client-only. */
export function useEngineVersion(): number {
  return useSyncExternalStore(subscribeEngine, getEngineVersion, () => 0);
}

export function useGameState() {
  useEngineVersion();
  return inject(GameStateService);
}
export function useEngine() {
  useEngineVersion();
  return inject(EngineService);
}
export function useLoreEngine() {
  useEngineVersion();
  return inject(LoreEngineService);
}
export function useChronos() {
  useEngineVersion();
  return inject(ChronosEngineService);
}
