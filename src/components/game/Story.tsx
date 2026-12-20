import { Fragment, useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";

import { useChronos, useEngine, useGameState } from "@/game/react";
import {
  getWeekdayName,
  resolveChronicleEntriesTemporalCoords,
} from "@/game/game-state/temporal-speech-guard";
export function Story() {
  const gameState = useGameState();
  const engine = useEngine();
  const chronos = useChronos();
  const [customAction, setCustomAction] = useState("");
  const [showQuestDrawer, setShowQuestDrawer] = useState(false);
  const [showCombatDrawer, setShowCombatDrawer] = useState(true);
  const [inspectedName, setInspectedName] = useState<string | null>(null);
  const [panelEntered, setPanelEntered] = useState(false);
  const scrollContainer = useRef<HTMLDivElement>(null);
  const previous = useRef({ length: 0, processing: false });
  const processing = engine.isProcessing();
  const length = gameState.chronicle.length;
  const [showActions, setShowActions] = useState(false);
  const lastScrollTop = useRef(0);
  const storyId = gameState.activeStoryId();
  const scrollKey = `storyScroll:${storyId}`;
  const activeTab = gameState.activeTab();
  const stateVersion = gameState.stateVersion();
  const needsRestore = useRef(true);
  const sawProcessing = useRef(false);
  useEffect(() => {
    // re-entering the story tab or switching story: bring back the saved position
    if (activeTab === "story") needsRestore.current = true;
  }, [activeTab, storyId]);
  const checkActions = (fromScroll: boolean) => {
    const node = scrollContainer.current;
    if (!node) return;
    const distance = node.scrollHeight - node.scrollTop - node.clientHeight;
    const goingUp = node.scrollTop < lastScrollTop.current - 2;
    lastScrollTop.current = node.scrollTop;
    if (node.scrollHeight <= node.clientHeight + 4 || distance < 24) {
      setShowActions(true);
    } else if (!fromScroll || (goingUp && distance > 60)) {
      setShowActions(false);
    }
  };
  const panelCloseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    // re-evaluate after a new scene lands (after its scroll animation)
    const t = window.setTimeout(() => checkActions(false), 700);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [length, processing]);
  useEffect(() => {
    if (gameState.pendingStoryAction) {
      const action = gameState.pendingStoryAction;
      gameState.pendingStoryAction = undefined;
      setCustomAction(action);
    }
  }, [gameState, activeTab, stateVersion]);
  useEffect(() => {
    let cancelled = false;
    let rafId = 0;
    let cleanupListeners: (() => void) | null = null;

    if (
      previous.current.length !== length ||
      previous.current.processing !== processing
    ) {
      if (processing) sawProcessing.current = true;
      // only a scene produced by a turn counts as "new"; loading a saved story does not
      const grew =
        length > previous.current.length && previous.current.length > 0 && sawProcessing.current;
      if (grew && !processing) sawProcessing.current = false;
      previous.current = { length, processing };
      const node = scrollContainer.current;
      if (node) {
        const last = node.querySelector<HTMLElement>("article[data-latest='true']");
        if (grew && last) {
          // offsetTop ignores the rise animation's transform, so the stop point is exact
          rafId = requestAnimationFrame(() => {
            if (cancelled) return;
            let top = 0;
            let el: HTMLElement | null = last;
            while (el && el !== node) {
              top += el.offsetTop;
              el = el.offsetParent as HTMLElement | null;
            }
            node.scrollTo({ top: Math.max(0, top - 4), behavior: "smooth" });
          });
        } else if (processing) {
          node.scrollTo({ top: node.scrollHeight, behavior: "smooth" });
        }
      }
    }
    if (needsRestore.current && activeTab === "story" && length > 0 && !processing) {
      const node = scrollContainer.current;
      if (node && node.clientHeight > 0) {
        needsRestore.current = false;
        let saved = 0;
        try {
          saved = Number(localStorage.getItem(scrollKey) || 0);
        } catch {
          saved = 0;
        }
        if (Number.isFinite(saved) && saved > 0) {
          // content (fonts, long scenes) may still be laying out: keep re-applying
          // until the height has settled, unless the reader starts scrolling first
          let frames = 0;
          let stable = 0;
          let lastHeight = -1;
          let userMoved = false;
          const stop = () => (userMoved = true);
          node.addEventListener("wheel", stop, { once: true, passive: true });
          node.addEventListener("touchstart", stop, { once: true, passive: true });
          cleanupListeners = () => {
            node.removeEventListener("wheel", stop);
            node.removeEventListener("touchstart", stop);
          };
          const apply = () => {
            if (cancelled || userMoved) {
              cleanupListeners?.();
              cleanupListeners = null;
              return;
            }
            if (Math.abs(node.scrollTop - saved) > 1) node.scrollTop = saved;
            lastScrollTop.current = node.scrollTop;
            stable = node.scrollHeight === lastHeight ? stable + 1 : 0;
            lastHeight = node.scrollHeight;
            if (frames++ < 120 && stable < 20) {
              rafId = requestAnimationFrame(apply);
            } else {
              cleanupListeners?.();
              cleanupListeners = null;
              checkActions(false);
            }
          };
          apply();
        }
      }
    }

    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      cleanupListeners?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [length, processing, activeTab, storyId, scrollKey]);
  const latestChoices =
    gameState.narrativeTemplate === "novel"
      ? []
      : (gameState.chronicle[length - 1]?.choices ?? []);
  const getQuestKeys = () => Object.keys(gameState.quests || {});
  const getActiveQuestCount = () =>
    Object.values(gameState.quests || {}).filter((q) => q.status === "active")
      .length;
  const toggleQuestDrawer = () => setShowQuestDrawer((v) => !v);
  const toggleCombatDrawer = () => setShowCombatDrawer((v) => !v);
  function isMc(name: string) {
    if (!name) return false;
    const lower = name.trim().toLowerCase();
    const mcName = (gameState.mcState.name || "").trim().toLowerCase();
    if (lower === "aku" || lower === "mc" || lower === "player") return true;
    if (!mcName) return false;
    if (lower === mcName) return true;
    const escaped = mcName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(^|[^\\p{L}\\p{N}_])${escaped}($|[^\\p{L}\\p{N}_])`, "iu").test(lower);
  }
  const advanceManualTime = (minutes: number) => {
    const currentLoc = (
      gameState.mcState.locationName ||
      gameState.mcState.location ||
      ""
    )
      .trim()
      .toLowerCase();
    const activeSceneNpcNames = currentLoc
      ? Object.entries(gameState.npcStates || {})
          .filter(([, npc]) => {
            const loc = (npc?.lokasi || npc?.location || "").trim().toLowerCase();
            return (
              loc.length > 0 &&
              (loc === currentLoc ||
                loc.includes(currentLoc) ||
                currentLoc.includes(loc))
            );
          })
          .map(([k, npc]) => npc?.nama || k)
      : [];
    chronos.advanceTime(minutes, { activeSceneNpcNames });
  };
  const sky = chronos.getSkyAtmosphere(gameState.mcState.time);
  const chronicleCoords = resolveChronicleEntriesTemporalCoords(
    gameState.chronicle,
    gameState.mcState.day || 1,
    gameState.mcState.time || "08:00",
  );
  const makeChoice = (text: string) => {
    if (engine.isProcessing()) return;
    void engine.processTurn(text);
  };
  async function submitCustomAction() {
    if (engine.isProcessing()) return;
    const trimmed = customAction.trim();
    if (!trimmed) return;
    await engine.processTurn(trimmed);
    if (!engine.lastError()) {
      setCustomAction("");
    }
  }
  const startSimulation = () => {
    if (engine.isProcessing()) return;
    void engine.processTurn(gameState.getInitialStoryPrompt());
  };

  function findNpc(name: string) {
    const lower = name.trim().toLowerCase();
    if (!lower) return undefined;
    const entries = Object.entries(gameState.npcStates || {});
    for (const [key, npc] of entries) {
      const display = (npc.nama || key.replaceAll("_", " ")).trim().toLowerCase();
      if (display === lower) {
        return { key, npc };
      }
    }
    for (const [key, npc] of entries) {
      const display = (npc.nama || key.replaceAll("_", " ")).trim().toLowerCase();
      if (display && (lower.includes(display) || display.includes(lower))) {
        return { key, npc };
      }
    }
    return undefined;
  }

  function openCharacterPanel(name: string) {
    if (panelCloseTimer.current) {
      clearTimeout(panelCloseTimer.current);
      panelCloseTimer.current = null;
    }
    setInspectedName(name);
    setPanelEntered(false);
    requestAnimationFrame(() => requestAnimationFrame(() => setPanelEntered(true)));
  }

  function closeCharacterPanel() {
    if (panelCloseTimer.current) {
      clearTimeout(panelCloseTimer.current);
    }
    setPanelEntered(false);
    panelCloseTimer.current = setTimeout(() => {
      panelCloseTimer.current = null;
      setInspectedName(null);
    }, 200);
  }

  useEffect(
    () => () => {
      if (panelCloseTimer.current) {
        clearTimeout(panelCloseTimer.current);
      }
    },
    [],
  );

  useEffect(() => {
    if (!inspectedName) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeCharacterPanel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [inspectedName]);

  const inspectedNpc = inspectedName ? findNpc(inspectedName) : undefined;
  const inspectedIsMc = inspectedName ? isMc(inspectedName) : false;

  return (
    <div className="flex flex-col h-full bg-zinc-950 text-zinc-200 font-sans relative">
      <div className="min-h-9 border-b border-zinc-800/80 px-3.5 sm:px-6 flex items-center justify-between gap-2 bg-zinc-950/95 shrink-0 z-10 text-xs">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1 overflow-hidden">
          {getQuestKeys().length > 0 ? (
            <>
              <button
                type="button"
                onClick={() => toggleQuestDrawer()}
                className="flex items-center gap-1.5 py-1 text-zinc-300 hover:text-emerald-400 transition-colors font-mono text-[11px] tabular-nums whitespace-nowrap shrink-0"
              >
                <Icon
                  className="text-[14px] w-[14px] h-[14px] text-amber-400"
                  name="flag"
                />
                <span>Misi ({getActiveQuestCount()})</span>
                <Icon
                  className="text-[13px] w-[13px] h-[13px] text-zinc-500"
                  name={showQuestDrawer ? "expand_less" : "expand_more"}
                />
              </button>
            </>
          ) : (
            <>
              <span className="text-[11px] font-mono text-zinc-500 whitespace-nowrap shrink-0">
                Kronik Aktif
              </span>
            </>
          )}

          <div className="flex md:hidden items-center gap-1.5 text-[11px] text-zinc-400 font-mono tabular-nums min-w-0 overflow-hidden">
            <span className="text-zinc-700 shrink-0" aria-hidden="true">
              ·
            </span>
            <span className="whitespace-nowrap shrink-0">
              H{gameState.mcState.day || 1}
              <span className="hidden sm:inline">
                {" "}({getWeekdayName(gameState.mcState.day)})
              </span>
            </span>
            <span className="text-zinc-700 shrink-0" aria-hidden="true">
              ·
            </span>
            <span className="text-emerald-400 shrink-0">
              {gameState.mcState.time || "08:00"}
            </span>
            <span className="text-zinc-700 hidden sm:inline shrink-0" aria-hidden="true">
              ·
            </span>
            <span className="truncate hidden sm:inline-block max-w-[140px] align-bottom">
              {gameState.mcState.locationName || gameState.mcState.location}
            </span>
          </div>

          {gameState.combat.inCombat ? (
            <>
              <span className="text-zinc-700 shrink-0" aria-hidden="true">
                ·
              </span>
              <button
                type="button"
                onClick={() => toggleCombatDrawer()}
                className="flex items-center gap-1 py-1 text-red-400 hover:text-red-300 font-mono text-[11px] uppercase tracking-wider whitespace-nowrap shrink-0"
              >
                <Icon className="text-[14px] w-[14px] h-[14px]" name="gavel" />
                <span>Tempur ({gameState.combat.enemies.length})</span>
              </button>
            </>
          ) : null}
        </div>

        <div className="flex items-center gap-2 sm:gap-3 font-mono text-[11px] tabular-nums shrink-0 pl-1">
          <button
            onClick={() => advanceManualTime(60)}
            disabled={engine.isProcessing()}
            className="text-zinc-400 hover:text-zinc-100 disabled:opacity-40 transition-colors flex items-center gap-1 py-1 px-1 whitespace-nowrap"
            title="Lewatkan waktu 1 jam untuk memicu jadwal dunia dan perubahan langit"
          >
            <Icon className="text-[13px] w-[13px] h-[13px]" name="schedule" />
            <span>+1j</span>
          </button>
          <span className="text-zinc-800" aria-hidden="true">
            /
          </span>
          <div
            className="flex items-center gap-1.5 whitespace-nowrap select-none"
            title={
              "Suasana Langit (" +
              (gameState.mcState.time || "08:00") +
              "): " +
              sky.description
            }
          >
            <Icon
              className={sky.colorClass + " text-[13px] w-[13px] h-[13px]"}
              name={sky.icon}
            />
            <span className={sky.colorClass}>{sky.label}</span>
          </div>
        </div>
      </div>

      {showQuestDrawer && getQuestKeys().length > 0 ? (
        <>
          <div className="border-b border-zinc-800/80 bg-zinc-950/98 px-4 sm:px-6 py-2.5 shrink-0 z-10">
            <div className="max-w-5xl w-full mx-auto divide-y divide-zinc-800/60">
              {getQuestKeys().map((key, index) => {
                const q = gameState.quests[key];
                return (
                  <Fragment key={key}>
                    <div className="py-1.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-baseline justify-between gap-1 text-xs">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-zinc-200">
                            {q.title}
                          </span>
                          <span className="text-zinc-600" aria-hidden="true">
                            ·
                          </span>
                          <span
                            className={[
                              "font-mono text-[10px] uppercase tracking-wider",
                              q.status === "active" ? "text-amber-400" : "",
                              q.status === "completed"
                                ? "text-emerald-400"
                                : "",
                              q.status === "failed" ? "text-red-400" : "",
                            ].join(" ")}
                          >
                            {q.status}
                          </span>
                        </div>
                        <p className="text-zinc-400 text-[11px] mt-0.5">
                          {q.description}
                        </p>
                      </div>
                      {q.objectives && q.objectives.length > 0 ? (
                        <>
                          <div className="text-[11px] text-zinc-400 font-mono shrink-0 sm:text-right">
                            {q.objectives.map((obj, index) => {
                              const last = index === q.objectives.length - 1;
                              return (
                                <Fragment key={`${index}-${obj}`}>
                                  <span>{obj}</span>
                                  {!last ? (
                                    <>
                                      <span className="text-zinc-700"> · </span>
                                    </>
                                  ) : null}
                                </Fragment>
                              );
                            })}
                          </div>
                        </>
                      ) : null}
                    </div>
                  </Fragment>
                );
              })}
            </div>
          </div>
        </>
      ) : null}

      {gameState.combat.inCombat && showCombatDrawer ? (
        <>
          <div className="border-b border-red-900/50 bg-red-950/15 px-4 sm:px-6 py-2 shrink-0 z-10">
            <div className="max-w-5xl w-full mx-auto flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-red-400 font-mono uppercase tracking-wider text-[11px]">
                <Icon
                  className="text-[15px] w-[15px] h-[15px]"
                  name="warning"
                />
                <span>Situasi Tempur</span>
                <span className="text-zinc-600" aria-hidden="true">
                  ·
                </span>
                <span className="text-zinc-300">
                  Posisi: {gameState.combat.advantage}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-[11px] font-mono tabular-nums">
                {gameState.combat.enemies.map((enemy, index) => {
                  return (
                    <Fragment key={`${index}-${enemy.name}`}>
                      <div className="flex items-center gap-1.5">
                        <span className="text-zinc-200 font-sans font-medium">
                          {enemy.name}
                        </span>
                        <span className="text-zinc-600" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-red-400">{enemy.hp}</span>
                        <span className="text-zinc-600" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-zinc-400">{enemy.status}</span>
                      </div>
                    </Fragment>
                  );
                })}
              </div>
            </div>
          </div>
        </>
      ) : null}

      {engine.lastError() ? (
        <div
          role="alert"
          className="border-b border-red-900/60 bg-red-950/30 px-4 sm:px-6 py-2 shrink-0 z-10"
        >
          <div className="max-w-5xl w-full mx-auto flex items-center justify-between gap-3 text-xs text-red-300">
            <div className="flex items-center gap-2 min-w-0">
              <Icon className="text-[15px] w-[15px] h-[15px] text-red-400 shrink-0" name="error_outline" />
              <span className="truncate">{engine.lastError()}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {engine.lastFailedChoice() ? (
                <button
                  type="button"
                  disabled={engine.isProcessing()}
                  onClick={() => {
                    const retryText = engine.lastFailedChoice();
                    if (retryText && !engine.isProcessing()) {
                      void engine.processTurn(retryText);
                    }
                  }}
                  className="px-2 py-0.5 border border-red-500/60 hover:bg-red-500/20 disabled:opacity-40 text-red-200 font-mono text-[11px] uppercase tracking-wider transition-colors"
                >
                  Coba Lagi
                </button>
              ) : null}
              <button
                type="button"
                aria-label="Tutup pesan galat"
                onClick={() => {
                  engine.lastError.set(null);
                  engine.lastFailedChoice.set(null);
                }}
                className="text-red-400 hover:text-red-200 shrink-0"
              >
                <Icon className="text-[15px] w-[15px] h-[15px]" name="close" />
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <div
        ref={scrollContainer}
        onScroll={() => {
          checkActions(true);
          const node = scrollContainer.current;
          if (node && node.clientHeight > 0 && !needsRestore.current) {
            try {
              localStorage.setItem(scrollKey, String(Math.round(node.scrollTop)));
            } catch {
              /* ignore storage quota/privacy mode */
            }
          }
        }}
        className="relative flex-1 overflow-y-auto [overflow-anchor:none] px-6 sm:px-10 py-4"
      >
        {gameState.chronicle.length === 0 && !engine.isProcessing() ? (
          <div className="max-w-2xl w-full mx-auto min-h-full flex flex-col justify-center py-8 sm:py-12">
            <div className="border-y border-zinc-800/80 py-6 sm:py-8 space-y-5">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-zinc-400">
                  <span>{gameState.activeStory()?.worldSetting || "Dunia Terbuka"}</span>
                  <span className="text-zinc-700" aria-hidden="true">·</span>
                  <span>{gameState.mcState.name} ({gameState.mcState.title || "Pengembara"})</span>
                  <span className="text-zinc-700" aria-hidden="true">·</span>
                  <span className="text-emerald-400">{gameState.mcState.locationName || gameState.mcState.location || "Titik Awal"}</span>
                </div>
                <h1 className="text-2xl sm:text-3xl font-serif font-medium text-zinc-100 leading-snug">
                  {gameState.activeStory()?.title || "Kisah Petualangan"}
                </h1>
              </div>

              <p className="story-prose text-zinc-300 italic border-l border-zinc-700 pl-4">
                "{gameState.getInitialStoryPrompt()}"
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  id="btn-start-adventure"
                  onClick={() => startSimulation()}
                  className="px-4 py-2.5 border border-emerald-500/70 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 font-mono text-xs uppercase tracking-wider transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
                >
                  <Icon
                    className="text-[15px] w-[15px] h-[15px]"
                    name="play_arrow"
                  />
                  <span>Mulai Kronik</span>
                </button>
                <button
                  type="button"
                  onClick={() => gameState.showStoryManagerModal.set(true)}
                  className="px-4 py-2.5 border border-zinc-800 hover:border-zinc-700 hover:bg-zinc-900/50 text-zinc-300 text-xs transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
                >
                  <Icon
                    className="text-[15px] w-[15px] h-[15px] text-zinc-400"
                    name="auto_stories"
                  />
                  <span>Ganti atau Buat Cerita</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="max-w-5xl w-full mx-auto divide-y divide-zinc-800/60">
            {gameState.chronicle.map((entry, turnIdx) => {
              const coord = chronicleCoords[turnIdx];
              const entryDay = coord?.day ?? entry.mc_state?.day ?? (gameState.mcState.day || 1);
              const entryWeekday = entry.sceneWeekday || coord?.weekday || getWeekdayName(entryDay);
              const entryTime = entry.mc_state?.time || coord?.time;
              return (
                <Fragment key={turnIdx}>
                  <article
                    data-latest={turnIdx === length - 1 ? "true" : undefined}
                    className={[
                      "py-4 first:pt-0 space-y-3.5",
                      turnIdx === length - 1 ? "scene-rise" : "",
                    ].join(" ")}
                  >
                    <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-widest text-zinc-500 tabular-nums">
                      <span>
                        Giliran {String(turnIdx + 1).padStart(2, "0")} · Hari {entryDay} ({entryWeekday})
                      </span>
                      {entry.mc_state?.locationName || entry.mc_state?.location || entryTime ? (
                        <>
                          <span>
                            {entry.mc_state?.locationName ||
                              entry.mc_state?.location}
                            {entryTime ? (
                              <> · {entryTime} </>
                            ) : null}
                          </span>
                        </>
                      ) : null}
                    </div>

                    {entry.narrative_blocks &&
                    entry.narrative_blocks.length > 0 ? (
                      <>
                        <div className="space-y-3.5">
                          {entry.narrative_blocks.map((block, index) => {
                            return (
                              <Fragment key={index}>
                                <div className="space-y-1.5">
                                  {block.name || block.action ? (
                                    <>
                                      <div className="flex flex-wrap items-baseline gap-2 text-xs">
                                        {block.name ? (
                                          <>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                openCharacterPanel(block.name)
                                              }
                                              title="Lihat data karakter"
                                              className={[
                                                "font-mono font-bold uppercase tracking-wider text-[11px] cursor-pointer underline decoration-dotted underline-offset-4 decoration-zinc-600 hover:decoration-current transition-colors",
                                                isMc(block.name)
                                                  ? "text-emerald-400 hover:text-emerald-300"
                                                  : "",
                                                !isMc(block.name)
                                                  ? "text-amber-400 hover:text-amber-300"
                                                  : "",
                                              ].join(" ")}
                                            >
                                              {block.name}
                                            </button>
                                          </>
                                        ) : null}
                                        {block.action ? (
                                          <>
                                            <span
                                              className="text-zinc-600"
                                              aria-hidden="true"
                                            >
                                              ·
                                            </span>
                                            <span className="text-zinc-200 italic font-normal story-prose">
                                              {block.action}
                                            </span>
                                          </>
                                        ) : null}
                                      </div>
                                    </>
                                  ) : null}

                                  {block.narration ? (
                                    <>
                                      <div className="text-zinc-50 whitespace-pre-wrap story-prose">
                                        {block.narration}
                                      </div>
                                    </>
                                  ) : null}

                                  {block.dialogue && block.dialogue !== "..." ? (
                                    <>
                                      <blockquote className="pl-3 border-l border-zinc-400/50 text-zinc-50 italic story-prose">
                                        "{block.dialogue}"
                                      </blockquote>
                                    </>
                                  ) : null}
                                </div>
                              </Fragment>
                            );
                          })}
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="text-zinc-50 whitespace-pre-wrap story-prose">
                          {entry.narrative}
                        </div>
                      </>
                    )}
                  </article>
                </Fragment>
              );
            })}

            {engine.isProcessing() ? (
              <>
                <div className="py-4 flex items-center gap-2 text-zinc-400 font-mono text-xs">
                  <Icon
                    className="animate-spin text-emerald-500 text-[15px] w-[15px] h-[15px]"
                    name="autorenew"
                  />
                  <span>Merangkai kelanjutan kronik...</span>
                </div>
              </>
            ) : null}
          </div>
        )}
      </div>

      {!(gameState.chronicle.length === 0 && !engine.isProcessing()) ? (
      <div className="border-t border-zinc-800/80 bg-zinc-950 px-4 sm:px-8 py-2.5 shrink-0">
        {false ? (
          <></>
        ) : (
          <>
            {" "}
            {(latestChoices.length > 0 || gameState.narrativeTemplate === "novel") && !engine.isProcessing() ? (
              <div
                className={[
                  "grid transition-[grid-template-rows,opacity,transform] duration-300 ease-out",
                  showActions
                    ? "grid-rows-[1fr] opacity-100 translate-y-0"
                    : "grid-rows-[0fr] opacity-0 translate-y-6 pointer-events-none",
                ].join(" ")}
              >
                <div className="overflow-hidden min-h-0">
                <div className="max-w-5xl w-full mx-auto space-y-2">
                  {latestChoices.length > 0 ? (
                  <div className="divide-y divide-zinc-800/60 border-b border-zinc-800/60">
                    {latestChoices.map((choice, idx) => {
                      return (
                        <Fragment key={`${idx}-${choice.id}`}>
                          <button
                            onClick={() => makeChoice(choice.text)}
                            className="w-full text-left py-1.5 px-1 hover:bg-zinc-900/50 transition-colors flex items-baseline gap-2.5 group text-xs"
                          >
                            <span className="font-mono text-[11px] text-emerald-500/80 group-hover:text-emerald-400 tabular-nums shrink-0">
                              0{idx + 1}
                            </span>
                            <span className="text-zinc-300 group-hover:text-zinc-100 leading-snug">
                              {choice.text}
                            </span>
                          </button>
                        </Fragment>
                      );
                    })}
                  </div>
                  ) : null}

                  <div className="flex items-center gap-2.5 pt-0.5">
                    <span className="font-mono text-[11px] text-zinc-500 shrink-0">
                      &gt;
                    </span>
                    <input
                      value={customAction}
                      onChange={(event) => setCustomAction(event.target.value)}
                      onKeyUp={(event) => {
                        if (
                          event.key === "Enter" &&
                          !event.nativeEvent.isComposing &&
                          event.keyCode !== 229
                        ) {
                          void submitCustomAction();
                        }
                      }}
                      placeholder="Ketik tindakan atau dialog kustom..."
                      className="flex-1 bg-transparent border-b border-zinc-800/80 py-1 text-xs text-zinc-200 placeholder:text-zinc-600 focus:outline-none focus:border-emerald-500 transition-colors"
                    />
                    <button
                      onClick={() => void submitCustomAction()}
                      disabled={!customAction.trim()}
                      aria-label="Kirim Tindakan"
                      className="text-zinc-400 hover:text-emerald-400 disabled:opacity-30 transition-colors py-1 px-2 text-xs font-mono uppercase tracking-wider flex items-center gap-1 shrink-0"
                    >
                      <span>Kirim</span>
                      <Icon
                        className="text-[13px] w-[13px] h-[13px]"
                        name="east"
                      />
                    </button>
                  </div>
                </div>
                </div>
              </div>
            ) : null}
          </>
        )}
      </div>
      ) : null}

      {inspectedName ? (
        <div className="fixed inset-0 z-50" role="dialog" aria-modal="true">
          <button
            type="button"
            aria-label="Tutup panel karakter"
            onClick={() => closeCharacterPanel()}
            className={[
              "absolute inset-0 bg-black/60 transition-opacity duration-200",
              panelEntered ? "opacity-100" : "opacity-0",
            ].join(" ")}
          />
          <aside
            className={[
              "absolute right-0 top-0 h-full w-full max-w-sm bg-zinc-950 border-l border-zinc-800/80 flex flex-col text-zinc-200 font-sans transition-transform duration-200 ease-out",
              panelEntered ? "translate-x-0" : "translate-x-full",
            ].join(" ")}
          >
            <div className="h-10 border-b border-zinc-800/80 px-4 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <Icon
                  className={[
                    "text-[15px] w-[15px] h-[15px] shrink-0",
                    inspectedIsMc ? "text-emerald-400" : "text-amber-400",
                  ].join(" ")}
                  name={inspectedIsMc ? "person" : "groups"}
                />
                <span className="font-mono font-bold uppercase tracking-wider text-[11px] truncate">
                  {inspectedName}
                </span>
                <span className="text-[10px] font-mono uppercase tracking-widest text-zinc-500 shrink-0">
                  {inspectedIsMc ? "Tokoh Utama" : "NPC"}
                </span>
              </div>
              <button
                type="button"
                onClick={() => closeCharacterPanel()}
                aria-label="Tutup"
                className="text-zinc-500 hover:text-zinc-200 transition-colors shrink-0"
              >
                <Icon className="text-[16px] w-[16px] h-[16px]" name="close" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-3 text-xs">
              {inspectedIsMc ? (
                <div className="divide-y divide-zinc-800/60">
                  <PanelRow label="Gelar" value={gameState.mcState.title} />
                  <PanelRow
                    label="Kepribadian"
                    value={gameState.mcState.personality}
                  />
                  <PanelRow
                    label="Latar Belakang"
                    value={gameState.mcState.background}
                  />
                  <PanelRow label="Tujuan" value={gameState.mcState.goal} />
                  <PanelRow
                    label="Level"
                    value={
                      gameState.mcState.level != null
                        ? `Lv ${gameState.mcState.level} · EXP ${gameState.mcState.exp ?? 0}/${gameState.mcState.maxExp ?? 100}`
                        : undefined
                    }
                  />
                  <PanelRow label="Status" value={gameState.mcState.status} />
                  <PanelRow
                    label="Lokasi"
                    value={
                      gameState.mcState.locationName ||
                      gameState.mcState.location
                    }
                  />
                  <PanelRow
                    label="Senjata"
                    value={gameState.mcState.equipped?.weapon}
                  />
                  <PanelRow
                    label="Pelindung"
                    value={gameState.mcState.equipped?.armor}
                  />
                  {gameState.mcState.stats &&
                  Object.keys(gameState.mcState.stats).length > 0 ? (
                    <div className="py-2">
                      <div className="text-[10px] font-mono uppercase tracking-widest text-zinc-500 mb-1">
                        Statistik
                      </div>
                      <div className="flex flex-wrap gap-x-3 gap-y-1 font-mono text-[11px] text-zinc-300 tabular-nums">
                        {Object.entries(gameState.mcState.stats).map(
                          ([key, val]) => (
                            <span key={key}>
                              <span className="text-zinc-500">{key}</span>{" "}
                              {String(val)}
                            </span>
                          ),
                        )}
                      </div>
                    </div>
                  ) : null}
                  {gameState.mcState.inventory &&
                  gameState.mcState.inventory.length > 0 ? (
                    <div className="py-2">
                      <div className="text-[10px] font-mono uppercase tracking-widest text-zinc-500 mb-1">
                        Inventaris ({gameState.mcState.inventory.length})
                      </div>
                      <div className="text-zinc-300 leading-relaxed">
                        {gameState.mcState.inventory.join(" · ")}
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : inspectedNpc ? (
                <div className="divide-y divide-zinc-800/60">
                  <PanelRow
                    label="Peran"
                    value={inspectedNpc.npc.peran || inspectedNpc.npc.role}
                  />
                  <PanelRow
                    label="Faksi"
                    value={inspectedNpc.npc.faksi || inspectedNpc.npc.faction}
                  />
                  <PanelRow
                    label="Lokasi"
                    value={inspectedNpc.npc.lokasi || inspectedNpc.npc.location}
                  />
                  <PanelRow
                    label="Aktivitas"
                    value={
                      inspectedNpc.npc.aktivitas || inspectedNpc.npc.activity
                    }
                  />
                  <PanelRow
                    label="Mood"
                    value={inspectedNpc.npc.mood || inspectedNpc.npc.status}
                  />
                  <PanelRow
                    label="Kepercayaan"
                    value={`${gameState.getNpcTrust(inspectedNpc.npc.nama || inspectedName)}/100`}
                  />
                  <PanelRow
                    label="Kepribadian"
                    value={
                      inspectedNpc.npc.kepribadian ||
                      inspectedNpc.npc.personality
                    }
                  />
                  <PanelRow
                    label="Fisik"
                    value={inspectedNpc.npc.deskripsiFisik}
                  />
                  <PanelRow
                    label="Tujuan"
                    value={inspectedNpc.npc.tujuan || inspectedNpc.npc.goal}
                  />
                  <PanelRow
                    label="Gaya Bicara"
                    value={
                      inspectedNpc.npc.gaya_bicara ||
                      inspectedNpc.npc.voiceStyle
                    }
                  />
                </div>
              ) : (
                <div className="py-8 text-center text-zinc-500 text-xs space-y-1.5">
                  <Icon
                    className="text-[22px] w-[22px] h-[22px] text-zinc-600"
                    name="person_search"
                  />
                  <p>
                    Data rinci untuk "{inspectedName}" belum tercatat di
                    direktori dunia.
                  </p>
                </div>
              )}
            </div>
          </aside>
        </div>
      ) : null}
    </div>
  );
}

function PanelRow({
  label,
  value,
}: {
  label: string;
  value?: string | number | undefined;
}) {
  if (value === undefined || value === null || value === "") return null;
  return (
    <div className="py-2">
      <div className="text-[10px] font-mono uppercase tracking-widest text-zinc-500 mb-0.5">
        {label}
      </div>
      <div className="text-zinc-200 leading-relaxed">{String(value)}</div>
    </div>
  );
}
