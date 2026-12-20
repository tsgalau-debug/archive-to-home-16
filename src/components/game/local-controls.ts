import { useState } from "react";
import type { GameStateService } from "@/game/game-state.service";
import { getEffectiveGearBonuses } from "@/game/character/character.types";

// React-backed local controls; service signals remain owned by the engine.
export function useLocalSignal<T>(initial: T) {
  const [value, set] = useState(initial);
  return Object.assign(() => value, { set });
}

export function useControl<T>(initial: T) {
  const [value, setValue] = useState(initial);
  return { value, setValue };
}

export function useGearBonuses(gameState: GameStateService) {
  gameState.stateVersion();
  return getEffectiveGearBonuses(
    gameState.mcState.equipped,
    gameState.mcState.inventory,
  );
}
