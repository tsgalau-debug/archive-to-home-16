import { Fragment, useState, useRef, useEffect } from "react";
import { useGameState, useLoreEngine } from "@/game/react";
import { Icon } from "./Icon";
import { GameStateService } from "@/game/game-state.service";
import { KnowledgeGraph } from "./KnowledgeGraph";
import { TimelineExplorer } from "./TimelineExplorer";
import { HomologyVisualizer } from "./HomologyVisualizer";
export type ActiveModalType =
  | "none"
  | "settings"
  | "history"
  | "factions"
  | "lore"
  | "graph"
  | "quests"
  | "timeline"
  | "homology";

function useLocalSignal<T>(initial: T) {
  const [value, setValue] = useState(initial);
  const ref = useRef(value);
  ref.current = value;
  return Object.assign(() => ref.current, {
    set: (next: T) => {
      ref.current = next;
      setValue(next);
    },
  });
}
function useLocalForm<T extends Record<string, string>>(
  initial: T,
  validate: (v: T) => boolean = () => true,
) {
  const [value, setValue] = useState(initial);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  return {
    value,
    invalid: !validate(value),
    touch: (key: string) => setTouched((v) => ({ ...v, [key]: true })),
    get: (key: keyof T) => ({
      touched: touched[key as string],
      invalid: key === "title" ? value[key].length < 2 : !value[key],
    }),
    patchValue: (next: Partial<T>) => setValue((v) => ({ ...v, ...next })),
    reset: (next: T) => {
      setValue(next);
      setTouched({});
    },
    getRawValue: () => value,
  };
}

const MODAL_PANELS: Array<{ id: Exclude<ActiveModalType, "none">; label: string; icon: string }> = [
  { id: "settings", label: "Pengaturan", icon: "tune" },
  { id: "quests", label: "Misi", icon: "flag" },
  { id: "factions", label: "Faksi", icon: "groups" },
  { id: "lore", label: "Lore RAG", icon: "auto_awesome" },
  { id: "history", label: "Riwayat", icon: "history" },
  { id: "graph", label: "Grafik", icon: "hub" },
  { id: "timeline", label: "Timeline", icon: "call_split" },
  { id: "homology", label: "Topologi", icon: "blur_on" },
];

export function SystemModal({
  activeModal,
  onClose,
  onSelectModal,
}: {
  activeModal: ActiveModalType;
  onClose: () => void;
  onSelectModal?: (next: ActiveModalType) => void;
}) {
  const gameState = useGameState();
  const loreEngine = useLoreEngine();
  gameState.stateVersion();

  const [npcFilter, setFilter] = useState<"all" | "local" | "rolling">("all");
  const actionFeedback = useLocalSignal<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  useEffect(() => {
    if (activeModal === "none") return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeModal, onClose]);

  function closeModal(): void {
    onClose();
  }

  function getQuests(): {
    id: string;
    title: string;
    description: string;
    status: string;
    objectives?: string[];
  }[] {
    return Object.entries(gameState.quests).map(([id, q]) => ({ id, ...q }));
  }

  function getGraphKeys(): string[] {
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition, @typescript-eslint/strict-boolean-expressions
    return Object.keys(gameState.knowledgeGraph || {});
  }

  function getFactionKeys(): string[] {
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition, @typescript-eslint/strict-boolean-expressions
    return Object.keys(gameState.factions || {});
  }

  function setNpcFilter(filter: "all" | "local" | "rolling"): void {
    setFilter(filter);
  }

  function getNpcKeys(): string[] {
    const allKeys = Object.keys(gameState.npcStates);
    if (allKeys.length === 0) return [];

    if (npcFilter === "all") {
      return allKeys;
    }

    if (npcFilter === "local") {
      const loc = (
        gameState.mcState.locationName ??
        gameState.mcState.location ??
        ""
      ).toLowerCase();
      const localKeys = allKeys.filter((k) => {
        const npc = gameState.npcStates[k];
        const npcLoc = (npc.lokasi ?? npc.location ?? "").toLowerCase();
        return (
          loc.length > 0 &&
          npcLoc.length > 0 &&
          (npcLoc.includes(loc) || loc.includes(npcLoc))
        );
      });
      return localKeys.length > 0 ? localKeys : allKeys;
    }

    if (npcFilter === "rolling") {
      if (gameState.rollingNpcKeys && gameState.rollingNpcKeys.length > 0) {
        const rolling = allKeys.filter((k) =>
          gameState.rollingNpcKeys.includes(k),
        );
        if (rolling.length > 0) return rolling;
      }
      const latestEntry = gameState.chronicle.at(-1);
      if (latestEntry?.npc_state && latestEntry.npc_state.length > 0) {
        const activeNames = latestEntry.npc_state.map((n) =>
          n.nama?.toLowerCase(),
        );
        const active = allKeys.filter((k) => {
          const name = gameState.npcStates[k]?.nama?.toLowerCase();
          return Boolean(name && activeNames.includes(name));
        });
        if (active.length > 0) return active;
      }
      return allKeys;
    }

    return allKeys;
  }

  function getCleanNpcName(npcKey: string): string {
    const npc = gameState.npcStates[npcKey];
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
    return (
      npc?.nama ||
      npcKey.replace(/^NPC_/, "").replace(/_\d+$/, "").replaceAll("_", " ")
    );
  }

  function getFactionTier(reputation: number): {
    label: string;
    badgeClass: string;
    barColor: string;
    textColor: string;
  } {
    return GameStateService.getFactionReputationTier(reputation);
  }

  function getFactionDelta(factionName: string): number | null {
    gameState.stateVersion();
    const changes = gameState.mcState.lastStoryImpact?.factionChanges;
    if (!changes || changes[factionName] === undefined) return null;
    return changes[factionName];
  }

  function getFactionMembers(
    factionName: string,
  ): { key: string; name: string }[] {
    const target = factionName.toLowerCase();
    return Object.entries(gameState.npcStates)
      .filter(([_, s]) => {
        const f = (s.faksi ?? "").toLowerCase();
        return (
          f.length > 0 &&
          (f === target || f.includes(target) || target.includes(f))
        );
      })
      .map(([key, s]) => ({
        key,
        name:
          s.nama ||
          key.replace(/^NPC_/, "").replace(/_\d+$/, "").replaceAll("_", " "),
      }));
  }

  function getNpcTrustInfo(npcKey: string): {
    value: number;
    tier: string;
    badgeClass: string;
    barColor: string;
    delta: number | null;
  } {
    gameState.stateVersion();
    const npc = gameState.npcStates[npcKey];
    const canonicalName =
      npc?.nama || npcKey.replace(/^NPC_/, "").replace(/_\d+$/, "");
    const val = gameState.getNpcTrust(canonicalName);

    let tier = "Netral";
    let badgeClass = "bg-zinc-800 text-zinc-300 border border-zinc-700";
    let barColor = "bg-zinc-500";

    if (val >= 80) {
      tier = "Sekutu Erat";
      badgeClass =
        "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30";
      barColor = "bg-emerald-500";
    } else if (val >= 60) {
      tier = "Sahabat";
      badgeClass = "bg-teal-500/20 text-teal-300 border border-teal-500/30";
      barColor = "bg-teal-500";
    } else if (val >= 40) {
      tier = "Kenalan";
      badgeClass = "bg-zinc-800 text-zinc-300 border border-zinc-700";
      barColor = "bg-zinc-500";
    } else if (val >= 20) {
      tier = "Waspada";
      badgeClass = "bg-amber-500/20 text-amber-300 border border-amber-500/30";
      barColor = "bg-amber-500";
    } else {
      tier = "Bermusuhan";
      badgeClass = "bg-red-500/20 text-red-400 border border-red-500/30";
      barColor = "bg-red-500";
    }

    const changes = gameState.mcState.lastStoryImpact?.trustChanges;
    const delta = changes?.[canonicalName] ?? changes?.[npcKey] ?? null;

    return { value: val, tier, badgeClass, barColor, delta };
  }

  function interactWithFaction(
    factionName: string,
    actionType: "support" | "investigate",
  ): void {
    const prompt =
      actionType === "support"
        ? `Aku berinisiatif menghubungi perwakilan ${factionName} untuk menawarkan dukungan dan bantuan bagi kepentingan mereka.`
        : `Secara diam-diam, aku mengamati pergerakan dan menggali informasi intelijen terkait agenda rahasia ${factionName}.`;
    gameState.queueStoryAction(prompt);
    showFeedback(
      `Aksi terhadap faksi "${factionName}" telah disiapkan ke prompt cerita.`,
    );
  }

  function interactWithNpc(
    npcKey: string,
    actionType: "talk" | "collaborate",
  ): void {
    const name = getCleanNpcName(npcKey);
    const prompt =
      actionType === "talk"
        ? `Aku menghampiri ${name} dan mengajaknya berbincang santai untuk mempererat hubungan dan memahami situasi terkini.`
        : `Aku mengajak ${name} bekerja sama dalam menghadapi tantangan yang ada di wilayah ini.`;
    gameState.queueStoryAction(prompt);
    showFeedback(`Aksi dengan ${name} telah disiapkan ke prompt cerita.`);
  }

  function showFeedback(msg: string): void {
    actionFeedback.set(msg);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      actionFeedback.set(null);
    }, 3000);
  }
  return (
    <>
      {" "}
      {activeModal !== "none" ? (
        <>
          <div
            onClick={(event) => {
              closeModal();
            }}
            tabIndex={-1}
            className={[
              "fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-4",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            <div
              onClick={(event) => {
                event.stopPropagation();
              }}
              className={[
                "bg-zinc-900 border border-zinc-800 rounded-xl shadow-2xl w-full flex flex-col overflow-hidden animate-in zoom-in-95 duration-200 transition-all",
                activeModal === "graph" ||
                activeModal === "timeline" ||
                activeModal === "homology"
                  ? "max-w-5xl"
                  : "",
                activeModal === "factions" ? "max-w-3xl" : "",
                activeModal === "history" || activeModal === "lore"
                  ? "max-w-2xl"
                  : "",
                activeModal === "quests" ? "max-w-xl" : "",
                activeModal === "settings" ? "max-w-md" : "",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              <div
                className={[
                  "p-3 border-b border-zinc-800 flex justify-between items-center bg-zinc-950/50",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                <h3
                  className={[
                    "text-sm font-bold text-white uppercase tracking-widest font-mono",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {activeModal} Panel
                </h3>
                <button
                  onClick={(event) => {
                    closeModal();
                  }}
                  aria-label="Tutup panel"
                  className={["text-zinc-500 hover:text-white"]
                    .filter(Boolean)
                    .join(" ")}
                >
                  <Icon
                    name="close"
                    className={["text-[20px] w-[20px] h-[20px]"]
                      .filter(Boolean)
                      .join(" ")}
                  />
                </button>
              </div>

              {onSelectModal ? (
                <div className="px-3 py-1.5 border-b border-zinc-800/80 bg-zinc-950/80 flex items-center gap-1 overflow-x-auto no-scrollbar shrink-0">
                  {MODAL_PANELS.map((panel) => (
                    <button
                      key={panel.id}
                      type="button"
                      onClick={() => onSelectModal(panel.id)}
                      className={[
                        "px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap flex items-center gap-1.5 transition-colors shrink-0",
                        activeModal === panel.id
                          ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                          : "text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/60 border border-transparent",
                      ].join(" ")}
                    >
                      <Icon name={panel.icon} className="text-[13px] w-[13px] h-[13px]" />
                      <span>{panel.label}</span>
                    </button>
                  ))}
                </div>
              ) : null}

              {activeModal === "settings" ? (
                <>
                  <div
                    className={[
                      "px-6 py-4 flex flex-col gap-4 max-h-[75vh] overflow-y-auto",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    <div>
                      <label
                        htmlFor="ai-model-select"
                        className={[
                          "text-[11px] uppercase tracking-widest font-bold text-zinc-400 mb-2 block",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        Model AI (LLM Engine)
                      </label>
                      <select
                        id="ai-model-select"
                        value={gameState.aiModel}
                        onChange={(event) => {
                          gameState.setAiModel(event.target.value);
                        }}
                        className={[
                          "w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 text-zinc-200 text-sm focus:outline-none focus:border-emerald-500 font-mono tracking-tight appearance-none",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        <option value="gemini-4-hydrogen">
                          Gemini 4 Hydrogen (Seimbang & Cepat — Rekomendasi)
                        </option>
                        <option value="gemini-3.5-flash-lite">
                          Gemini 3.5 Flash-Lite (15 RPM · 500 RPD — Default
                          Hemat Kuota)
                        </option>
                        <option value="gemini-3.1-flash-lite">
                          Gemini 3.1 Flash-Lite (15 RPM · 500 RPD — Alternatif
                          Cepat)
                        </option>
                        <option value="gemini-3.8-flash">
                          Gemini 3.8 Flash (5 RPM · 20 RPD — Kualitas Tinggi)
                        </option>
                        <option value="gemini-3.1-pro-preview">
                          Gemini 3.1 Pro (Penalaran Kompleks)
                        </option>
                        <option value="gemini-flash-latest">
                          Gemini Flash Latest (Otomatis Terkini)
                        </option>
                      </select>
                      <p
                        className={[
                          "text-[10px] text-zinc-400 mt-2 leading-relaxed",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        Gemini 3.5 Flash-Lite & 3.1 Flash-Lite memiliki kuota
                        harian besar (500 RPD / 15 RPM). Gunakan 3.8 Flash (20
                        RPD) secara bijak untuk adegan krusial.
                      </p>
                    </div>
                    <div className="border-t border-zinc-800 pt-4">
                      <label
                        htmlFor="narrative-template"
                        className="text-[11px] uppercase tracking-widest font-bold text-zinc-400 mb-2 block"
                      >
                        Template Gaya Narasi
                      </label>
                      <select
                        id="narrative-template"
                        value={gameState.narrativeTemplate}
                        onChange={(event) => {
                          gameState.setNarrativeTemplate(
                            event.target.value === "novel" ? "novel" : "default",
                          );
                        }}
                        className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 text-zinc-200 text-sm focus:outline-none focus:border-emerald-500 font-mono tracking-tight appearance-none"
                      >
                        <option value="default">
                          Bawaan (RPG + Pilihan Aksi)
                        </option>
                        <option value="novel">
                          Novel Interaktif (Tanpa Pilihan Aksi)
                        </option>
                      </select>
                      <p className="text-[10px] text-zinc-400 mt-2 leading-relaxed">
                        Novel Interaktif: prosa orang ketiga ala novel, tanpa
                        tombol pilihan aksi — Anda mengetik tindakan sendiri.
                      </p>
                    </div>
                    <div className="border-t border-zinc-800 pt-4">
                      <label
                        htmlFor="narrative-style"
                        className="text-[11px] uppercase tracking-widest font-bold text-zinc-400 mb-2 block"
                      >
                        Gaya Narasi Kustom
                      </label>
                      <textarea
                        id="narrative-style"
                        rows={6}
                        value={gameState.narrativeStyle}
                        onChange={(e) => gameState.setNarrativeStyle(e.target.value)}
                        className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 text-zinc-200 text-sm focus:outline-none focus:border-emerald-500 resize-y leading-relaxed"
                      />
                      <p className="text-[10px] text-zinc-400 mt-2 leading-relaxed">
                        Tersimpan otomatis dan dipakai AI di setiap giliran. Kosongkan untuk gaya bawaan.
                      </p>
                    </div>
                  </div>
                </>
              ) : activeModal === "history" ? (
                <>
                  <div
                    className={[
                      "px-6 py-4 overflow-y-auto max-h-[60vh] flex flex-col gap-4",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    <div>
                      <h4
                        className={[
                          "text-[11px] uppercase tracking-widest font-bold text-emerald-500 mb-3 border-b border-zinc-800 pb-2",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        Active Lore (RAG Context)
                      </h4>
                      <div
                        className={["space-y-2 mb-4"].filter(Boolean).join(" ")}
                      >
                        {gameState.activeLoreKeys.map((lore) => (
                          <Fragment key={lore}>
                            <span
                              className={[
                                "inline-block px-2 py-1 bg-zinc-800 border border-zinc-700 rounded text-[10px] text-zinc-300 font-mono mr-2",
                              ]
                                .filter(Boolean)
                                .join(" ")}
                            >
                              {lore}
                            </span>
                          </Fragment>
                        ))}{" "}
                        {!gameState.activeLoreKeys ||
                        gameState.activeLoreKeys.length === 0 ? (
                          <>
                            <p
                              className={["text-[11px] text-zinc-500 italic"]
                                .filter(Boolean)
                                .join(" ")}
                            >
                              Tidak ada lore yang dimuat untuk state ini.
                            </p>
                          </>
                        ) : null}
                      </div>

                      <h4
                        className={[
                          "text-[11px] uppercase tracking-widest font-bold text-emerald-500 mb-3 border-b border-zinc-800 pb-2",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        Knowledge Graph (Persisten)
                      </h4>
                      <div className={["space-y-3"].filter(Boolean).join(" ")}>
                        {getGraphKeys().map((entity) => (
                          <Fragment key={entity}>
                            <div
                              className={[
                                "bg-zinc-950 rounded border border-zinc-800 p-2 text-left",
                              ]
                                .filter(Boolean)
                                .join(" ")}
                            >
                              <span
                                className={[
                                  "text-[12px] font-bold text-amber-500 block mb-1",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                [{entity}]
                              </span>
                              <ul
                                className={["list-disc pl-4 space-y-1"]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                {gameState.knowledgeGraph[entity].map(
                                  (fact) => (
                                    <Fragment key={fact}>
                                      <li
                                        className={[
                                          "text-[11px] text-zinc-300 leading-tight",
                                        ]
                                          .filter(Boolean)
                                          .join(" ")}
                                      >
                                        {fact}
                                      </li>
                                    </Fragment>
                                  ),
                                )}
                              </ul>
                            </div>
                          </Fragment>
                        ))}{" "}
                        {getGraphKeys().length === 0 ? (
                          <>
                            <p
                              className={["text-[11px] text-zinc-500 italic"]
                                .filter(Boolean)
                                .join(" ")}
                            >
                              Belum ada fakta yang tercatat.
                            </p>
                          </>
                        ) : null}
                      </div>
                    </div>
                  </div>
                </>
              ) : activeModal === "lore" ? (
                <>
                  <div
                    className={[
                      "px-6 py-4 overflow-y-auto max-h-[60vh] flex flex-col gap-4",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    <div>
                      <div
                        className={[
                          "flex justify-between items-center mb-3 border-b border-zinc-800 pb-2",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        <h4
                          className={[
                            "text-[11px] uppercase tracking-widest font-bold text-fuchsia-500",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          Active Context ({loreEngine.retrievalCount()} entries)
                        </h4>
                        <span
                          className={["text-[10px] text-zinc-500 font-mono"]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          Max Rel: {loreEngine.topRelevance().toFixed(2)}
                        </span>
                      </div>

                      <div
                        className={[
                          "w-full bg-zinc-900 rounded-full h-1.5 mb-4 overflow-hidden",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        <div
                          className={[
                            "bg-fuchsia-500 h-1.5 rounded-full transition-all duration-300",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                          style={{
                            width:
                              (loreEngine.topRelevance() * 100 > 100
                                ? 100
                                : loreEngine.topRelevance() * 100) + "%",
                          }}
                        ></div>
                      </div>

                      <div className={["space-y-3"].filter(Boolean).join(" ")}>
                        {loreEngine.lastRetrieval().map((lore) => (
                          <Fragment key={lore.entry.key}>
                            <div
                              className={[
                                "bg-zinc-950 rounded border border-zinc-800 p-3 text-left transition-colors",
                                lore.relevanceScore > 0.5
                                  ? "border-fuchsia-900"
                                  : "",
                                lore.relevanceScore > 0.8
                                  ? "bg-fuchsia-950"
                                  : "",
                                lore.relevanceScore > 0.8
                                  ? "bg-opacity-20"
                                  : "",
                              ]
                                .filter(Boolean)
                                .join(" ")}
                            >
                              <div
                                className={[
                                  "flex justify-between items-start mb-1 gap-2",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                <span
                                  className={[
                                    "inline-block px-1.5 py-0.5 bg-zinc-800 border border-zinc-700 rounded text-[9px] text-zinc-400 font-bold uppercase tracking-wider shrink-0",
                                  ]
                                    .filter(Boolean)
                                    .join(" ")}
                                >
                                  {lore.reason}
                                </span>
                                <span
                                  className={[
                                    "text-[10px] font-mono whitespace-nowrap",
                                    lore.relevanceScore > 0.5
                                      ? "text-fuchsia-400"
                                      : "",
                                    lore.relevanceScore <= 0.5
                                      ? "text-zinc-500"
                                      : "",
                                  ]
                                    .filter(Boolean)
                                    .join(" ")}
                                >
                                  Rel: {lore.relevanceScore.toFixed(2)}
                                </span>
                              </div>
                              <p
                                className={[
                                  "text-[11px] text-zinc-300 leading-relaxed mt-2 text-wrap",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                {lore.entry.content}
                              </p>
                            </div>
                          </Fragment>
                        ))}{" "}
                        {loreEngine.retrievalCount() === 0 ? (
                          <>
                            <p
                              className={[
                                "text-[11px] text-zinc-500 italic text-center py-4",
                              ]
                                .filter(Boolean)
                                .join(" ")}
                            >
                              Belum ada konteks lore yang di-retrieve saat ini.
                              <br />
                              Generasi narasi belum ditrigger.
                            </p>
                          </>
                        ) : null}
                      </div>
                    </div>
                  </div>
                </>
              ) : activeModal === "factions" ? (
                <>
                  <div
                    className={[
                      "px-6 py-4 overflow-y-auto max-h-[65vh] flex flex-col gap-6",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {actionFeedback() ? (
                      <>
                        <div
                          className={[
                            "bg-emerald-950/90 border border-emerald-500/60 text-emerald-300 text-[11px] px-3.5 py-2 rounded-xl shadow-lg flex items-center gap-2",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          <Icon
                            name="check_circle"
                            className={[
                              "text-emerald-400 text-[16px] w-[16px] h-[16px]",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                          />
                          <span
                            className={["font-medium"]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            {actionFeedback()}
                          </span>
                        </div>
                      </>
                    ) : null}

                    <div>
                      <div
                        className={[
                          "flex items-center justify-between mb-3 border-b border-zinc-800 pb-2",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        <div
                          className={["flex items-center gap-2"]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          <Icon
                            name="flag"
                            className={[
                              "text-amber-500 text-[18px] w-[18px] h-[18px]",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                          />
                          <h4
                            className={[
                              "text-[11px] uppercase tracking-widest font-bold text-amber-500",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            Daftar Faksi & Hubungan Diplomatik
                          </h4>
                        </div>
                        <span
                          className={["text-[10px] font-mono text-zinc-500"]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          {getFactionKeys().length} Faksi Terdata
                        </span>
                      </div>

                      <div
                        className={["space-y-4 mb-6"].filter(Boolean).join(" ")}
                      >
                        {getFactionKeys().map((fname) => (
                          <Fragment key={fname}>
                            <div
                              className={[
                                "bg-zinc-950 rounded-xl border border-zinc-800 p-4 text-left transition-all hover:border-zinc-700 shadow-sm space-y-3",
                              ]
                                .filter(Boolean)
                                .join(" ")}
                            >
                              <div
                                className={[
                                  "flex flex-wrap justify-between items-start gap-2",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                <div>
                                  <div
                                    className={["flex items-center gap-2"]
                                      .filter(Boolean)
                                      .join(" ")}
                                  >
                                    <span
                                      className={[
                                        "text-[14px] font-bold text-zinc-100",
                                      ]
                                        .filter(Boolean)
                                        .join(" ")}
                                    >
                                      {gameState.factions[fname]!.name}
                                    </span>

                                    <span
                                      className={[
                                        "text-[10px] px-2 py-0.5 rounded-full font-bold uppercase tracking-wider",
                                        getFactionTier(
                                          gameState.factions[fname]!.reputation,
                                        ).badgeClass,
                                      ]
                                        .filter(Boolean)
                                        .join(" ")}
                                    >
                                      {
                                        getFactionTier(
                                          gameState.factions[fname]!.reputation,
                                        ).label
                                      }
                                    </span>

                                    {getFactionDelta(fname) ? (
                                      <>
                                        <span
                                          className={[
                                            "text-[9px] font-mono font-bold px-1.5 py-0.2 rounded border",
                                            getFactionDelta(fname)! > 0
                                              ? "text-emerald-400"
                                              : "",
                                            getFactionDelta(fname)! > 0
                                              ? "bg-emerald-500/10"
                                              : "",
                                            getFactionDelta(fname)! > 0
                                              ? "border-emerald-500/20"
                                              : "",
                                            getFactionDelta(fname)! < 0
                                              ? "text-red-400"
                                              : "",
                                            getFactionDelta(fname)! < 0
                                              ? "bg-red-500/10"
                                              : "",
                                            getFactionDelta(fname)! < 0
                                              ? "border-red-500/20"
                                              : "",
                                          ]
                                            .filter(Boolean)
                                            .join(" ")}
                                        >
                                          {getFactionDelta(fname)! > 0
                                            ? "+"
                                            : ""}
                                          {getFactionDelta(fname)} Rep
                                        </span>
                                      </>
                                    ) : null}
                                  </div>

                                  {gameState.factions[fname]!.leader ? (
                                    <>
                                      <p
                                        className={[
                                          "text-[10px] text-zinc-400 mt-1 flex items-center gap-1",
                                        ]
                                          .filter(Boolean)
                                          .join(" ")}
                                      >
                                        <Icon
                                          name="shield"
                                          className={[
                                            "text-[12px] w-[12px] h-[12px] text-zinc-500",
                                          ]
                                            .filter(Boolean)
                                            .join(" ")}
                                        />
                                        <span
                                          className={[
                                            "text-zinc-500 font-semibold",
                                          ]
                                            .filter(Boolean)
                                            .join(" ")}
                                        >
                                          Pemimpin:
                                        </span>
                                        <span
                                          className={["text-zinc-300"]
                                            .filter(Boolean)
                                            .join(" ")}
                                        >
                                          {gameState.factions[fname]!.leader}
                                        </span>
                                      </p>
                                    </>
                                  ) : null}
                                </div>

                                <div
                                  className={["text-right"]
                                    .filter(Boolean)
                                    .join(" ")}
                                >
                                  <span
                                    className={[
                                      "text-[12px] font-mono font-bold",
                                      getFactionTier(
                                        gameState.factions[fname]!.reputation,
                                      ).textColor,
                                    ]
                                      .filter(Boolean)
                                      .join(" ")}
                                  >
                                    {gameState.factions[fname]!.reputation > 0
                                      ? "+"
                                      : ""}
                                    {gameState.factions[fname]!.reputation} Rep
                                  </span>
                                  <span
                                    className={[
                                      "block text-[9px] text-zinc-500 uppercase tracking-wider font-mono",
                                    ]
                                      .filter(Boolean)
                                      .join(" ")}
                                  >
                                    Skala -100 ke +100
                                  </span>
                                </div>
                              </div>

                              <div
                                className={["space-y-1"]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                <div
                                  className={[
                                    "w-full bg-zinc-900 h-2 rounded-full overflow-hidden border border-zinc-800 relative",
                                  ]
                                    .filter(Boolean)
                                    .join(" ")}
                                >
                                  <div
                                    className={[
                                      "absolute left-1/2 top-0 bottom-0 w-0.5 bg-zinc-700 z-10",
                                    ]
                                      .filter(Boolean)
                                      .join(" ")}
                                  ></div>
                                  <div
                                    className={[
                                      "h-full transition-all duration-500",
                                      getFactionTier(
                                        gameState.factions[fname]!.reputation,
                                      ).barColor,
                                    ]
                                      .filter(Boolean)
                                      .join(" ")}
                                    style={{
                                      width:
                                        (gameState.factions[fname]!.reputation +
                                          100) /
                                          2 +
                                        "%",
                                    }}
                                  ></div>
                                </div>
                                <div
                                  className={[
                                    "flex justify-between text-[9px] text-zinc-600 font-mono",
                                  ]
                                    .filter(Boolean)
                                    .join(" ")}
                                >
                                  <span>Musuh (-100)</span>
                                  <span>Netral (0)</span>
                                  <span>Sekutu (+100)</span>
                                </div>
                              </div>

                              <p
                                className={[
                                  "text-[11px] text-zinc-400 leading-relaxed",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                {gameState.factions[fname]!.description}
                              </p>

                              {getFactionMembers(fname).length > 0 ? (
                                <>
                                  <div
                                    className={[
                                      "pt-1 border-t border-zinc-900 flex flex-wrap items-center gap-1.5",
                                    ]
                                      .filter(Boolean)
                                      .join(" ")}
                                  >
                                    <span
                                      className={[
                                        "text-[10px] text-zinc-500 font-medium mr-1",
                                      ]
                                        .filter(Boolean)
                                        .join(" ")}
                                    >
                                      Tokoh Terkait:
                                    </span>
                                    {getFactionMembers(fname).map((member) => (
                                      <Fragment key={member.key}>
                                        <span
                                          className={[
                                            "inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-zinc-900 border border-zinc-800 text-[10px] text-zinc-300",
                                          ]
                                            .filter(Boolean)
                                            .join(" ")}
                                        >
                                          <Icon
                                            name="person"
                                            className={[
                                              "text-[11px] w-[11px] h-[11px] text-zinc-500",
                                            ]
                                              .filter(Boolean)
                                              .join(" ")}
                                          />
                                          {member.name}
                                        </span>
                                      </Fragment>
                                    ))}
                                  </div>
                                </>
                              ) : null}

                              <div
                                className={[
                                  "flex flex-wrap justify-end gap-2 pt-1 border-t border-zinc-900",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                <button
                                  type="button"
                                  onClick={(event) => {
                                    interactWithFaction(fname, "support");
                                  }}
                                  className={[
                                    "px-2.5 py-1 rounded-md bg-zinc-900 hover:bg-zinc-800 text-emerald-400 hover:text-emerald-300 border border-emerald-900/40 text-[10px] font-medium flex items-center gap-1 transition-colors",
                                  ]
                                    .filter(Boolean)
                                    .join(" ")}
                                >
                                  <Icon
                                    name="handshake"
                                    className={["text-[12px] w-[12px] h-[12px]"]
                                      .filter(Boolean)
                                      .join(" ")}
                                  />
                                  Dukung di Cerita
                                </button>
                                <button
                                  type="button"
                                  onClick={(event) => {
                                    interactWithFaction(fname, "investigate");
                                  }}
                                  className={[
                                    "px-2.5 py-1 rounded-md bg-zinc-900 hover:bg-zinc-800 text-amber-400 hover:text-amber-300 border border-amber-900/40 text-[10px] font-medium flex items-center gap-1 transition-colors",
                                  ]
                                    .filter(Boolean)
                                    .join(" ")}
                                >
                                  <Icon
                                    name="search"
                                    className={["text-[12px] w-[12px] h-[12px]"]
                                      .filter(Boolean)
                                      .join(" ")}
                                  />
                                  Selidiki Rahasia
                                </button>
                              </div>
                            </div>
                          </Fragment>
                        ))}{" "}
                        {getFactionKeys().length === 0 ? (
                          <>
                            <p
                              className={[
                                "text-[11px] text-zinc-500 italic py-2",
                              ]
                                .filter(Boolean)
                                .join(" ")}
                            >
                              Belum ada faksi yang tercatat.
                            </p>
                          </>
                        ) : null}
                      </div>

                      <div
                        className={[
                          "flex items-center justify-between mb-3 border-b border-zinc-800 pb-2 pt-2",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        <div
                          className={["flex items-center gap-2"]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          <Icon
                            name="group"
                            className={[
                              "text-blue-400 text-[18px] w-[18px] h-[18px]",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                          />
                          <h4
                            className={[
                              "text-[11px] uppercase tracking-widest font-bold text-blue-400",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            Karakter & Hubungan Relasi (NPC)
                          </h4>
                        </div>
                        <div
                          className={[
                            "flex items-center gap-1 bg-zinc-950 p-0.5 rounded-lg border border-zinc-800 text-[10px]",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          <button
                            type="button"
                            onClick={(event) => {
                              setNpcFilter("all");
                            }}
                            className={[
                              "px-2 py-0.5 rounded font-mono transition-colors",
                              npcFilter === "all" ? "bg-blue-600" : "",
                              npcFilter === "all" ? "text-white" : "",
                              npcFilter !== "all" ? "text-zinc-400" : "",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            Semua
                          </button>
                          <button
                            type="button"
                            onClick={(event) => {
                              setNpcFilter("local");
                            }}
                            className={[
                              "px-2 py-0.5 rounded font-mono transition-colors",
                              npcFilter === "local" ? "bg-blue-600" : "",
                              npcFilter === "local" ? "text-white" : "",
                              npcFilter !== "local" ? "text-zinc-400" : "",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            Di Lokasi
                          </button>
                          <button
                            type="button"
                            onClick={(event) => {
                              setNpcFilter("rolling");
                            }}
                            className={[
                              "px-2 py-0.5 rounded font-mono transition-colors",
                              npcFilter === "rolling" ? "bg-blue-600" : "",
                              npcFilter === "rolling" ? "text-white" : "",
                              npcFilter !== "rolling" ? "text-zinc-400" : "",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            Aktif AI
                          </button>
                        </div>
                      </div>

                      <div className={["space-y-3"].filter(Boolean).join(" ")}>
                        {getNpcKeys().map((npc) => (
                          <Fragment key={npc}>
                            <div
                              className={[
                                "bg-zinc-950 rounded-xl border border-zinc-800 p-3.5 text-left space-y-2.5 transition-all hover:border-zinc-700",
                              ]
                                .filter(Boolean)
                                .join(" ")}
                            >
                              <div
                                className={[
                                  "flex flex-wrap justify-between items-start gap-2",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                <div
                                  className={["flex items-center gap-2.5"]
                                    .filter(Boolean)
                                    .join(" ")}
                                >
                                  <div
                                    className={[
                                      "w-8 h-8 rounded-full bg-zinc-900 border border-zinc-700 flex items-center justify-center text-zinc-400 shrink-0",
                                    ]
                                      .filter(Boolean)
                                      .join(" ")}
                                  >
                                    <Icon
                                      name="person"
                                      className={[
                                        "text-[18px] w-[18px] h-[18px]",
                                      ]
                                        .filter(Boolean)
                                        .join(" ")}
                                    />
                                  </div>
                                  <div>
                                    <div
                                      className={["flex items-center gap-2"]
                                        .filter(Boolean)
                                        .join(" ")}
                                    >
                                      <span
                                        className={[
                                          "text-[13px] font-bold text-zinc-100",
                                        ]
                                          .filter(Boolean)
                                          .join(" ")}
                                      >
                                        {getCleanNpcName(npc)}
                                      </span>
                                      {gameState.npcStates[npc]?.faksi ? (
                                        <>
                                          <span
                                            className={[
                                              "text-[9px] font-mono px-1.5 py-0.2 rounded bg-amber-500/10 text-amber-300 border border-amber-500/20",
                                            ]
                                              .filter(Boolean)
                                              .join(" ")}
                                          >
                                            {gameState.npcStates[npc]?.faksi}
                                          </span>
                                        </>
                                      ) : null}
                                    </div>
                                    <span
                                      className={[
                                        "text-[10px] text-zinc-400 font-mono flex items-center gap-1 mt-0.5",
                                      ]
                                        .filter(Boolean)
                                        .join(" ")}
                                    >
                                      <Icon
                                        name="location_on"
                                        className={[
                                          "text-[11px] w-[11px] h-[11px] text-zinc-500",
                                        ]
                                          .filter(Boolean)
                                          .join(" ")}
                                      />
                                      {gameState.npcStates[npc]?.lokasi ||
                                        gameState.npcStates[npc]?.location ||
                                        "Lokasi tidak diketahui"}
                                    </span>
                                  </div>
                                </div>

                                <div
                                  className={["flex flex-col items-end"]
                                    .filter(Boolean)
                                    .join(" ")}
                                >
                                  <div
                                    className={["flex items-center gap-1.5"]
                                      .filter(Boolean)
                                      .join(" ")}
                                  >
                                    <span
                                      className={[
                                        "text-[10px] px-2 py-0.5 rounded-full font-bold uppercase tracking-wider",
                                        getNpcTrustInfo(npc).badgeClass,
                                      ]
                                        .filter(Boolean)
                                        .join(" ")}
                                    >
                                      {getNpcTrustInfo(npc).tier}
                                    </span>
                                    <span
                                      className={[
                                        "text-[12px] font-mono font-bold text-amber-400",
                                      ]
                                        .filter(Boolean)
                                        .join(" ")}
                                    >
                                      {getNpcTrustInfo(npc).value}/100
                                    </span>
                                  </div>
                                  {getNpcTrustInfo(npc).delta ? (
                                    <>
                                      <span
                                        className={[
                                          "text-[9px] font-mono font-bold mt-0.5",
                                          getNpcTrustInfo(npc).delta! > 0
                                            ? "text-emerald-400"
                                            : "",
                                          getNpcTrustInfo(npc).delta! < 0
                                            ? "text-red-400"
                                            : "",
                                        ]
                                          .filter(Boolean)
                                          .join(" ")}
                                      >
                                        {getNpcTrustInfo(npc).delta! > 0
                                          ? "+"
                                          : ""}
                                        {getNpcTrustInfo(npc).delta} Trust
                                      </span>
                                    </>
                                  ) : null}
                                </div>
                              </div>

                              <div
                                className={[
                                  "w-full bg-zinc-900 h-1.5 rounded-full overflow-hidden border border-zinc-800",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                <div
                                  className={[
                                    "h-full transition-all duration-500",
                                    getNpcTrustInfo(npc).barColor,
                                  ]
                                    .filter(Boolean)
                                    .join(" ")}
                                  style={{
                                    width: getNpcTrustInfo(npc).value + "%",
                                  }}
                                ></div>
                              </div>

                              <div
                                className={[
                                  "grid grid-cols-1 sm:grid-cols-3 gap-1.5 pt-1 text-[10px] text-zinc-400 border-t border-zinc-900",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                <div>
                                  <strong
                                    className={["text-zinc-500"]
                                      .filter(Boolean)
                                      .join(" ")}
                                  >
                                    Status:
                                  </strong>
                                  <span
                                    className={["text-zinc-300 ml-1"]
                                      .filter(Boolean)
                                      .join(" ")}
                                  >
                                    {gameState.npcStates[npc]?.status ||
                                      "Normal"}
                                  </span>
                                </div>
                                <div>
                                  <strong
                                    className={["text-zinc-500"]
                                      .filter(Boolean)
                                      .join(" ")}
                                  >
                                    Mood:
                                  </strong>
                                  <span
                                    className={["text-zinc-300 ml-1 italic"]
                                      .filter(Boolean)
                                      .join(" ")}
                                  >
                                    {gameState.npcStates[npc]?.mood || "Netral"}
                                  </span>
                                </div>
                                <div
                                  className={["sm:truncate"]
                                    .filter(Boolean)
                                    .join(" ")}
                                >
                                  <strong
                                    className={["text-zinc-500"]
                                      .filter(Boolean)
                                      .join(" ")}
                                  >
                                    Aktivitas:
                                  </strong>
                                  <span
                                    className={["text-zinc-300 ml-1"]
                                      .filter(Boolean)
                                      .join(" ")}
                                  >
                                    {gameState.npcStates[npc]?.aktivitas ||
                                      gameState.npcStates[npc]?.activity ||
                                      "Menunggu"}
                                  </span>
                                </div>
                              </div>

                              <div
                                className={[
                                  "flex justify-end gap-2 pt-1 border-t border-zinc-900",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                <button
                                  type="button"
                                  onClick={(event) => {
                                    interactWithNpc(npc, "talk");
                                  }}
                                  className={[
                                    "px-2.5 py-1 rounded-md bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white border border-zinc-800 text-[10px] flex items-center gap-1 transition-colors",
                                  ]
                                    .filter(Boolean)
                                    .join(" ")}
                                >
                                  <Icon
                                    name="chat"
                                    className={["text-[12px] w-[12px] h-[12px]"]
                                      .filter(Boolean)
                                      .join(" ")}
                                  />
                                  Ajak Bicara
                                </button>
                                <button
                                  type="button"
                                  onClick={(event) => {
                                    interactWithNpc(npc, "collaborate");
                                  }}
                                  className={[
                                    "px-2.5 py-1 rounded-md bg-zinc-900 hover:bg-zinc-800 text-blue-400 hover:text-blue-300 border border-blue-900/40 text-[10px] flex items-center gap-1 transition-colors",
                                  ]
                                    .filter(Boolean)
                                    .join(" ")}
                                >
                                  <Icon
                                    name="handshake"
                                    className={["text-[12px] w-[12px] h-[12px]"]
                                      .filter(Boolean)
                                      .join(" ")}
                                  />
                                  Ajak Kerja Sama
                                </button>
                              </div>
                            </div>
                          </Fragment>
                        ))}{" "}
                        {getNpcKeys().length === 0 ? (
                          <>
                            <div
                              className={[
                                "py-6 text-center border border-zinc-800 border-dashed rounded-xl bg-zinc-950/40",
                              ]
                                .filter(Boolean)
                                .join(" ")}
                            >
                              <Icon
                                name="person_off"
                                className={["text-zinc-600 text-2xl mb-1"]
                                  .filter(Boolean)
                                  .join(" ")}
                              />
                              <p
                                className={[
                                  "text-[11px] text-zinc-400 font-medium",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                Tidak ada karakter di filter ini.
                              </p>
                              <p
                                className={["text-[10px] text-zinc-500 mt-0.5"]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                Pilih filter "Semua" untuk melihat seluruh
                                karakter yang ada di dunia.
                              </p>
                            </div>
                          </>
                        ) : null}
                      </div>
                    </div>
                  </div>
                </>
              ) : activeModal === "graph" ? (
                <>
                  <div
                    className={["h-[75vh] w-full"].filter(Boolean).join(" ")}
                  >
                    <KnowledgeGraph />
                  </div>
                </>
              ) : activeModal === "quests" ? (
                <>
                  <div className={["p-6"].filter(Boolean).join(" ")}>
                    {gameState.combat && gameState.combat.inCombat ? (
                      <>
                        <div
                          className={[
                            "mb-6 border border-red-900/50 bg-red-950/20 rounded-xl p-4 relative overflow-hidden",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          <div
                            className={["absolute top-0 right-0 p-2 opacity-10"]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            <Icon
                              name="warning"
                              className={["text-6xl text-red-500"]
                                .filter(Boolean)
                                .join(" ")}
                            />
                          </div>
                          <h4
                            className={[
                              "text-red-500 font-bold uppercase tracking-widest text-xs mb-3 flex items-center gap-2",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            <Icon
                              name="security"
                              className={["text-[16px] w-[16px] h-[16px]"]
                                .filter(Boolean)
                                .join(" ")}
                            />
                            Combat Aktif
                          </h4>
                          <p
                            className={["text-[11px] text-zinc-400 mb-2"]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            Advantage:
                            <span
                              className={["capitalize text-zinc-200"]
                                .filter(Boolean)
                                .join(" ")}
                            >
                              {gameState.combat.advantage}
                            </span>
                          </p>
                          <div
                            className={["space-y-2"].filter(Boolean).join(" ")}
                          >
                            {gameState.combat.enemies.map((enemy) => (
                              <Fragment key={enemy.name}>
                                <div
                                  className={[
                                    "flex items-center justify-between bg-zinc-900/80 p-2 rounded border border-red-900/30",
                                  ]
                                    .filter(Boolean)
                                    .join(" ")}
                                >
                                  <span
                                    className={[
                                      "text-[12px] font-bold text-red-100",
                                    ]
                                      .filter(Boolean)
                                      .join(" ")}
                                  >
                                    {enemy.name}
                                  </span>
                                  <div
                                    className={["text-right"]
                                      .filter(Boolean)
                                      .join(" ")}
                                  >
                                    <span
                                      className={[
                                        "block text-[10px] text-red-400 font-mono",
                                      ]
                                        .filter(Boolean)
                                        .join(" ")}
                                    >
                                      HP: {enemy.hp}
                                    </span>
                                    <span
                                      className={[
                                        "block text-[10px] text-zinc-500",
                                      ]
                                        .filter(Boolean)
                                        .join(" ")}
                                    >
                                      {enemy.status}
                                    </span>
                                  </div>
                                </div>
                              </Fragment>
                            ))}
                          </div>
                        </div>
                      </>
                    ) : null}

                    <h4
                      className={[
                        "text-zinc-500 font-bold uppercase tracking-widest text-xs mb-4",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      Misi & Objektif
                    </h4>
                    <div className={["space-y-4"].filter(Boolean).join(" ")}>
                      {getQuests().map((q) => (
                        <Fragment key={q.id}>
                          <div
                            className={[
                              "border border-zinc-800 bg-zinc-950 rounded-xl p-4",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            <div
                              className={[
                                "flex items-center justify-between mb-2",
                              ]
                                .filter(Boolean)
                                .join(" ")}
                            >
                              <h5
                                className={[
                                  "text-[13px] font-bold text-zinc-200",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                {q.title}
                              </h5>
                              <span
                                className={[
                                  "text-[9px] uppercase tracking-wider px-2 py-0.5 rounded-full font-bold border",
                                  q.status === "completed"
                                    ? "bg-emerald-500/20"
                                    : "",
                                  q.status === "completed"
                                    ? "text-emerald-400"
                                    : "",
                                  q.status === "completed"
                                    ? "border-emerald-500/30"
                                    : "",
                                  q.status === "failed" ? "bg-red-500/20" : "",
                                  q.status === "failed" ? "text-red-400" : "",
                                  q.status === "failed"
                                    ? "border-red-500/30"
                                    : "",
                                  q.status === "active"
                                    ? "bg-orange-500/20"
                                    : "",
                                  q.status === "active"
                                    ? "text-orange-400"
                                    : "",
                                  q.status === "active"
                                    ? "border-orange-500/30"
                                    : "",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                {q.status}
                              </span>
                            </div>
                            <p
                              className={[
                                "text-[11px] text-zinc-400 leading-relaxed mb-4",
                              ]
                                .filter(Boolean)
                                .join(" ")}
                            >
                              {q.description}
                            </p>

                            {q.objectives && q.objectives.length > 0 ? (
                              <>
                                <div
                                  className={["space-y-1.5"]
                                    .filter(Boolean)
                                    .join(" ")}
                                >
                                  {q.objectives.map((obj) => (
                                    <Fragment key={obj}>
                                      <div
                                        className={[
                                          "flex items-start gap-2 text-[11px]",
                                        ]
                                          .filter(Boolean)
                                          .join(" ")}
                                      >
                                        <Icon
                                          name={
                                            q.status === "completed"
                                              ? "check_circle"
                                              : "radio_button_unchecked"
                                          }
                                          className={[
                                            "text-[14px] w-[14px] h-[14px] mt-0.5",
                                            q.status === "completed"
                                              ? "text-emerald-500"
                                              : "",
                                            q.status !== "completed"
                                              ? "text-zinc-600"
                                              : "",
                                          ]
                                            .filter(Boolean)
                                            .join(" ")}
                                        />
                                        <span
                                          className={["text-zinc-300"]
                                            .filter(Boolean)
                                            .join(" ")}
                                        >
                                          {obj}
                                        </span>
                                      </div>
                                    </Fragment>
                                  ))}
                                </div>
                              </>
                            ) : null}
                          </div>
                        </Fragment>
                      ))}{" "}
                      {getQuests().length === 0 ? (
                        <>
                          <p
                            className={[
                              "text-center text-[12px] text-zinc-600 py-8 italic",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            Belum ada misi aktif saat ini.
                          </p>
                        </>
                      ) : null}
                    </div>
                  </div>
                </>
              ) : activeModal === "timeline" ? (
                <>
                  <div
                    className={["p-4 overflow-y-auto max-h-[80vh]"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    <TimelineExplorer />
                  </div>
                </>
              ) : activeModal === "homology" ? (
                <>
                  <div
                    className={["p-4 overflow-y-auto max-h-[80vh]"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    <HomologyVisualizer />
                  </div>
                </>
              ) : (
                <>
                  <div
                    className={[
                      "p-6 flex flex-col items-center justify-center text-center gap-3 opacity-60",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    <Icon
                      name="construction"
                      className={["text-4xl text-zinc-600 mb-2"]
                        .filter(Boolean)
                        .join(" ")}
                    />
                    <p
                      className={["text-sm font-medium"]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      Modul {String(activeModal).replace(/^./, (c: string) => c.toUpperCase())}{" "}
                      sedang dalam tahap pengembangan (v1.2).
                      <br />
                      Guardian Engine difokuskan pada simulasi state saat ini.
                    </p>
                  </div>
                </>
              )}
              <div
                className={[
                  "p-3 bg-zinc-950 border-t border-zinc-800 flex justify-end",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                <button
                  onClick={(event) => {
                    closeModal();
                  }}
                  className={[
                    "px-4 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-sm font-medium transition-colors",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        </>
      ) : null}
    </>
  );
}
