import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { inject, resetInjector } from "@/game/ng";
import { GameStateService } from "@/game/game-state.service";
import { EngineService } from "@/game/engine.service";
import { GameDatabase } from "@/game/game-state/game-database";
import { buildScopedSystemRules } from "@/game/system-rules";
import {
  collectTemporalChronicleEvents,
  describeRelativeDayLabel,
  formatDayWithWeekday,
  getWeekdayName,
  resolveChronicleEntriesTemporalCoords,
  runDeterministicTemporalGuard,
} from "@/game/game-state/temporal-speech-guard";
import { clearServerAiCooldowns } from "@/server-lib/turn-helpers";
import { getDecisionsClient } from "@/server-lib/gemini-client";
import { Route as GuardRoute } from "@/routes/api/guard";
import { EngineLog } from "@/components/game/EngineLog";
import { RagDiagnostics } from "@/components/game/RagDiagnostics";
import { Story } from "@/components/game/Story";
import { NpcMap } from "@/components/game/NpcMap";
import GameApp from "@/components/game/GameApp";

describe("Temporal & Speech Guard, Weekday Mapping, and Timeline Separation", () => {
  const originalGeminiKey = process.env["GEMINI_API_KEY"];

  beforeEach(async () => {
    resetInjector();
    clearServerAiCooldowns();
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
    clearServerAiCooldowns();
    vi.restoreAllMocks();
    if (originalGeminiKey === undefined) {
      delete process.env["GEMINI_API_KEY"];
    } else {
      process.env["GEMINI_API_KEY"] = originalGeminiKey;
    }
  });

  it("maps day numbers deterministically to Indonesian weekday names and relative labels", () => {
    expect(getWeekdayName(1)).toBe("Senin");
    expect(getWeekdayName(2)).toBe("Selasa");
    expect(getWeekdayName(3)).toBe("Rabu");
    expect(getWeekdayName(7)).toBe("Minggu");
    expect(getWeekdayName(8)).toBe("Senin");
    expect(formatDayWithWeekday(3)).toBe("Hari 3 (Rabu)");

    expect(describeRelativeDayLabel(3, "10:00", 3)).toBe("Hari ini (Rabu pagi)");
    expect(describeRelativeDayLabel(2, "21:30", 3)).toBe("Malam kemarin (Selasa malam)");
    expect(describeRelativeDayLabel(1, "14:00", 3)).toBe("2 hari lalu (Senin siang)");

    const rules = buildScopedSystemRules({
      mcState: { day: 3, time: "09:15" },
    });
    const worldClock = (rules.system_core as { world_clock?: { current_weekday?: string } }).world_clock;
    expect(worldClock?.current_weekday).toBe("Rabu");

    // Legacy chronicle entries missing day/time inherit monotonically
    const coords = resolveChronicleEntriesTemporalCoords([
      { narrative: "Pembukaan cerita.", mc_state: { day: 1, time: "08:00" } },
      { narrative: "Makan siang tanpa tag hari.", mc_state: {} },
      { narrative: "Pagi di hari ketiga.", mc_state: { day: 3, time: "09:00" } },
    ]);
    expect(coords.map((c) => [c.day, c.weekday])).toEqual([
      [1, "Senin"],
      [1, "Senin"],
      [3, "Rabu"],
    ]);
  });

  it("rejects calling yesterday's event 'hari ini', calling yesterday's night 'tadi malam', and calling Day 1 'hari ini'/'kemarin' on Day 3", () => {
    const chronicle = [
      {
        narrative: "Pada Hari 1 siang, Reno menemukan kunci brankas perak di ruang arsip.",
        sceneLocation: "Ruang Arsip",
        mc_state: { day: 1, time: "13:00", action: "Menemukan kunci brankas perak" },
      },
      {
        narrative: "Pada malam Hari 2, gudang pelabuhan terbakar hebat di dekat dermaga.",
        sceneLocation: "Dermaga Selatan",
        mc_state: { day: 2, time: "21:30", action: "Menyaksikan gudang pelabuhan terbakar" },
      },
      {
        narrative: "Pagi ini di Hari 3, Reno membeli roti hangat di pasar kota.",
        sceneLocation: "Pasar Kota",
        mc_state: { day: 3, time: "08:00", action: "Membeli roti hangat" },
      },
    ];

    const temporalEvents = collectTemporalChronicleEvents(chronicle, 3, "09:00", ["Reno"]);
    expect(temporalEvents).toHaveLength(3);

    // Case A: Yesterday night (Day 2 21:30) wrongly called "tadi malam" + Day 1 called "kemarin" + Day 2 called "hari ini"
    const badResult = runDeterministicTemporalGuard({
      currentDay: 3,
      currentTime: "09:00",
      temporalEvents,
      draftDay: 2, // day regression too
      draftNarrative: "Reno berbicara dengan Sinta di Pasar Kota.",
      draftBlocks: [
        {
          name: "Sinta",
          narration: "Sinta menoleh serius.",
          dialogue:
            "Tadi malam gudang pelabuhan terbakar hebat! Kemarin kau menemukan kunci brankas perak, dan hari ini gudang pelabuhan terbakar itu bikin panik.",
          action: "Bertanya",
        },
      ],
    });

    expect(badResult.temporalViolationDetected).toBe(true);
    expect(badResult.dayRegressionDetected).toBe(true);
    expect(badResult.shouldRegenerate).toBe(true);
    const types = badResult.violations.map((v) => v.type);
    expect(types).toContain("day_regression");
    expect(types).toContain("past_night_called_last_night");
    expect(types).toContain("distant_past_called_yesterday");

    // Case B: Day 1 event wrongly called "hari ini" on Day 3
    const day1CalledToday = runDeterministicTemporalGuard({
      currentDay: 3,
      currentTime: "09:00",
      temporalEvents,
      draftDay: 3,
      draftNarrative: "Hari ini Reno menemukan kunci brankas perak di ruang arsip.",
      draftBlocks: [],
    });
    expect(day1CalledToday.temporalViolationDetected).toBe(true);
    expect(day1CalledToday.violations.some((v) => v.type === "past_called_today")).toBe(true);

    // Case C: Accurate temporal references & weekday names pass cleanly, as does contrast phrasing
    const accurateResult = runDeterministicTemporalGuard({
      currentDay: 3,
      currentTime: "09:00",
      temporalEvents,
      draftDay: 3,
      draftNarrative: "Pagi ini Reno masih membawa roti hangat.",
      draftBlocks: [
        {
          name: "Sinta",
          narration: "Sinta mengangguk pelan.",
          dialogue:
            "Malam kemarin gudang pelabuhan terbakar hebat. Dua hari lalu pada hari Senin kau menemukan kunci brankas perak itu, dan sejak kejadian kemarin hari ini suasana pasar lebih tegang.",
          action: "Mengamati pasar",
        },
      ],
    });
    expect(accurateResult.temporalViolationDetected).toBe(false);
    expect(accurateResult.violations).toHaveLength(0);
  });

  it("separates past chronicle snapshots from active state in prompts and regenerates 1x on temporal speech violation", async () => {
    const gs = inject(GameStateService);
    const engine = inject(EngineService);
    gs.mcState = {
      ...gs.mcState,
      name: "Reno",
      location: "PASAR",
      locationName: "Pasar Kota",
      time: "09:00",
      day: 3,
      inventory: ["Roti Hangat"],
    };
    gs.npcStates = {
      NPC_SINTA: {
        nama: "Sinta",
        lokasi: "Pasar Kota",
        aktivitas: "Berbelanja rempah",
        status: "Healthy",
      },
    };
    gs.chronicle = [
      {
        narrative: "Pada malam Hari 2, Sinta dan Reno melihat gudang pelabuhan meledak disertai asap hitam.",
        sceneLocation: "Dermaga Selatan",
        witnesses: ["Sinta"],
        visibility: "local",
        mc_state: {
          day: 2,
          time: "22:00",
          locationName: "Dermaga Selatan",
          action: "Melihat gudang pelabuhan meledak",
          inventory: ["Lentera Tua"],
          stats: { stamina: 20 },
        },
        npc_state: [{ nama: "Sinta", lokasi: "Dermaga Selatan", status: "Terkejut" }],
      },
    ];

    let turnCallCount = 0;
    let firstPrompt = "";
    let retryPrompt = "";
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : "";
      if (url.endsWith("/api/turn")) {
        turnCallCount++;
        const rawBody = init?.body ? JSON.parse(String(init.body)) : {};
        if (turnCallCount === 1) {
          firstPrompt = String(rawBody.prompt || "");
          return new Response(
            JSON.stringify({
              text: `Monolog\n\`\`\`json\n${JSON.stringify({
                new_full_chronicle_entry: {
                  narrative: "Sinta menghampiri Reno di Pasar Kota.",
                  narrative_blocks: [
                    {
                      name: "Sinta",
                      narration: "Sinta berbisik cemas.",
                      dialogue: "Kau dengar gudang pelabuhan meledak tadi malam? Kacau sekali!",
                      action: "Menghampiri Reno",
                    },
                  ],
                  mc_state: { locationName: "Pasar Kota", time: "09:15", day: 3 },
                  npc_state: [{ nama: "Sinta", lokasi: "Pasar Kota", status: "Healthy" }],
                  choices: [{ id: "C-1", text: "Menenangkan Sinta", weight: 0.8 }],
                },
              })}\n\`\`\``,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }

        retryPrompt = String(rawBody.prompt || "");
        return new Response(
          JSON.stringify({
            text: `Monolog\n\`\`\`json\n${JSON.stringify({
              new_full_chronicle_entry: {
                narrative: "Sinta menghampiri Reno dengan wajah letih di hari Rabu ini.",
                narrative_blocks: [
                  {
                    name: "Sinta",
                    narration: "Sinta menarik napas dalam.",
                    dialogue: "Gudang pelabuhan meledak malam kemarin di hari Selasa, dan dampaknya masih terasa pagi ini.",
                    action: "Menghampiri Reno",
                  },
                ],
                mc_state: { locationName: "Pasar Kota", time: "09:15", day: 3 },
                npc_state: [{ nama: "Sinta", lokasi: "Pasar Kota", status: "Healthy" }],
                choices: [{ id: "C-1", text: "Membahas langkah selanjutnya", weight: 0.85 }],
              },
            })}\n\`\`\``,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (url.endsWith("/api/guard")) {
        return new Response(
          JSON.stringify({
            mode: "decisions-api",
            leakDetected: false,
            presenceMismatchDetected: false,
            temporalViolationDetected: turnCallCount === 1,
            temporalProbability: turnCallCount === 1 ? 0.91 : 0.08,
            temporalConfidence: 0.9,
            severityScore: turnCallCount === 1 ? 2.1 : 0,
            recommendedRepair: turnCallCount === 1 ? "regenerate_with_guard" : "none",
            shouldRegenerate: turnCallCount === 1,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      return new Response("{}", { status: 404 });
    });

    await engine.processTurn("Menyapa Sinta di pasar");

    expect(turnCallCount).toBe(2);
    // Verify prompt separation: active weekday present, historical state blob stripped from Recent Chronicle
    expect(firstPrompt).toContain("Hari ke-3 (Rabu)");
    expect(firstPrompt).toContain("ARSIP MASA LALU");
    expect(firstPrompt).toContain("[T-1 | Hari 2 (Selasa), 22:00 — Malam kemarin (Selasa malam)]");
    expect(firstPrompt).not.toContain("Lentera Tua");

    // Verify retry received explicit temporal correction directive
    expect(retryPrompt).toContain("PELANGGARAN KRONOLOGI WAKTU & UCAPAN");
    expect(gs.chronicle[1]?.sceneWeekday).toBe("Rabu");
    expect(gs.guardAudits[0]?.temporalViolationDetected).toBe(true);
    expect(gs.guardAudits[0]?.currentDayLabel).toBe("Hari 3 (Rabu)");
    expect(gs.guardAudits[0]?.regenerated).toBe(true);
    expect(gs.logs.some((l) => l.includes("[Temporal Guard]"))).toBe(true);
  });

  it("evaluates temporal_reference_violation via /api/guard Decisions API", async () => {
    process.env["GEMINI_API_KEY"] = "test-temporal-decisions-key";
    const client = getDecisionsClient()!;
    const createSpy = vi.spyOn(client.decisions, "create").mockResolvedValue({
      answers: {
        npc_knowledge_leak: { type: "noul", noul: 0.05, confidence: 0.92 },
        npc_presence_mismatch: { type: "noul", noul: 0.04, confidence: 0.92 },
        temporal_reference_violation: { type: "noul", noul: 0.89, confidence: 0.91 },
        scene_npc_continuity_severity: { type: "score", score: 1.75, confidence: 0.88 },
        recommended_repair: { type: "choice", choice: "regenerate_with_guard", confidence: 0.9 },
      },
    } as unknown as Awaited<ReturnType<typeof client.decisions.create>>);

    const guardHandlers = (
      GuardRoute as unknown as {
        options: {
          server: {
            handlers: { POST: (ctx: { request: Request }) => Promise<Response> };
          };
        };
      }
    ).options.server.handlers;

    const res = await guardHandlers.POST({
      request: new Request("http://localhost/api/guard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mcName: "Reno",
          currentLocation: "Pasar Kota",
          currentDay: 3,
          currentWeekday: "Rabu",
          currentTime: "09:00",
          playerChoice: "Berbicara dengan Sinta",
          temporalHistory: [
            {
              turnIndex: 1,
              day: 1,
              weekday: "Senin",
              time: "14:00",
              relativeLabel: "2 hari lalu (Senin siang)",
              summary: "Reno menemukan peti rahasia di ruang arsip.",
            },
          ],
          draftNarrative: "Sinta tersenyum.",
          draftBlocks: [
            {
              name: "Sinta",
              narration: "Sinta menunjuk catatan.",
              dialogue: "Hari ini kau baru menemukan peti rahasia di ruang arsip, kan?",
              action: "Bertanya",
            },
          ],
        }),
      }),
    });

    expect(res.status).toBe(200);
    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(createSpy.mock.calls[0]?.[0]?.model).toBe("gemini-decision-2");
    const json = (await res.json()) as {
      temporalViolationDetected?: boolean;
      temporalProbability?: number;
      shouldRegenerate?: boolean;
      recommendedRepair?: string;
    };
    expect(json.temporalViolationDetected).toBe(true);
    expect(json.temporalProbability).toBe(0.89);
    expect(json.shouldRegenerate).toBe(true);
    expect(json.recommendedRepair).toBe("regenerate_with_guard");
  });

  it("displays weekday names and temporal audit metrics across UI views", () => {
    const gs = inject(GameStateService);
    gs.mcState = {
      ...gs.mcState,
      name: "Reno",
      day: 3,
      time: "09:15",
      location: "PASAR",
      locationName: "Pasar Kota",
    };
    gs.chronicle = [
      {
        narrative: "Hari pertama di dermaga.",
        mc_state: { day: 1, time: "08:00", locationName: "Dermaga" },
        narrative_blocks: [{ name: "Narator", action: "Mengamati", narration: "Angin laut berhembus.", dialogue: "" }],
      },
      {
        narrative: "Hari ketiga di pasar.",
        sceneWeekday: "Rabu",
        mc_state: { day: 3, time: "09:15", locationName: "Pasar Kota" },
        narrative_blocks: [{ name: "Narator", action: "Berjalan", narration: "Pasar mulai ramai.", dialogue: "" }],
      },
    ];
    gs.recordGuardAudit({
      id: "guard_temporal_ui",
      turnNumber: 2,
      timestamp: Date.now(),
      mode: "decisions-api",
      status: "regenerated",
      regenerated: true,
      leakDetected: false,
      presenceMismatchDetected: false,
      temporalViolationDetected: true,
      temporalProbability: 0.91,
      currentDayLabel: "Hari 3 (Rabu)",
      severityScore: 2,
      recommendedRepair: "regenerate_with_guard",
      reconciledNpcs: [],
      witnesses: ["Sinta"],
      privateEventCount: 0,
      notes: ["[Temporal Guard] Pelanggaran rujukan waktu diperbaiki."],
    });
    gs.addLog("[Temporal Guard] Hari=Hari 3 (Rabu) | Status=Koreksi");

    const appRender = render(<GameApp />);
    expect(screen.getByText("Hari 3 (Rabu)")).toBeInTheDocument();
    appRender.unmount();

    const storyRender = render(<Story />);
    expect(screen.getByText(/Giliran 01 · Hari 1 \(Senin\)/)).toBeInTheDocument();
    expect(screen.getByText(/Giliran 02 · Hari 3 \(Rabu\)/)).toBeInTheDocument();
    storyRender.unmount();

    const mapRender = render(<NpcMap />);
    expect(screen.getByText(/Hari 3 \(Rabu\) · 09:15/)).toBeInTheDocument();
    mapRender.unmount();

    const diagRender = render(<RagDiagnostics />);
    expect(screen.getByText("Kronologi Waktu")).toBeInTheDocument();
    expect(screen.getByText("91.0% · Terkoreksi")).toBeInTheDocument();
    expect(screen.getByText("Hari 3 (Rabu)")).toBeInTheDocument();
    diagRender.unmount();

    render(<EngineLog />);
    expect(screen.getByText("[Temporal Guard]")).toBeInTheDocument();
  });
});
