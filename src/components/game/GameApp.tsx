import { useState } from "react";
import { useGameState } from "@/game/react";
import { Icon } from "./Icon";
import { Story } from "./Story";
import { Character } from "./Character";
import { NpcMap } from "./NpcMap";
import { EngineLog } from "./EngineLog";
import { RagDiagnostics, type RagSubTab } from "./RagDiagnostics";
import { StoryManager } from "./StoryManager";
import { SystemModal, type ActiveModalType } from "./SystemModal";
import { getWeekdayName } from "@/game/game-state/temporal-speech-guard";
import { cn } from "@/lib/utils";

const TABS = [
  { id: "story", icon: "menu_book", label: "Chronicle" },
  { id: "character", icon: "person", label: "Karakter" },
  { id: "map", icon: "explore", label: "Dunia & NPC" },
  { id: "log", icon: "terminal", label: "Log" },
  { id: "diagnostics", icon: "memory", label: "RAG" },
] as const;

export default function GameApp() {
  const gs = useGameState();
  gs.stateVersion();
  const [activeModal, setActiveModal] = useState<ActiveModalType>("none");
  const [ragSubTab, setRagSubTab] = useState<RagSubTab>("orchestrator");
  const activeTab = gs.activeTab();
  const setTab = (t: string) => gs.activeTab.set(t);
  const mc = gs.mcState;

  return (
    <div className="flex h-[100dvh] w-full max-w-[100vw] bg-zinc-950 text-zinc-100 font-sans overflow-hidden relative flex-col">
      <header style={{ paddingTop: "env(safe-area-inset-top)" }} className="min-h-10 border-b border-zinc-800/80 flex items-center justify-between px-3 sm:px-5 bg-zinc-950 shrink-0 z-20 gap-4">
        <div className="flex items-center gap-3 min-w-0 shrink">
          <button
            id="btn-open-story-manager"
            onClick={() => gs.showStoryManagerModal.set(true)}
            title="Pilih atau Buat Cerita Baru"
            className="group flex items-center gap-2 text-left py-1.5 text-zinc-100 hover:text-emerald-400 transition-colors min-w-0"
          >
            <Icon name="auto_stories" className="text-[16px] w-[16px] h-[16px] text-emerald-400 shrink-0" />
            <span className="font-semibold text-xs truncate max-w-[160px] sm:max-w-[260px]">
              {gs.activeStory()?.title || "Pilih Cerita"}
            </span>
            <Icon
              name="expand_more"
              className="text-[15px] w-[15px] h-[15px] text-zinc-500 group-hover:text-emerald-400 transition-colors shrink-0"
            />
          </button>
          <span className="text-zinc-800 hidden md:inline select-none" aria-hidden="true">|</span>
          <div className="hidden md:flex items-center gap-2 text-[11px] text-zinc-400 font-mono tabular-nums truncate">
            <span className="text-zinc-200 font-sans font-medium truncate max-w-[150px]">{mc.name}</span>
            <span className="text-zinc-700" aria-hidden="true">·</span>
            <span>Hari {mc.day || 1} ({getWeekdayName(mc.day)})</span>
            <span className="text-zinc-700" aria-hidden="true">·</span>
            <span className="text-emerald-400/90">{mc.time || "08:00"}</span>
            <span className="text-zinc-700" aria-hidden="true">·</span>
            <span
              className="text-zinc-300 font-sans truncate max-w-[240px]"
              title={mc.locationName || mc.location}
            >
              {mc.locationName || mc.location || "Titik Awal"}
            </span>
            {gs.activeTimelineId() !== "trunk" && (
              <>
                <span className="text-zinc-700" aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => {
                    setRagSubTab("timeline");
                    setTab("diagnostics");
                  }}
                  title="Sedang berada di cabang garis waktu paralel"
                  className="text-purple-400 hover:text-purple-300 flex items-center gap-1 font-sans font-medium cursor-pointer"
                >
                  <Icon name="call_split" className="!w-3 !h-3 !text-[12px]" />
                  <span>Cabang Paralel</span>
                </button>
              </>
            )}
          </div>
        </div>

        <div className="sm:hidden flex-1 min-w-0 flex items-center justify-end pr-2">
          <span
            className="text-[11px] font-mono text-zinc-300 truncate text-right"
            title={mc.locationName || mc.location}
          >
            {mc.locationName || mc.location || "Titik Awal"}
          </span>
        </div>

        <nav className="hidden sm:flex items-center h-full gap-1 lg:gap-2 overflow-x-auto no-scrollbar shrink-0" aria-label="Navigasi Utama">
          {TABS.map((t) => (
            <button
              key={t.id}
              id={`tab-${t.id}`}
              onClick={() => setTab(t.id)}
              className={cn(
                "h-full px-2.5 border-b-2 text-xs font-medium transition-colors flex items-center gap-1.5 hover:text-zinc-200 whitespace-nowrap shrink-0",
                activeTab === t.id ? "border-emerald-500 text-zinc-100" : "border-transparent text-zinc-500",
              )}
            >
              <Icon name={t.icon} className="text-[15px] w-[15px] h-[15px]" />
              <span>{t.label}</span>
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <button
            id="btn-open-system-modal"
            onClick={() => setActiveModal("settings")}
            aria-label="Buka Pengaturan Sistem"
            className="text-zinc-400 hover:text-zinc-100 text-xs font-medium py-1.5 px-2.5 border-l border-zinc-800/80 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Icon name="tune" className="text-[15px] w-[15px] h-[15px]" />
            <span className="hidden lg:inline">Sistem</span>
          </button>
        </div>
      </header>

      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        <div className="flex-1 flex flex-col h-full overflow-hidden">
          <div className={cn("flex-1 h-full overflow-hidden", activeTab !== "story" && "hidden")}>
            <Story />
          </div>
          {activeTab === "character" && (
            <div className="flex-1 h-full overflow-hidden">
              <Character />
            </div>
          )}
          {activeTab === "map" && (
            <div className="flex-1 h-full overflow-hidden">
              <NpcMap />
            </div>
          )}
          {activeTab === "log" && (
            <div className="flex-1 h-full overflow-hidden">
              <EngineLog />
            </div>
          )}
          {activeTab === "diagnostics" && (
            <div className="flex-1 h-full overflow-hidden">
              <RagDiagnostics subTab={ragSubTab} onSubTabChange={setRagSubTab} />
            </div>
          )}
        </div>
      </div>

      <nav
        aria-label="Navigasi Bawah"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
        className="sm:hidden shrink-0 border-t border-zinc-800/80 bg-zinc-950 grid grid-cols-5 z-20"
      >
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={cn(
              "flex flex-col items-center justify-center gap-0.5 py-1.5 min-w-0 border-t-2 -mt-px transition-colors",
              activeTab === t.id ? "border-emerald-500 text-emerald-400" : "border-transparent text-zinc-500",
            )}
          >
            <Icon name={t.icon} className="text-[18px] w-[18px] h-[18px]" />
            <span className="text-[10px] font-medium truncate max-w-full px-1">{t.label}</span>
          </button>
        ))}
      </nav>

      {gs.showStoryManagerModal() && <StoryManager onClose={() => gs.showStoryManagerModal.set(false)} />}
      <SystemModal
        activeModal={activeModal}
        onClose={() => setActiveModal("none")}
      />
    </div>
  );
}
