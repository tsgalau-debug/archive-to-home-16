import { beforeEach, describe, expect, it } from "vitest";
import { inject, resetInjector } from "@/game/ng";
import { GameStateService } from "@/game/game-state.service";
import { ChronosEngineService } from "@/game/chronos-engine.service";
import { EngineService } from "@/game/engine.service";
import { computeMcStateProgression } from "@/game/game-state/mc-progression-reducer";
import {
  applyFactionReputationAdjustment,
  applyNpcTrustAdjustment,
} from "@/game/game-state/npc-faction-reducer";

describe("Edge-Case Hardening: Reducers, Chronos, and Engine", () => {
  beforeEach(() => {
    resetInjector();
  });

  it("preserves 0 HP and 0 SP without resetting to 85/42 and caps corrupted maxExp loops", () => {
    const zeroResult = computeMcStateProgression(
      {
        stats: { hp: 0, maxHp: 100, sp: 0, maxSp: 50 },
        level: 2,
        exp: 10,
        maxExp: 0,
      },
      {
        expGained: 1_000_000,
      },
      "Bertahan di ambang batas."
    );

    expect(zeroResult.nextMcState.stats?.["hp"]).toBe(115); // leveled up -> restored to new maxHp (100 + 15)
    expect(zeroResult.nextMcState.stats?.["maxHp"]).toBe(115);
    expect(zeroResult.nextMcState.level).toBeLessThanOrEqual(52);

    const nonLevelZeroResult = computeMcStateProgression(
      {
        stats: { hp: 0, maxHp: 100, sp: 0, maxSp: 50 },
        level: 1,
        exp: 0,
        maxExp: 100,
      },
      {
        status: "Pingsan",
      },
      "Kondisi tetap kritis."
    );
    expect(nonLevelZeroResult.nextMcState.stats?.["hp"]).toBe(0);
    expect(nonLevelZeroResult.nextMcState.stats?.["sp"]).toBe(0);
  });

  it("rejects non-finite deltas in faction reputation and NPC trust adjustments", () => {
    const factions = {
      Vanguard: { name: "Vanguard", description: "Penjaga", reputation: 10, leader: "Kael" },
    };
    expect(applyFactionReputationAdjustment(factions, "Vanguard", Number.NaN)).toBeNull();
    expect(applyFactionReputationAdjustment(factions, "Vanguard", Infinity)).toBeNull();

    expect(applyNpcTrustAdjustment({ trust: { Lyra: 50 } }, {}, "Lyra", Number.NaN)).toBeNull();
    expect(applyNpcTrustAdjustment({ trust: { Lyra: 50 } }, {}, "Lyra", -Infinity)).toBeNull();
  });

  it("safely parses malformed times and rolls over multi-day jumps in ChronosEngineService", () => {
    const gs = inject(GameStateService);
    const chronos = inject(ChronosEngineService);

    expect(chronos.parseTime("invalid:time")).toBe(0);
    expect(chronos.parseTime("")).toBe(0);

    gs.mcState.time = "23:30";
    gs.mcState.day = 1;
    chronos.advanceTime(Number.NaN, { skipTopologicalSync: true });
    expect(gs.mcState.time).toBe("23:30");
    expect(gs.mcState.day).toBe(1);

    chronos.advanceTime(24 * 60 + 90, { skipTopologicalSync: true });
    expect(gs.mcState.day).toBe(3);
    expect(gs.mcState.time).toBe("01:00");
  });

  it("ignores blank processTurn input and sanitizes malformed narrative_blocks & choices in handleResponse", async () => {
    const gs = inject(GameStateService);
    const engine = inject(EngineService);

    await engine.processTurn("   ");
    expect(engine.isProcessing()).toBe(false);

    const rawResponse = `
      [CHRONOS: Ok]
      \`\`\`json
      {
        "new_full_chronicle_entry": {
          "narrative": "Kael melangkah maju.",
          "narrative_blocks": [
            null,
            { "name": 123, "narration": "Kabut tebal.", "dialogue": null, "action": "Menatap gerbang" }
          ],
          "choices": [
            null,
            { "text": "   " },
            { "text": "Buka gerbang besi perlahan", "weight": "bad" }
          ]
        }
      }
      \`\`\`
    `;

    const outcome = engine.handleResponse(rawResponse);
    expect(outcome.parsedValidJson).toBe(true);
    const latest = gs.chronicle[gs.chronicle.length - 1];
    expect(latest).toBeDefined();
    expect(latest?.narrative_blocks).toEqual([
      { name: "", narration: "Kabut tebal.", dialogue: "", action: "Menatap gerbang" },
    ]);
    expect(latest?.choices?.length).toBeGreaterThan(0);
    expect(latest?.choices?.[0]?.text).toBe("Buka gerbang besi perlahan");
    expect(typeof latest?.choices?.[0]?.weight).toBe("number");
  });
});
