import { Fragment, useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";

import { useGameState } from "@/game/react";
export function EngineLog() {
  const gameState = useGameState();
  const scrollContainer = useRef<HTMLDivElement>(null);
  const prevLogCount = useRef(0);
  useEffect(() => {
    const node = scrollContainer.current;
    if (node && gameState.logs.length !== prevLogCount.current) {
      node.scrollTop = node.scrollHeight;
      prevLogCount.current = gameState.logs.length;
    }
  });
  function formatLog(log: string) {
    const escaped = log
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
    return escaped
      .replaceAll(
        /(\[(?:Decisions Guard|Scene Sync|Isolasi Epistemik|Temporal Guard)\])/g,
        '<span class="text-sky-400 font-semibold">$1</span>',
      )
      .replaceAll(
        /(\[(?!(?:Decisions Guard|Scene Sync|Isolasi Epistemik|Temporal Guard)\]).*?\])/g,
        '<span class="text-emerald-400 font-semibold">$1</span>',
      )
      .replaceAll(
        /(Pelanggaran terdeteksi|beralih ke guard deterministik|regenerasi giliran 1x)/gi,
        '<span class="text-amber-400 font-semibold">$1</span>',
      )
      .replaceAll(
        /(Error|Memori Ditolak|Gagal)/gi,
        '<span class="text-red-400 font-semibold">$1</span>',
      );
  }

  return (
    <div className="h-full bg-zinc-950 text-zinc-300 font-mono flex flex-col overflow-hidden">
      <div className="h-9 px-4 sm:px-6 border-b border-zinc-800/80 bg-zinc-950 shrink-0 text-xs">
        <div className="max-w-5xl w-full mx-auto h-full flex items-center justify-between">
          <div className="flex items-center gap-2 font-sans">
            <Icon
              className="text-[14px] w-[14px] h-[14px] text-emerald-400"
              name="terminal"
            />
            <span className="font-semibold text-zinc-200">
              Riwayat Eksekusi Sistem
            </span>
          </div>
          <span className="text-[11px] text-zinc-500 tabular-nums">
            {gameState.logs.length} Baris
          </span>
        </div>
      </div>

      <div
        ref={scrollContainer}
        className="flex-1 overflow-y-auto px-4 sm:px-6 py-3 divide-y divide-zinc-900/80 tabular-nums"
      >
        <div className="max-w-5xl w-full mx-auto divide-y divide-zinc-900/80">
          {gameState.logs.map((log, index) => {
            return (
              <Fragment key={index}>
                <div className="py-1.5 flex items-baseline gap-3 text-[11px] leading-relaxed hover:bg-zinc-900/30 px-1 transition-colors">
                  <span className="text-zinc-600 shrink-0 select-none">
                    {(index + 1).toString().padStart(4, "0")}
                  </span>
                  <span
                    className="whitespace-pre-wrap text-zinc-300"
                    dangerouslySetInnerHTML={{ __html: formatLog(log) }}
                  ></span>
                </div>
              </Fragment>
            );
          })}
          {gameState.logs.length === 0 ? (
            <>
              <div className="py-8 text-zinc-500 text-xs font-sans">
                Belum ada catatan eksekusi pada sesi ini.
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
