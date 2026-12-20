import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { inject, resetInjector } from "@/game/ng";
import { GameStateService } from "@/game/game-state.service";
import { ChronosEngineService } from "@/game/chronos-engine.service";
import { EngineService } from "@/game/engine.service";
import { LoreEngineService } from "@/game/rag/lore-engine.service";
import { GameDatabase } from "@/game/game-state/game-database";
import { computeMcStateProgression } from "@/game/game-state/mc-progression-reducer";
import {
  applyFactionReputationAdjustment,
  applyNpcTrustAdjustment,
} from "@/game/game-state/npc-faction-reducer";
import { reconcileThreeWayBranchMerge } from "@/game/game-state/timeline-branch-reconciler";

describe("Edge-Case Hardening: Persistence, Reducers, Chronos, Engine, and RAG", () => {
  beforeEach(async () => {
    resetInjector();
    try {
      localStorage.clear();
    } catch {
      // ignore
    }
    const db = new GameDatabase();
    await db.sessions.clear();
    await db.stories.clear();
    await db.engineState.clear();
    db.close();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("preserves 0 HP, 0 SP, 0 EXP defaults and caps corrupted maxExp loops", () => {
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
      "Bertahan di ambang batas.",
    );

    expect(zeroResult.nextMcState.stats?.["hp"]).toBe(115);
    expect(zeroResult.nextMcState.stats?.["maxHp"]).toBe(115);
    expect(zeroResult.nextMcState.level).toBeLessThanOrEqual(52);

    const undefinedExpResult = computeMcStateProgression(
      {
        stats: { hp: 0, maxHp: 100, sp: 0, maxSp: 50 },
        level: 1,
        maxExp: 100,
      },
      {
        status: "Pingsan",
      },
      "Kondisi tetap kritis.",
    );
    expect(undefinedExpResult.nextMcState.exp).toBe(0);
    expect(undefinedExpResult.nextMcState.stats?.["hp"]).toBe(0);
    expect(undefinedExpResult.nextMcState.stats?.["sp"]).toBe(0);
  });

  it("tracks duplicate stackable inventory additions and removals accurately by count", () => {
    const addDuplicate = computeMcStateProgression(
      {
        inventory: ["Potion", "Torch"],
      },
      {
        inventory: ["Potion", "Potion", "Torch"],
      },
      "",
    );
    expect(addDuplicate.nextMcState.lastStoryImpact?.itemsAdded).toEqual(["Potion"]);
    expect(addDuplicate.nextMcState.lastStoryImpact?.itemsRemoved).toBeUndefined();

    const removeOneDuplicate = computeMcStateProgression(
      {
        inventory: ["Potion", "Potion", "Torch"],
      },
      {
        inventory: ["Potion", "Torch"],
      },
      "",
    );
    expect(removeOneDuplicate.nextMcState.lastStoryImpact?.itemsAdded).toBeUndefined();
    expect(removeOneDuplicate.nextMcState.lastStoryImpact?.itemsRemoved).toEqual(["Potion"]);
  });

  it("rejects non-finite deltas and preserves zero trust values", () => {
    const factions = {
      Vanguard: { name: "Vanguard", description: "Penjaga", reputation: 10, leader: "Kael" },
    };
    expect(applyFactionReputationAdjustment(factions, "Vanguard", Number.NaN)).toBeNull();
    expect(applyFactionReputationAdjustment(factions, "Vanguard", Infinity)).toBeNull();

    expect(applyNpcTrustAdjustment({ trust: { Lyra: 50 } }, {}, "Lyra", Number.NaN)).toBeNull();
    expect(applyNpcTrustAdjustment({ trust: { Lyra: 50 } }, {}, "Lyra", -Infinity)).toBeNull();

    const fromZero = applyNpcTrustAdjustment({ trust: { Lyra: 0 } }, {}, "Lyra", 5);
    expect(fromZero?.nextMcState.trust?.["Lyra"]).toBe(5);
  });

  it("safely parses malformed times, handles day=0 rollover, and detects exact 24-hour progression", () => {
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

    // day = 0 normalizes to baseDay=1 before rollover -> day 2
    gs.mcState.day = 0;
    gs.mcState.time = "23:50";
    chronos.advanceTime(20, { skipTopologicalSync: true });
    expect(gs.mcState.day).toBe(2);
    expect(gs.mcState.time).toBe("00:10");

    // 24-hour jump triggers day progression even when HH:MM stays identical
    const logLenBefore = gs.logs.length;
    gs.mcState.day = 2;
    gs.mcState.time = "08:00";
    chronos.advanceTime(24 * 60, { skipTopologicalSync: true });
    expect(gs.mcState.day).toBe(3);
    expect(gs.mcState.time).toBe("08:00");
    expect(gs.logs.length).toBeGreaterThan(logLenBefore);
  });

  it("ignores blank processTurn input, preserves activeLoreKeys on omission, and does not insert fake turns on error", async () => {
    const gs = inject(GameStateService);
    const engine = inject(EngineService);

    await engine.processTurn("   ");
    expect(engine.isProcessing()).toBe(false);

    gs.activeLoreKeys = ["lore_key_1", "lore_key_2"];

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
    expect(gs.activeLoreKeys).toEqual(["lore_key_1", "lore_key_2"]);

    const countBeforeError = gs.chronicle.length;
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ error: "Upstream 503 unavailable" }), {
        status: 503,
        headers: { "Content-Type": "application/json" },
      }),
    );

    await engine.processTurn("Masuki menara");
    expect(gs.chronicle.length).toBe(countBeforeError);
    expect(engine.lastError()).toContain("Upstream 503 unavailable");
    expect(engine.lastFailedChoice()).toBe("Masuki menara");
  });

  it("extracts entity references using word boundaries so substrings like Ali inside Kualitas do not match", () => {
    const gs = inject(GameStateService);
    const engine = inject(EngineService);
    gs.npcStates = {
      Ali: { nama: "Ali", peran: "Pedagang" },
      Kael: { nama: "Kael", peran: "Penjaga" },
    };

    const extract = (engine as unknown as { _extractEntities: (s: string) => string[] })._extractEntities.bind(engine);
    const matchedNoise = extract("Kualitas udara di aliansi ini sangat baik.");
    expect(matchedNoise).not.toContain("Ali");

    const matchedReal = extract("Berbicara dengan Ali mengenai Kael.");
    expect(matchedReal).toContain("Ali");
    expect(matchedReal).toContain("Kael");
  });

  it("serializes concurrent saveState writes, avoids resurrecting deleted active story, and resets corrupted target session on switchStory", async () => {
    const gs = inject(GameStateService);
    await gs.loadState();

    const firstId = gs.activeStoryId();
    const secondId = await gs.createNewStory({
      title: "Kisah Kedua",
      mcName: "Sora",
      mcTitle: "Penjaga",
      worldSetting: "Kota Langit",
      locationName: "Dermaga Awan",
      initialWeapon: "Tombak Angin",
      characterArchetype: "scout",
      prologuePrompt: "Menatap langit senja.",
    });

    // Concurrent saves coalesce and keep latest state
    gs.mcState.locationName = "Menara Utara";
    const p1 = gs.saveState();
    gs.mcState.locationName = "Menara Selatan";
    const p2 = gs.saveState();
    await Promise.all([p1, p2]);

    const savedSession = await gs.db.sessions.get(secondId);
    expect(savedSession?.state.mcState.locationName).toBe("Menara Selatan");

    // Delete active story -> switches to remaining story without resurrecting deleted row
    await gs.deleteStory(secondId);
    expect(gs.activeStoryId()).toBe(firstId);
    expect(await gs.db.sessions.get(secondId)).toBeUndefined();
    expect(await gs.db.stories.get(secondId)).toBeUndefined();

    // Create third story, delete its session payload in DB to simulate corruption, then switch to it
    const thirdId = await gs.createNewStory({
      title: "Kisah Ketiga",
      mcName: "Aria",
      mcTitle: "Penyair",
      worldSetting: "Lembah Kabut",
      locationName: "Balai Musik",
      initialWeapon: "Kecapi Perak",
      characterArchetype: "diplomat",
      prologuePrompt: "Memetik dawai di beranda.",
    });
    await gs.switchStory(firstId);
    gs.chronicle.push({
      narrative: "Adegan dari cerita pertama",
      narrative_blocks: [],
      choices: [],
    });
    await gs.db.sessions.delete(thirdId);

    await gs.switchStory(thirdId);
    expect(gs.activeStoryId()).toBe(thirdId);
    expect(gs.mcState.name).toBe("Aria");
    expect(gs.chronicle).toEqual([]);
  });

  it("reconcileThreeWayBranchMerge deduplicates repeated turns and respects !trunkPriority", () => {
    const baseTurn = { narrative: "Pembuka", narrative_blocks: [], choices: [] };
    const branchTurn = { narrative: "Cabang baru", narrative_blocks: [], choices: [] };

    const merged = reconcileThreeWayBranchMerge(
      {
        chronicle: [baseTurn, branchTurn],
        mcState: { name: "Kael", stats: { hp: 100 }, inventory: ["Pedang"], trust: { Aria: 80 } },
        npcStates: {
          Aria: { nama: "Aria", peran: "Penyair" },
        },
        npcSchedules: {},
        factions: {
          Guild: { name: "Guild", description: "Serikat", reputation: 45 },
        },
        quests: {},
        combat: { inCombat: false, enemies: [], advantage: "neutral" },
        knowledgeGraph: {},
        knowledgeWeights: {},
        activeLoreKeys: [],
        logs: [],
        storySummary: "",
        ancestorSnapshot: {
          chronicleLength: 1,
          mcState: { name: "Kael", stats: { hp: 100 }, inventory: ["Pedang"], trust: {} },
          npcStates: {},
          npcSchedules: {},
          factions: {
            Guild: { name: "Guild", description: "Serikat", reputation: 15 },
          },
          knowledgeGraph: {},
          knowledgeWeights: {},
          quests: {},
        },
      },
      {
        chronicle: [baseTurn, branchTurn],
        mcState: { name: "Kael", stats: { hp: 100 }, inventory: ["Pedang"], trust: {} },
        npcStates: {},
        npcSchedules: {},
        factions: {
          Guild: { name: "Guild", description: "Serikat", reputation: 15 },
        },
        quests: {},
        combat: { inCombat: false, enemies: [], advantage: "neutral" },
        knowledgeGraph: {},
        knowledgeWeights: {},
        activeLoreKeys: [],
        logs: [],
        storySummary: "",
      },
      "branch-1",
      "trunk",
      false,
    );

    expect(merged.chronicle.length).toBe(2);
    expect(merged.factions["Guild"]?.reputation).toBe(45);
    expect(merged.mcState.trust?.["Aria"]).toBe(80);
  });

  it("LoreEngineService does not mutate input arrays and preserves 0 trust during choice scoring", async () => {
    const gs = inject(GameStateService);
    const lore = inject(LoreEngineService);

    const entities = ["Zeta", "Alpha"];
    const tags = ["night", "combat"];
    await lore.getContextSnippet("Gerbang", entities, tags, "Periksa gerbang");
    expect(entities).toEqual(["Zeta", "Alpha"]);
    expect(tags).toEqual(["night", "combat"]);

    gs.npcStates = {
      Kael: { nama: "Kael", peran: "Penjaga" },
    };
    gs.mcState.trust = { Kael: 0 };

    const scoredZero = lore.scoreChoices([
      { id: "1", text: "Sapa Kael", weight: 0.5, targetEntity: "Kael" },
    ]);
    gs.mcState.trust = { Kael: 50 };
    const scoredFifty = lore.scoreChoices([
      { id: "1", text: "Sapa Kael", weight: 0.5, targetEntity: "Kael" },
    ]);

    expect(scoredFifty[0]!.weight).toBeGreaterThan(scoredZero[0]!.weight);
  });

  it("aborts in-flight processTurn on story switch-back or reset via stateEpoch and rejects unparseable LLM turns without committing synthetic filler", async () => {
    const gs = inject(GameStateService);
    const engine = inject(EngineService);
    await gs.loadState();
    const storyA = gs.activeStoryId();

    const storyB = await gs.createNewStory({
      title: "Cerita B",
      mcName: "Bima",
      mcTitle: "Pengawal",
      worldSetting: "Benteng",
      locationName: "Menara Timur",
      initialWeapon: "Perisai",
      characterArchetype: "balanced",
      prologuePrompt: "Berjaga di menara.",
    });
    await gs.switchStory(storyA);

    let resolveTurn!: (res: Response) => void;
    vi.spyOn(globalThis, "fetch").mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          resolveTurn = resolve;
        }),
    );

    const turnPromise = engine.processTurn("Periksa gerbang");
    // Switch A -> B -> A while fetch is in flight
    await gs.switchStory(storyB);
    await gs.switchStory(storyA);

    const countBeforeResolve = gs.chronicle.length;
    resolveTurn(
      new Response(
        JSON.stringify({
          text: `Monolog\n\`\`\`json\n${JSON.stringify({
            new_full_chronicle_entry: {
              narrative: "Respons basi dari epoch sebelumnya.",
              narrative_blocks: [],
              choices: [{ id: "C-1", text: "Lanjut", weight: 0.8 }],
            },
          })}\n\`\`\``,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    await turnPromise;
    expect(gs.chronicle.length).toBe(countBeforeResolve);
    expect(engine.lastError()).toBeNull();

    // Unparseable JSON output must fail cleanly with Retry state instead of committing synthetic narrative
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({ text: "Narasi terpotong tanpa blok JSON sama sekali..." }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    await engine.processTurn("Tanyakan penjaga");
    expect(gs.chronicle.length).toBe(countBeforeResolve);
    expect(engine.lastError()).toContain("JSON");
    expect(engine.lastFailedChoice()).toBe("Tanyakan penjaga");

    // Balanced brace extraction ignores {foo} in monologue before actual unfenced JSON
    const balancedOutcome = engine.handleResponse(
      `[CHRONOS: {catatan_internal}] {"new_full_chronicle_entry":{"narrative":"Penjaga mengangguk.","narrative_blocks":[],"choices":[{"id":"C-1","text":"Masuk","weight":0.8}]}}`,
    );
    expect(balancedOutcome.parsedValidJson).toBe(true);
    expect(gs.chronicle.at(-1)?.narrative).toBe("Penjaga mengangguk.");
  });

  it("syncs ChronosEngine baseline on story switch and resolves morning rollover vs same-day backward clocks safely", async () => {
    const gs = inject(GameStateService);
    const chronos = inject(ChronosEngineService);
    await gs.loadState();

    const storyA = gs.activeStoryId();
    gs.mcState.day = 5;
    gs.mcState.time = "22:00";
    chronos.syncBaseline();

    const storyB = await gs.createNewStory({
      title: "Cerita Pagi",
      mcName: "Lina",
      mcTitle: "Kurir",
      worldSetting: "Desa",
      locationName: "Balai Desa",
      initialWeapon: "Tongkat",
      characterArchetype: "scout",
      prologuePrompt: "Pagi yang cerah.",
    });
    gs.npcStates = {
      NPC_BUDI: { nama: "Budi", peran: "Pedagang", lokasi: "Pasar Pagi" },
    };
    gs.ensureAllNpcSchedules("Balai Desa");
    const locBefore = gs.npcStates["NPC_BUDI"]?.lokasi;

    // advanceTime(0) right after switch must NOT see stale Day 5 / 22:00 from storyA
    chronos.advanceTime(0, { skipTopologicalSync: true });
    expect(gs.mcState.day).toBe(1);
    expect(gs.mcState.time).toBe("08:00");
    expect(gs.npcStates["NPC_BUDI"]?.lokasi).toBe(locBefore);
    expect(storyA).not.toBe(storyB);

    const { resolveTemporalProgression } = await import("@/game/game-state/mc-progression-reducer");
    const morningRollover = resolveTemporalProgression("22:00", 2, "06:30");
    expect(morningRollover.resolvedDay).toBe(3);
    expect(morningRollover.resolvedTime).toBe("06:30");

    const sameDayClamped = resolveTemporalProgression("14:00", 2, "09:00", 2);
    expect(sameDayClamped.resolvedDay).toBe(2);
    expect(sameDayClamped.resolvedTime).toBe("14:00");
  });

  it("hardens MC/Faction reducers against level-up heal overwrite, blind field injection, 0/NaN consumption, stacked item drop, and unbounded faction rep", async () => {
    const { consumeInventoryItem, dropMcItem } = await import("@/game/game-state/mc-progression-reducer");
    const { mergeFactionUpdates } = await import("@/game/game-state/npc-faction-reducer");

    // Level-up full heal must not be overwritten by echoed template stats.hp=85, and protected fields must persist
    const lvlRes = computeMcStateProgression(
      {
        name: "Reno",
        title: "Pengawal",
        equipped: { weapon: "Pedang Baja" },
        level: 1,
        exp: 90,
        maxExp: 100,
        stats: { hp: 50, maxHp: 100, sp: 20, maxSp: 50 },
        trust: { Sinta: "60" },
      },
      {
        name: "Hacker",
        equipped: { weapon: "Kayu" },
        expGained: 20,
        stats: { hp: 85, sp: 42 },
        trust: { Sinta: "invalid-text" as unknown as number },
      },
      "Reno naik tingkat.",
    );
    expect(lvlRes.nextMcState.level).toBe(2);
    expect(lvlRes.nextMcState.stats?.["hp"]).toBe(115);
    expect(lvlRes.nextMcState.stats?.["sp"]).toBe(58);
    expect(lvlRes.nextMcState.name).toBe("Reno");
    expect(lvlRes.nextMcState.equipped?.weapon).toBe("Pedang Baja");
    expect(lvlRes.nextMcState.expGained).toBeUndefined();
    expect(lvlRes.nextMcState.trust?.["Sinta"]).toBe(60);

    // consumeInventoryItem preserves string "0" HP and avoids NaN
    const zeroConsumable = consumeInventoryItem(
      { inventory: ["Ransum"], stats: { hp: "0", maxHp: 100, sp: "0", maxSp: 50 } },
      "Ransum",
    );
    expect(zeroConsumable.success).toBe(true);
    expect(zeroConsumable.nextMcState?.stats?.["hp"]).toBe(30);
    expect(zeroConsumable.nextMcState?.stats?.["sp"]).toBe(20);

    // dropMcItem keeps equipped gear if another duplicate remains in inventory
    const dropDup = dropMcItem(
      { inventory: ["Belati", "Belati"], equipped: { weapon: "Belati" } },
      "Belati",
    );
    expect(dropDup.nextMcState?.inventory).toEqual(["Belati"]);
    expect(dropDup.nextMcState?.equipped?.weapon).toBe("Belati");

    const facRes = mergeFactionUpdates({}, [
      { name: "Guild", description: "Serikat", reputation: 999 },
      { name: "Bandit", description: "Perampok", reputation: Number.NaN },
    ]);
    expect(facRes.nextFactions["Guild"]?.reputation).toBe(100);
    expect(facRes.nextFactions["Bandit"]?.reputation).toBe(0);
  });

  it("preserves nested parent turns & stackable inventory counts on branch merge and invalidates KG cache on in-place fact edits", async () => {
    const t0 = { narrative: "Turn 0", narrative_blocks: [], choices: [] };
    const tParent = { narrative: "Turn Parent B", narrative_blocks: [], choices: [] };
    const tChild = { narrative: "Turn Child C", narrative_blocks: [], choices: [] };

    // Nested child branch forked at length 2 merged directly into trunk (length 1)
    const nestedMerged = reconcileThreeWayBranchMerge(
      {
        chronicle: [t0, tParent, tChild],
        mcState: { inventory: ["Pedang", "Ransum", "Ransum", "Ransum"], trust: {} },
        npcStates: {},
        npcSchedules: {},
        factions: {},
        quests: {},
        combat: { inCombat: false, enemies: [], advantage: "neutral" },
        knowledgeGraph: {},
        knowledgeWeights: {},
        activeLoreKeys: [],
        logs: [],
        storySummary: "",
        ancestorSnapshot: {
          chronicleLength: 2,
          mcState: { inventory: ["Pedang", "Ransum"], trust: {} },
          npcStates: {},
          npcSchedules: {},
          factions: {},
          knowledgeGraph: {},
          knowledgeWeights: {},
          quests: {},
        },
      },
      {
        chronicle: [t0],
        mcState: { inventory: ["Pedang", "Ransum"], trust: {} },
        npcStates: {},
        npcSchedules: {},
        factions: {},
        quests: {},
        combat: { inCombat: false, enemies: [], advantage: "neutral" },
        knowledgeGraph: {},
        knowledgeWeights: {},
        activeLoreKeys: [],
        logs: [],
        storySummary: "",
      },
      "branch-child",
      "trunk",
      true,
    );
    expect(nestedMerged.chronicle.map((c) => c.narrative)).toEqual(["Turn 0", "Turn Parent B", "Turn Child C"]);
    expect(nestedMerged.mcState.inventory).toEqual(["Pedang", "Ransum", "Ransum", "Ransum"]);

    // Guard correction directive never emits empty numbered steps
    const { buildGuardCorrectionDirective } = await import("@/game/game-state/epistemic-scene-guard");
    const directive = buildGuardCorrectionDirective(
      {
        leakDetected: false,
        presenceMismatchDetected: false,
        temporalViolationDetected: false,
        currentDay: 2,
        currentTime: "10:00",
      },
      [],
      "Balai Kota",
      [],
    );
    expect(directive).toContain("1. PENYELARASAN ULANG KONSISTENSI ADEGAN");

    // Multi-entry legacy chronicle without explicit day tags anchors to fallbackCurrentDay
    const { resolveChronicleEntriesTemporalCoords } = await import("@/game/game-state/temporal-speech-guard");
    const legacyCoords = resolveChronicleEntriesTemporalCoords(
      [{ narrative: "Entri 1" }, { narrative: "Entri 2" }],
      4,
      "11:00",
    );
    expect(legacyCoords.map((c) => c.day)).toEqual([4, 4]);

    // LoreEngineService KG cache invalidates on in-place fact edit without count change
    const gs = inject(GameStateService);
    const lore = inject(LoreEngineService);
    gs.knowledgeGraph = { Kael: ["Penjaga gerbang utara"] };
    (lore as unknown as { isReady: { set: (v: boolean) => void }; dispatch: (a: string, p: unknown) => Promise<unknown> }).isReady.set(true);
    const dispatchSpy = vi
      .spyOn(lore as unknown as { dispatch: (a: string, p: unknown) => Promise<unknown> }, "dispatch")
      .mockImplementation(async (_a, p) => {
        const req = p as { location: string };
        return {
          snippet: `ctx:${req.location}:${gs.knowledgeGraph["Kael"]?.[0]}`,
          retrieved: [],
          elapsed: 1,
          decision: null,
        };
      });

    const firstCtx = await lore.getContextSnippet("Gerbang", ["Kael"], ["siang"], "Bicara");
    gs.knowledgeGraph = { Kael: ["Pengkhianat kerajaan"] };
    const secondCtx = await lore.getContextSnippet("Gerbang", ["Kael"], ["siang"], "Bicara");
    expect(dispatchSpy).toHaveBeenCalledTimes(2);
    expect(firstCtx).toContain("Penjaga gerbang utara");
    expect(secondCtx).toContain("Pengkhianat kerajaan");
  });
});
