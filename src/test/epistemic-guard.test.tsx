import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { inject, resetInjector } from "@/game/ng";
import { GameStateService } from "@/game/game-state.service";
import { EngineService } from "@/game/engine.service";
import { GameDatabase } from "@/game/game-state/game-database";
import {
  collectPrivateEventsForScene,
  reconcileSceneNpcPresence,
  runDeterministicDraftGuard,
} from "@/game/game-state/epistemic-scene-guard";
import { EngineLog } from "@/components/game/EngineLog";
import { RagDiagnostics } from "@/components/game/RagDiagnostics";

describe("Decisions Guard, Epistemic Isolation & Scene NPC Reconciliation", () => {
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

  it("reconciles speaking/arriving NPCs omitted from npc_state and moves departing NPCs without teleporting mere mentions", () => {
    const recon = reconcileSceneNpcPresence({
      mcName: "Reno",
      prevMcLocation: "Ruang Tamu",
      nextMcLocation: "Ruang Tamu",
      prevNpcStates: {
        NPC_SINTA: {
          nama: "Sinta",
          lokasi: "Taman Belakang",
          aktivitas: "Menyiram tanaman",
          status: "Healthy",
        },
        NPC_BIMA: {
          nama: "Bima",
          lokasi: "Ruang Tamu",
          aktivitas: "Duduk di sofa",
          status: "Healthy",
        },
        NPC_KAKA: {
          nama: "Kaka",
          lokasi: "Stasiun Kota",
          aktivitas: "Menunggu kereta",
          status: "Healthy",
        },
      },
      entry: {
        narrative:
          "Sinta masuk ke ruang tamu membawa teh, sementara Bima berpamitan lalu pergi meninggalkan ruangan. Reno teringat akan pesan Kaka kemarin.",
        narrative_blocks: [
          {
            name: "Sinta",
            narration: "Sinta meletakkan cangkir di meja.",
            dialogue: "Silakan diminum.",
            action: "Menyajikan teh",
          },
          {
            name: "Bima",
            narration: "Bima mengenakan mantelnya.",
            dialogue: "Aku berangkat dulu.",
            action: "Berjalan keluar meninggalkan ruangan",
          },
        ],
        npc_state: [],
      },
    });

    const sintaWorld = recon.reconciledWorldNpcs.find((n) => n.nama === "Sinta");
    const bimaWorld = recon.reconciledWorldNpcs.find((n) => n.nama === "Bima");
    const kakaWorld = recon.reconciledWorldNpcs.find((n) => n.nama === "Kaka");

    expect(sintaWorld?.lokasi).toBe("Ruang Tamu");
    expect(bimaWorld?.lokasi).toBe("Di luar Ruang Tamu");
    expect(kakaWorld?.lokasi).toBe("Stasiun Kota");
    expect(recon.reconciledEntryNpcState.map((n) => n.nama)).toEqual(["Sinta"]);
    expect(recon.departedNpcNames).toContain("Bima");
  });

  it("tracks unwitnessed private chronicle turns and detects deterministic knowledge leaks & presence mismatches", () => {
    const npcStates = {
      NPC_SINTA: {
        nama: "Sinta",
        lokasi: "Kedai Kopi",
        aktivitas: "Meracik kopi",
      },
    };
    const chronicle = [
      {
        narrative:
          "Sendirian di gudang pelabuhan, Reno menyembunyikan brankas kode rahasia bersegel merah di balik peti kayu.",
        sceneLocation: "Gudang Pelabuhan",
        witnesses: [],
        visibility: "private" as const,
        mc_state: {
          action: "Menyembunyikan brankas kode rahasia bersegel merah",
          locationName: "Gudang Pelabuhan",
        },
      },
      {
        narrative: "Reno memesan kopi di Kedai Kopi bersama Sinta.",
        sceneLocation: "Kedai Kopi",
        witnesses: ["Sinta"],
        visibility: "local" as const,
        mc_state: { locationName: "Kedai Kopi" },
      },
    ];

    const privateEvents = collectPrivateEventsForScene(
      chronicle,
      ["Sinta"],
      "Kedai Kopi",
      npcStates,
    );
    expect(privateEvents).toHaveLength(1);
    expect(privateEvents[0]?.turnIndex).toBe(1);

    const guardCheck = runDeterministicDraftGuard({
      mcName: "Reno",
      currentLocation: "Kedai Kopi",
      privateEvents,
      worldNpcs: [
        { key: "NPC_SINTA", name: "Sinta", location: "Kedai Kopi", isAtScene: true },
      ],
      draftNarrative: "Sinta menatap tajam dari balik meja.",
      draftBlocks: [
        {
          name: "Sinta",
          narration: "Sinta menyipitkan mata.",
          dialogue: "Kenapa kau menyembunyikan brankas kode rahasia bersegel merah itu?",
          action: "Menegur Reno",
        },
      ],
      draftNpcState: [],
    });

    expect(guardCheck.leakDetected).toBe(true);
    expect(guardCheck.leakedSubjects).toContain("Sinta");
    expect(guardCheck.presenceMismatchDetected).toBe(true);
    expect(guardCheck.mismatchedNpcs).toContain("Sinta");
    expect(guardCheck.shouldRegenerate).toBe(true);
  });

  it("regenerates turn once when /api/guard flags a knowledge leak and commits reconciled state + guard audit", async () => {
    const gs = inject(GameStateService);
    const engine = inject(EngineService);
    gs.mcState = {
      ...gs.mcState,
      name: "Reno",
      location: "KEDAI",
      locationName: "Kedai Kopi",
      time: "09:00",
      day: 1,
    };
    gs.npcStates = {
      NPC_SINTA: {
        nama: "Sinta",
        lokasi: "Taman Kota",
        aktivitas: "Berjalan santai",
        status: "Healthy",
      },
    };
    gs.chronicle = [
      {
        narrative: "Di kamar terkunci, Reno membakar surat wasiat palsu sendirian.",
        sceneLocation: "Kamar Tidur",
        witnesses: [],
        visibility: "private",
      },
    ];

    let turnCallCount = 0;
    let capturedRetryPrompt = "";
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : "";
      if (url.endsWith("/api/turn")) {
        turnCallCount++;
        const rawBody = init?.body ? JSON.parse(String(init.body)) : {};
        if (turnCallCount === 1) {
          return new Response(
            JSON.stringify({
              text: `Internal Monologue\n\`\`\`json\n${JSON.stringify({
                new_full_chronicle_entry: {
                  narrative: "Sinta menuduh Reno membakar surat wasiat palsu.",
                  narrative_blocks: [
                    {
                      name: "Sinta",
                      narration: "Sinta menatap dingin.",
                      dialogue: "Kenapa kau membakar surat wasiat palsu itu?",
                      action: "Menegur Reno",
                    },
                  ],
                  mc_state: { locationName: "Kedai Kopi", time: "09:15", day: 1 },
                  npc_state: [],
                  choices: [{ id: "C-1", text: "Menyangkal tuduhan", weight: 0.8 }],
                },
              })}\n\`\`\``,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }

        capturedRetryPrompt = String(rawBody.prompt || "");
        return new Response(
          JSON.stringify({
            text: `Internal Monologue\n\`\`\`json\n${JSON.stringify({
              new_full_chronicle_entry: {
                narrative: "Sinta datang ke Kedai Kopi dan menanyakan kabar pagi ini.",
                narrative_blocks: [
                  {
                    name: "Sinta",
                    narration: "Sinta melangkah masuk ke kedai.",
                    dialogue: "Pagi, Reno. Kau baru memesan kopi?",
                    action: "Menghampiri meja Reno",
                  },
                ],
                mc_state: { locationName: "Kedai Kopi", time: "09:15", day: 1 },
                npc_state: [],
                choices: [{ id: "C-1", text: "Menyapa Sinta balik", weight: 0.85 }],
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
            leakDetected: true,
            presenceMismatchDetected: true,
            leakProbability: 0.92,
            leakConfidence: 0.9,
            presenceProbability: 0.81,
            presenceConfidence: 0.85,
            severityScore: 1.9,
            recommendedRepair: "regenerate_with_guard",
            shouldRegenerate: true,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      return new Response(JSON.stringify({ error: "Not mocked" }), { status: 500 });
    });

    await engine.processTurn("Menghampiri meja kosong di Kedai Kopi");

    expect(fetchMock).toHaveBeenCalled();
    expect(turnCallCount).toBe(2);
    expect(capturedRetryPrompt).toContain("KOREKSI GUARD WAJIB");
    expect(gs.chronicle).toHaveLength(2);
    expect(gs.chronicle[1]?.narrative).toContain("menanyakan kabar pagi ini");
    expect(gs.chronicle[1]?.witnesses).toContain("Sinta");
    expect(gs.chronicle[1]?.visibility).toBe("local");
    // Speaking NPC Sinta omitted from npc_state was reconciled to Kedai Kopi
    expect(gs.npcStates["NPC_SINTA"]?.lokasi).toBe("Kedai Kopi");
    expect(gs.guardAudits).toHaveLength(1);
    expect(gs.guardAudits[0]?.regenerated).toBe(true);
    expect(gs.guardAudits[0]?.status).toBe("regenerated");
    expect(gs.guardAudits[0]?.mode).toBe("decisions-api");
  });

  it("falls back to deterministic guard and logs when /api/guard returns 503", async () => {
    const gs = inject(GameStateService);
    const engine = inject(EngineService);
    gs.mcState = {
      ...gs.mcState,
      name: "Reno",
      location: "BALAI",
      locationName: "Balai Kota",
      time: "10:00",
      day: 1,
    };
    gs.npcStates = {
      NPC_ARIF: {
        nama: "Arif",
        lokasi: "Gerbang Utara",
        aktivitas: "Berjaga",
        status: "Healthy",
      },
    };

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : "";
      if (url.endsWith("/api/turn")) {
        return new Response(
          JSON.stringify({
            text: `Monolog\n\`\`\`json\n${JSON.stringify({
              new_full_chronicle_entry: {
                narrative: "Arif masuk ke Balai Kota untuk melapor.",
                narrative_blocks: [
                  {
                    name: "Arif",
                    narration: "Arif memberi hormat.",
                    dialogue: "Situasi gerbang aman.",
                    action: "Melapor di balai",
                  },
                ],
                mc_state: { locationName: "Balai Kota", time: "10:15", day: 1 },
                npc_state: [],
                choices: [{ id: "C-1", text: "Terima kasih, Arif.", weight: 0.8 }],
              },
            })}\n\`\`\``,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/api/guard")) {
        return new Response(
          JSON.stringify({ error: "GEMINI_API_KEY missing" }),
          { status: 503, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", { status: 404 });
    });

    await engine.processTurn("Memeriksa laporan di Balai Kota");

    expect(gs.npcStates["NPC_ARIF"]?.lokasi).toBe("Balai Kota");
    expect(gs.guardAudits).toHaveLength(1);
    expect(gs.guardAudits[0]?.mode).toBe("deterministic-fallback");
    expect(gs.guardAudits[0]?.status).toBe("fallback_reconciled");
    expect(gs.logs.some((l) => l.includes("[Decisions Guard]") && l.includes("guard deterministik"))).toBe(true);
  });

  it("displays Guard Audit details in RagDiagnostics and formats guard tags in EngineLog", async () => {
    const gs = inject(GameStateService);
    gs.recordGuardAudit({
      id: "guard_test_1",
      turnNumber: 4,
      timestamp: Date.now(),
      mode: "decisions-api",
      status: "regenerated",
      regenerated: true,
      leakDetected: true,
      presenceMismatchDetected: true,
      leakProbability: 0.88,
      presenceProbability: 0.74,
      severityScore: 1.8,
      recommendedRepair: "regenerate_with_guard",
      reconciledNpcs: ["Sinta"],
      witnesses: ["Sinta"],
      privateEventCount: 2,
      notes: ["Kebocoran pengetahuan berhasil dinetralkan pada regenerasi 1x."],
    });
    gs.addLog("[Decisions Guard] Mode=decisions-api | Status=regenerated");
    gs.addLog("[Scene Sync] Lokasi/kehadiran NPC diselaraskan (Kedai Kopi): Sinta.");

    const { unmount } = render(<RagDiagnostics />);
    expect(screen.getByText("Audit Guard Konteks & Isolasi NPC")).toBeInTheDocument();
    expect(screen.getByText("Diregenerasi 1x")).toBeInTheDocument();
    expect(screen.getByText("Decisions API")).toBeInTheDocument();
    expect(screen.getByText("Giliran #4")).toBeInTheDocument();
    expect(screen.getByText("88.0% · Terdeteksi")).toBeInTheDocument();
    expect(screen.getByText("1 saksi · 2 privat")).toBeInTheDocument();
    expect(
      screen.getByText("Kebocoran pengetahuan berhasil dinetralkan pada regenerasi 1x."),
    ).toBeInTheDocument();
    unmount();

    render(<EngineLog />);
    expect(screen.getByText("[Decisions Guard]")).toBeInTheDocument();
    expect(screen.getByText("[Scene Sync]")).toBeInTheDocument();
  });
});
