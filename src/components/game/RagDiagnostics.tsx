import { Fragment, useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";

import { useGameState, useLoreEngine } from "@/game/react";
import type { GuardAuditRecord } from "@/game/game-state.types";
import { HomologyVisualizer } from "./HomologyVisualizer";
import { TimelineExplorer } from "./TimelineExplorer";
export type RagSubTab = "orchestrator" | "homology" | "timeline";

export function RagDiagnostics({
  subTab,
  onSubTabChange,
}: {
  subTab?: RagSubTab;
  onSubTabChange?: (next: RagSubTab) => void;
}) {
  const loreEngine = useLoreEngine();
  const gameState = useGameState();
  const [stats, setStats] = useState<Awaited<
    ReturnType<typeof loreEngine.getStats>
  > | null>(null);
  const [localSubTab, setLocalSubTab] = useState<RagSubTab>("orchestrator");
  const activeSubTab = subTab ?? localSubTab;
  const setActiveSubTab = (next: RagSubTab) => {
    if (onSubTabChange) {
      onSubTabChange(next);
    } else {
      setLocalSubTab(next);
    }
  };
  const refreshStats = () => {
    void loreEngine.getStats().then((res) => {
      if (res) setStats(res);
    });
  };
  useEffect(() => {
    let alive = true;
    const refresh = () => {
      void loreEngine.getStats().then((res) => {
        if (alive && res) setStats(res);
      });
    };
    refresh();
    const timer = setInterval(refresh, 3000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [loreEngine]);
  const dec = loreEngine.lastDecision();
  const arch = dec?.npcArchetype;
  const getStrategyName = (id: number) =>
    [
      "Bm25Fast",
      "SemanticFhrr",
      "GraphDiffuse",
      "Holographic",
      "HybridFull",
      "SelfCorrect",
    ][id] || "Unknown";

  const guardAudits = gameState.guardAudits || [];
  const latestAudit =
    guardAudits.length > 0 ? guardAudits[guardAudits.length - 1] : null;
  const recentAudits = guardAudits.slice(-4, -1).reverse();

  const getGuardStatusMeta = (
    status: GuardAuditRecord["status"],
  ): { label: string; colorClass: string } => {
    switch (status) {
      case "passed":
        return { label: "Lulus", colorClass: "text-emerald-400" };
      case "reconciled":
        return { label: "Disinkronkan", colorClass: "text-sky-400" };
      case "regenerated":
        return { label: "Diregenerasi 1x", colorClass: "text-amber-400" };
      case "fallback_reconciled":
        return {
          label: "Fallback Disinkronkan",
          colorClass: "text-amber-400",
        };
      case "fallback_passed":
      default:
        return { label: "Fallback Lulus", colorClass: "text-zinc-200" };
    }
  };

  return (
    <div className="h-full bg-zinc-950 text-zinc-200 font-sans flex flex-col overflow-hidden">
      <div className="h-9 px-3 sm:px-6 border-b border-zinc-800/80 bg-zinc-950 shrink-0 text-xs">
        <div className="max-w-5xl w-full mx-auto h-full flex items-center justify-between gap-4">
          <div className="flex items-center h-full gap-5 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setActiveSubTab("orchestrator")}
              className={
                "h-full border-b-2 font-medium transition-colors whitespace-nowrap " +
                (activeSubTab === "orchestrator"
                  ? "border-emerald-500 text-zinc-100"
                  : "border-transparent text-zinc-500")
              }
            >
              Orkestrasi Memori &amp; RL
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab("homology")}
              className={
                "h-full border-b-2 font-medium transition-colors whitespace-nowrap " +
                (activeSubTab === "homology"
                  ? "border-emerald-500 text-zinc-100"
                  : "border-transparent text-zinc-500")
              }
            >
              Topologi Homologi
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab("timeline")}
              className={
                "h-full border-b-2 font-medium transition-colors whitespace-nowrap " +
                (activeSubTab === "timeline"
                  ? "border-emerald-500 text-zinc-100"
                  : "border-transparent text-zinc-500")
              }
            >
              Garis Waktu Kausal (DAG)
            </button>
          </div>

          <button
            type="button"
            onClick={() => refreshStats()}
            className="py-1 px-1.5 text-zinc-400 hover:text-emerald-400 transition-colors flex items-center gap-1 font-mono text-[11px] shrink-0"
          >
            <Icon className="text-[14px] h-[14px] w-[14px]" name="refresh" />
            <span className="hidden sm:inline">Muat Ulang</span>
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 text-xs">
        {activeSubTab === "homology" ? (
          <>
            <HomologyVisualizer />
          </>
        ) : (
          <>
            {" "}
            {activeSubTab === "timeline" ? (
              <>
                <TimelineExplorer />
              </>
            ) : (
              <>
                <div className="max-w-5xl w-full mx-auto divide-y divide-zinc-800/80">
                  <section className="pb-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-semibold text-zinc-200">
                        Keputusan Pengambilan Memori Terakhir
                      </h3>
                      <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums text-zinc-400">
                        {loreEngine.lastDecision()?.npcArchetype ? (
                          <>
                            <span className="text-emerald-400 uppercase">
                              {arch}
                            </span>
                            <span className="text-zinc-700" aria-hidden="true">
                              ·
                            </span>
                          </>
                        ) : null}
                        <span>
                          {Math.round(
                            loreEngine.lastRetrievalMs(),
                          ).toLocaleString("en-US")}{" "}
                          ms
                        </span>
                      </div>
                    </div>

                    {dec ? (
                      <>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-2 border-y border-zinc-800/60 font-mono tabular-nums">
                          <div>
                            <span className="text-[10px] text-zinc-500 block font-sans">
                              Strategi
                            </span>
                            <span className="text-zinc-200">
                              {getStrategyName(dec.strategy)}
                            </span>
                          </div>
                          <div>
                            <span className="text-[10px] text-zinc-500 block font-sans">
                              Tindakan
                            </span>
                            <span className="text-zinc-200">{dec.action}</span>
                          </div>
                          <div>
                            <span className="text-[10px] text-zinc-500 block font-sans">
                              Keyakinan
                            </span>
                            <span className="text-emerald-400">
                              {(dec!.confidence * 100).toFixed(1)}%
                            </span>
                          </div>
                          <div>
                            <span className="text-[10px] text-zinc-500 block font-sans">
                              Anomali
                            </span>
                            <span className="text-zinc-200">
                              {dec!.anomalyCount}
                            </span>
                          </div>
                        </div>

                        {dec!.npcId ? (
                          <>
                            <div className="text-zinc-400 font-mono text-[11px]">
                              Karakter Terkait:{" "}
                              <strong className="text-emerald-400">
                                {dec!.npcId}
                              </strong>
                            </div>
                          </>
                        ) : null}
                        <p className="text-zinc-300 leading-relaxed">
                          {dec!.reasoning}
                        </p>
                      </>
                    ) : (
                      <>
                        <p className="text-zinc-500">
                          Belum ada kueri pengambilan memori yang dijalankan
                          pada sesi ini.
                        </p>
                      </>
                    )}
                  </section>

                  <section className="py-5 space-y-2">
                    <div className="flex items-baseline justify-between">
                      <h3 className="text-xs font-semibold text-zinc-200">
                        Konteks Memori yang Disuntikkan ke Prompt
                      </h3>
                      <span className="text-[11px] text-zinc-500">
                        Cuplikan aktif pada giliran terakhir
                      </span>
                    </div>
                    {loreEngine.lastSnippet() ? (
                      <>
                        <div className="font-mono text-[11px] text-zinc-300 whitespace-pre-wrap max-h-48 overflow-y-auto py-2 border-y border-zinc-800/60 leading-relaxed">
                          {loreEngine.lastSnippet()}
                        </div>
                      </>
                    ) : (
                      <>
                        <p className="text-zinc-500">
                          Belum ada cuplikan konteks yang disuntikkan.
                        </p>
                      </>
                    )}
                  </section>

                  <section className="py-5 space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <h3 className="text-xs font-semibold text-zinc-200">
                        Audit Guard Konteks &amp; Isolasi NPC
                      </h3>
                      {latestAudit ? (
                        <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums text-zinc-400">
                          <span
                            className={
                              latestAudit.mode === "decisions-api"
                                ? "text-emerald-400"
                                : "text-amber-400"
                            }
                          >
                            {latestAudit.mode === "decisions-api"
                              ? "Decisions API"
                              : "Guard Deterministik"}
                          </span>
                          <span className="text-zinc-700" aria-hidden="true">
                            ·
                          </span>
                          <span>Giliran #{latestAudit.turnNumber}</span>
                          {latestAudit.currentDayLabel ? (
                            <>
                              <span className="text-zinc-700" aria-hidden="true">
                                ·
                              </span>
                              <span className="text-zinc-300">
                                {latestAudit.currentDayLabel}
                              </span>
                            </>
                          ) : null}
                        </div>
                      ) : (
                        <span className="text-[11px] text-zinc-500">
                          Belum ada audit
                        </span>
                      )}
                    </div>

                    {latestAudit ? (
                      <>
                        {(() => {
                          const statusMeta = getGuardStatusMeta(
                            latestAudit.status,
                          );
                          return (
                            <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 py-2 border-y border-zinc-800/60 font-mono tabular-nums">
                              <div>
                                <span className="text-[10px] text-zinc-500 block font-sans">
                                  Status Guard
                                </span>
                                <span className={statusMeta.colorClass}>
                                  {statusMeta.label}
                                </span>
                              </div>
                              <div>
                                <span className="text-[10px] text-zinc-500 block font-sans">
                                  Kebocoran Info
                                </span>
                                <span
                                  className={
                                    latestAudit.leakDetected
                                      ? "text-amber-400"
                                      : "text-emerald-400"
                                  }
                                >
                                  {typeof latestAudit.leakProbability ===
                                  "number"
                                    ? `${(latestAudit.leakProbability * 100).toFixed(1)}% · `
                                    : ""}
                                  {latestAudit.leakDetected
                                    ? "Terdeteksi"
                                    : "Aman"}
                                </span>
                              </div>
                              <div>
                                <span className="text-[10px] text-zinc-500 block font-sans">
                                  Sinkron Lokasi
                                </span>
                                <span
                                  className={
                                    latestAudit.presenceMismatchDetected
                                      ? "text-sky-400"
                                      : "text-zinc-200"
                                  }
                                >
                                  {typeof latestAudit.presenceProbability ===
                                  "number"
                                    ? `${(latestAudit.presenceProbability * 100).toFixed(1)}% · `
                                    : ""}
                                  {latestAudit.presenceMismatchDetected
                                    ? "Diselaraskan"
                                    : "Sinkron"}
                                </span>
                              </div>
                              <div>
                                <span className="text-[10px] text-zinc-500 block font-sans">
                                  Kronologi Waktu
                                </span>
                                <span
                                  className={
                                    latestAudit.temporalViolationDetected
                                      ? "text-amber-400"
                                      : "text-emerald-400"
                                  }
                                >
                                  {typeof latestAudit.temporalProbability ===
                                  "number"
                                    ? `${(latestAudit.temporalProbability * 100).toFixed(1)}% · `
                                    : ""}
                                  {latestAudit.temporalViolationDetected
                                    ? "Terkoreksi"
                                    : "Akurat"}
                                </span>
                              </div>
                              <div>
                                <span className="text-[10px] text-zinc-500 block font-sans">
                                  Saksi / Event Privat
                                </span>
                                <span className="text-zinc-200">
                                  {latestAudit.witnesses.length} saksi ·{" "}
                                  {latestAudit.privateEventCount} privat
                                </span>
                              </div>
                            </div>
                          );
                        })()}

                        <div className="space-y-1 font-mono text-[11px] text-zinc-400">
                          <div>
                            Saksi Adegan:{" "}
                            <span className="text-zinc-200">
                              {latestAudit.witnesses.length > 0
                                ? latestAudit.witnesses.join(", ")
                                : "Tidak ada (giliran privat)"}
                            </span>
                          </div>
                          {latestAudit.reconciledNpcs.length > 0 ? (
                            <div>
                              NPC Diselaraskan:{" "}
                              <span className="text-sky-400">
                                {latestAudit.reconciledNpcs.join(", ")}
                              </span>
                            </div>
                          ) : null}
                        </div>

                        {latestAudit.notes.length > 0 ? (
                          <div className="space-y-1 text-zinc-300 leading-relaxed">
                            {latestAudit.notes.map((note, idx) => (
                              <p key={idx}>{note}</p>
                            ))}
                          </div>
                        ) : null}

                        {recentAudits.length > 0 ? (
                          <div className="pt-2 space-y-1">
                            <div className="text-[10px] text-zinc-500 uppercase tracking-wider">
                              Riwayat Audit Sebelumnya
                            </div>
                            <div className="divide-y divide-zinc-800/60 border-t border-zinc-800/60 font-mono text-[11px] tabular-nums">
                              {recentAudits.map((item) => {
                                const meta = getGuardStatusMeta(item.status);
                                return (
                                  <div
                                    key={item.id}
                                    className="py-1.5 flex items-center justify-between gap-2 text-zinc-400"
                                  >
                                    <span>
                                      Giliran #{item.turnNumber} ·{" "}
                                      {item.mode === "decisions-api"
                                        ? "Decisions API"
                                        : "Deterministik"}
                                    </span>
                                    <span className={meta.colorClass}>
                                      {meta.label}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        ) : null}
                      </>
                    ) : (
                      <p className="text-zinc-500">
                        Belum ada audit guard pada sesi ini. Audit dijalankan
                        setiap giliran untuk mencegah kebocoran informasi privat
                        dan menjaga sinkronisasi lokasi NPC.
                      </p>
                    )}
                  </section>

                  <section className="pt-5 grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-2">
                      <h3 className="text-xs font-semibold text-zinc-200">
                        Profil Bobot Kebijakan Agen
                      </h3>
                      <div className="divide-y divide-zinc-800/60 border-t border-zinc-800/60 font-mono text-[11px] tabular-nums">
                        <div className="py-2 flex items-center justify-between">
                          <span className="text-blue-400">
                            Scholar (Sages / Analysts)
                          </span>
                          <span className="text-zinc-400">
                            Epistemic 0.95 · Rigor 0.75
                          </span>
                        </div>
                        <div className="py-2 flex items-center justify-between">
                          <span className="text-emerald-400">
                            Guardian (Wardens / Sentinels)
                          </span>
                          <span className="text-zinc-400">
                            Rigor 0.98 · Speed 0.85
                          </span>
                        </div>
                        <div className="py-2 flex items-center justify-between">
                          <span className="text-purple-400">
                            Trickster (Rogues / Adaptive)
                          </span>
                          <span className="text-zinc-400">
                            Novelty 0.95 · Epistemic 0.75
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <h3 className="text-xs font-semibold text-zinc-200">
                        Metrik Kebijakan Q-Learning
                      </h3>
                      {stats ? (
                        <>
                          <div className="divide-y divide-zinc-800/60 border-t border-zinc-800/60 font-mono text-[11px] tabular-nums">
                            <div className="py-1.5 flex justify-between">
                              <span className="text-zinc-500">
                                Epsilon Eksplorasi
                              </span>
                              <span className="text-zinc-200">
                                {stats?.rlPolicy?.epsilon?.toFixed(3)}
                              </span>
                            </div>
                            <div className="py-1.5 flex justify-between">
                              <span className="text-zinc-500">
                                Rata-rata Galat TD
                              </span>
                              <span className="text-zinc-200">
                                {stats?.rlPolicy?.meanTDError?.toFixed(4)}
                              </span>
                            </div>
                            <div className="py-1.5 flex justify-between">
                              <span className="text-zinc-500">
                                Kapasitas Replay
                              </span>
                              <span className="text-zinc-200">
                                {stats?.rlPolicy?.replayUsed} /{" "}
                                {stats?.rlPolicy?.replayCapacity}
                              </span>
                            </div>
                            <div className="py-1.5 flex justify-between">
                              <span className="text-zinc-500">Total Kueri</span>
                              <span className="text-emerald-400">
                                {stats?.orchestrator?.totalQueries ?? 0}
                              </span>
                            </div>
                          </div>
                        </>
                      ) : (
                        <>
                          <p className="text-zinc-500">
                            Memuat metrik kebijakan...
                          </p>
                        </>
                      )}
                    </div>
                  </section>
                </div>
              </>
            )}{" "}
          </>
        )}
      </div>
    </div>
  );
}
