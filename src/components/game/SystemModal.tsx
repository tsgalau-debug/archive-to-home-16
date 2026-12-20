import { useEffect } from "react";
import {
  getSupportedThinkingLevelsForModel,
  resolveThinkingLevelForModel,
  type AiThinkingLevel,
} from "@/game/game-state/ai-thinking-config";
import { useGameState } from "@/game/react";
import { Icon } from "./Icon";

export type ActiveModalType = "none" | "settings";

const THINKING_LEVEL_LABELS: Record<AiThinkingLevel, string> = {
  minimal: "Minimal (Tanpa Berpikir — Tercepat)",
  low: "Low (Cepat — Latensi Rendah)",
  medium: "Medium (Seimbang — Efisien)",
  high: "High (Mendalam — Rekomendasi)",
  xhigh: "XHigh (Penalaran Ekstrem — Khusus Gemini 4)",
};

export function SystemModal({
  activeModal,
  onClose,
}: {
  activeModal: ActiveModalType;
  onClose: () => void;
}) {
  const gameState = useGameState();
  gameState.stateVersion();

  const supportedThinkingLevels = getSupportedThinkingLevelsForModel(
    gameState.aiModel,
  );
  const currentThinkingLevel = resolveThinkingLevelForModel(
    gameState.aiModel,
    gameState.aiThinkingLevel,
  );
  const supportsXhigh = supportedThinkingLevels.includes("xhigh");

  useEffect(() => {
    if (activeModal === "none") return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeModal, onClose]);

  if (activeModal === "none") {
    return null;
  }

  return (
    <div
      onClick={() => onClose()}
      tabIndex={-1}
      className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-4"
    >
      <div
        onClick={(event) => event.stopPropagation()}
        className="bg-zinc-950 border border-zinc-800 rounded-sm shadow-2xl w-full max-w-md flex flex-col overflow-hidden animate-in zoom-in-95 duration-150 transition-all"
      >
        <div className="px-5 py-3.5 border-b border-zinc-800 flex justify-between items-center bg-zinc-900/50">
          <div className="flex items-center gap-2">
            <Icon
              name="tune"
              className="text-[16px] w-[16px] h-[16px] text-emerald-400"
            />
            <h3 className="text-sm font-semibold text-zinc-100">
              Pengaturan Sistem
            </h3>
          </div>
          <button
            type="button"
            onClick={() => onClose()}
            aria-label="Tutup panel"
            className="p-1.5 text-zinc-400 hover:text-white hover:bg-zinc-800 rounded-sm transition-colors"
          >
            <Icon name="close" className="text-[18px] w-[18px] h-[18px]" />
          </button>
        </div>

        <div className="px-5 py-4 flex flex-col gap-4 max-h-[75vh] overflow-y-auto divide-y divide-zinc-800/80">
          <div>
            <label
              htmlFor="ai-model-select"
              className="text-xs font-medium text-zinc-300 mb-2 block"
            >
              Model AI (LLM Engine)
            </label>
            <div className="relative">
              <select
                id="ai-model-select"
                value={gameState.aiModel}
                onChange={(event) => {
                  gameState.setAiModel(event.target.value);
                }}
                className="w-full bg-zinc-900 border border-zinc-800 rounded-sm pl-3 pr-9 py-2 text-zinc-100 text-xs focus:outline-none focus:border-emerald-500 font-mono appearance-none cursor-pointer truncate"
              >
                <option value="gemini-4-hydrogen">
                  Gemini 4 Hydrogen (Seimbang & Cepat — Rekomendasi)
                </option>
                <option value="gemini-3.5-flash-lite">
                  Gemini 3.5 Flash-Lite (15 RPM · 500 RPD — Default Hemat Kuota)
                </option>
                <option value="gemini-3.1-flash-lite">
                  Gemini 3.1 Flash-Lite (15 RPM · 500 RPD — Alternatif Cepat)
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
              <Icon
                name="expand_more"
                className="text-[16px] w-[16px] h-[16px] text-zinc-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2"
              />
            </div>
            <p className="text-[11px] text-zinc-400 mt-2 leading-relaxed">
              Gemini 3.5 Flash-Lite &amp; 3.1 Flash-Lite memiliki kuota harian
              besar (500 RPD / 15 RPM). Gunakan 3.8 Flash (20 RPD) secara bijak
              untuk adegan krusial.
            </p>
          </div>

          <div className="pt-4">
            <label
              htmlFor="ai-thinking-select"
              className="text-xs font-medium text-zinc-300 mb-2 block"
            >
              Kedalaman Penalaran (Thinking)
            </label>
            <div className="relative">
              <select
                id="ai-thinking-select"
                value={currentThinkingLevel}
                onChange={(event) => {
                  gameState.setAiThinkingLevel(event.target.value);
                }}
                className="w-full bg-zinc-900 border border-zinc-800 rounded-sm pl-3 pr-9 py-2 text-zinc-100 text-xs focus:outline-none focus:border-emerald-500 font-mono appearance-none cursor-pointer truncate"
              >
                {supportedThinkingLevels.map((level) => (
                  <option key={level} value={level}>
                    {THINKING_LEVEL_LABELS[level]}
                  </option>
                ))}
              </select>
              <Icon
                name="expand_more"
                className="text-[16px] w-[16px] h-[16px] text-zinc-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2"
              />
            </div>
            <p className="text-[11px] text-zinc-400 mt-2 leading-relaxed">
              {supportsXhigh
                ? "Model ini mendukung Low hingga XHigh. Pilih XHigh untuk alur multi-langkah kompleks, atau Low untuk respons tercepat."
                : "Model ini mendukung hingga High. Level XHigh hanya tersedia saat memilih model berbasis Gemini 4."}
            </p>
          </div>

          <div className="pt-4">
            <label
              htmlFor="narrative-template"
              className="text-xs font-medium text-zinc-300 mb-2 block"
            >
              Template Gaya Narasi
            </label>
            <div className="relative">
              <select
                id="narrative-template"
                value={gameState.narrativeTemplate}
                onChange={(event) => {
                  gameState.setNarrativeTemplate(
                    event.target.value === "novel" ? "novel" : "default",
                  );
                }}
                className="w-full bg-zinc-900 border border-zinc-800 rounded-sm pl-3 pr-9 py-2 text-zinc-100 text-xs focus:outline-none focus:border-emerald-500 font-mono appearance-none cursor-pointer truncate"
              >
                <option value="default">Bawaan (RPG + Pilihan Aksi)</option>
                <option value="novel">
                  Novel Interaktif (Tanpa Pilihan Aksi)
                </option>
              </select>
              <Icon
                name="expand_more"
                className="text-[16px] w-[16px] h-[16px] text-zinc-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2"
              />
            </div>
            <p className="text-[11px] text-zinc-400 mt-2 leading-relaxed">
              Novel Interaktif: prosa orang ketiga ala novel, tanpa tombol
              pilihan aksi — Anda mengetik tindakan sendiri.
            </p>
          </div>

          <div className="pt-4">
            <label
              htmlFor="narrative-style"
              className="text-xs font-medium text-zinc-300 mb-2 block"
            >
              Gaya Narasi Kustom
            </label>
            <textarea
              id="narrative-style"
              rows={5}
              value={gameState.narrativeStyle}
              onChange={(e) => gameState.setNarrativeStyle(e.target.value)}
              placeholder="Deskripsikan nada bahasa, tempo, atau gaya penulisan..."
              className="w-full bg-zinc-900 border border-zinc-800 rounded-sm p-2.5 text-zinc-100 text-xs placeholder:text-zinc-600 focus:outline-none focus:border-emerald-500 resize-y leading-relaxed"
            />
            <p className="text-[11px] text-zinc-400 mt-2 leading-relaxed">
              Tersimpan otomatis dan dipakai AI di setiap giliran. Kosongkan
              untuk gaya bawaan.
            </p>
          </div>
        </div>

        <div className="px-5 py-3 bg-zinc-900/50 border-t border-zinc-800 flex justify-end">
          <button
            type="button"
            onClick={() => onClose()}
            className="px-4 py-1.5 rounded-sm bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-100 text-xs font-medium transition-colors"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}
