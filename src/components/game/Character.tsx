import { Fragment, useState, useRef, useEffect } from "react";
import { useGameState } from "@/game/react";
import { Icon } from "./Icon";
import { CharacterProfile } from "./CharacterProfile";
import { CharacterStats } from "./CharacterStats";
import { CharacterInventory } from "./CharacterInventory";

export function Character() {
  const gameState = useGameState();
  gameState.stateVersion();
  const [mobileTab, setMobileTab] = useState<"profile" | "inventory" | "stats">(
    "profile",
  );
  const [desktopRightTab, setDesktopRightTab] = useState<"inventory" | "stats">(
    "inventory",
  );
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isMobile, setIsMobile] = useState(false);
  useEffect(() => {
    const update = () => setIsMobile(window.innerWidth < 1024);
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  useEffect(
    () => () => {
      if (toastTimeout.current) clearTimeout(toastTimeout.current);
    },
    [],
  );
  function isInventoryVisible() {
    return isMobile
      ? mobileTab === "inventory"
      : desktopRightTab === "inventory";
  }
  function isStatsVisible() {
    return isMobile ? mobileTab === "stats" : desktopRightTab === "stats";
  }
  function showToast(message: string) {
    setToastMessage(message);
    if (toastTimeout.current) clearTimeout(toastTimeout.current);
    toastTimeout.current = setTimeout(() => setToastMessage(null), 3000);
  }
  return (
    <>
      <div
        className={[
          "h-full overflow-y-auto bg-zinc-950 text-zinc-200 font-sans relative",
        ]
          .filter(Boolean)
          .join(" ")}
      >
        {toastMessage ? (
          <>
            <div
              className={[
                "fixed bottom-16 lg:bottom-5 right-4 lg:right-5 z-50 bg-zinc-950 border border-emerald-500/60 text-emerald-300 px-3.5 py-2 flex items-center gap-2 text-xs font-mono shadow-lg",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              <Icon
                className={["text-[15px] w-[15px] h-[15px] text-emerald-400"]
                  .filter(Boolean)
                  .join(" ")}
                name="check"
              />
              <span>{toastMessage}</span>
            </div>
          </>
        ) : (
          <></>
        )}

        <div
          className={[
            "flex lg:hidden border-b border-zinc-800/80 px-4 bg-zinc-950 sticky top-0 z-10",
          ]
            .filter(Boolean)
            .join(" ")}
        >
          <button
            type="button"
            onClick={() => {
              setMobileTab("profile");
            }}
            className={[
              "py-2.5 px-3 border-b-2 text-xs font-medium transition-colors whitespace-nowrap",
              mobileTab === "profile" ? "border-emerald-500" : "",
              mobileTab === "profile" ? "text-zinc-100" : "",
              mobileTab !== "profile" ? "border-transparent" : "",
              mobileTab !== "profile" ? "text-zinc-500" : "",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            Profil & Relasi
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileTab("inventory");
            }}
            className={[
              "py-2.5 px-3 border-b-2 text-xs font-medium transition-colors whitespace-nowrap",
              mobileTab === "inventory" ? "border-emerald-500" : "",
              mobileTab === "inventory" ? "text-zinc-100" : "",
              mobileTab !== "inventory" ? "border-transparent" : "",
              mobileTab !== "inventory" ? "text-zinc-500" : "",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            Tas ({(gameState.mcState.inventory || []).length})
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileTab("stats");
            }}
            className={[
              "py-2.5 px-3 border-b-2 text-xs font-medium transition-colors whitespace-nowrap",
              mobileTab === "stats" ? "border-emerald-500" : "",
              mobileTab === "stats" ? "text-zinc-100" : "",
              mobileTab !== "stats" ? "border-transparent" : "",
              mobileTab !== "stats" ? "text-zinc-500" : "",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            Atribut & Radar
          </button>
        </div>

        <div
          className={[
            "max-w-[1440px] w-full mx-auto lg:grid lg:grid-cols-12 lg:divide-x lg:divide-zinc-800/80 min-h-full",
          ]
            .filter(Boolean)
            .join(" ")}
        >
          <div
            className={[
              "lg:col-span-5 p-4 sm:p-5",
              mobileTab !== "profile" ? "hidden" : "",
              "lg:block",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            <CharacterProfile onToast={showToast}></CharacterProfile>
          </div>

          <div
            className={[
              "lg:col-span-7 flex flex-col",
              mobileTab === "profile" ? "hidden" : "",
              "lg:flex",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            <div
              className={[
                "hidden lg:flex items-center justify-between border-b border-zinc-800/80 px-5 h-9 shrink-0",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              <div
                className={["flex items-center h-full gap-6"]
                  .filter(Boolean)
                  .join(" ")}
              >
                <button
                  type="button"
                  onClick={() => {
                    setDesktopRightTab("inventory");
                  }}
                  className={[
                    "h-full border-b-2 text-xs font-medium transition-colors flex items-center gap-2 hover:text-zinc-200 whitespace-nowrap",
                    desktopRightTab === "inventory" ? "border-emerald-500" : "",
                    desktopRightTab === "inventory" ? "text-zinc-100" : "",
                    desktopRightTab !== "inventory" ? "border-transparent" : "",
                    desktopRightTab !== "inventory" ? "text-zinc-500" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  <Icon
                    className={["text-[14px] w-[14px] h-[14px]"]
                      .filter(Boolean)
                      .join(" ")}
                    name="inventory_2"
                  />
                  <span>
                    Perlengkapan & Tas (
                    {(gameState.mcState.inventory || []).length})
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDesktopRightTab("stats");
                  }}
                  className={[
                    "h-full border-b-2 text-xs font-medium transition-colors flex items-center gap-2 hover:text-zinc-200 whitespace-nowrap",
                    desktopRightTab === "stats" ? "border-emerald-500" : "",
                    desktopRightTab === "stats" ? "text-zinc-100" : "",
                    desktopRightTab !== "stats" ? "border-transparent" : "",
                    desktopRightTab !== "stats" ? "text-zinc-500" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  <Icon
                    className={["text-[14px] w-[14px] h-[14px]"]
                      .filter(Boolean)
                      .join(" ")}
                    name="insights"
                  />
                  <span>Atribut & Analisis Radar</span>
                </button>
              </div>

              <span
                className={["text-[11px] font-mono text-zinc-500 tabular-nums"]
                  .filter(Boolean)
                  .join(" ")}
              >
                Lv. {gameState.mcState.level || 1} ·{" "}
                {gameState.mcState.status || "Healthy"}
              </span>
            </div>

            <div className={["p-4 sm:p-5 flex-1"].filter(Boolean).join(" ")}>
              <div
                className={["block", !isInventoryVisible() ? "hidden" : ""]
                  .filter(Boolean)
                  .join(" ")}
              >
                <CharacterInventory onToast={showToast}></CharacterInventory>
              </div>

              <div
                className={["block", !isStatsVisible() ? "hidden" : ""]
                  .filter(Boolean)
                  .join(" ")}
              >
                <CharacterStats onToast={showToast}></CharacterStats>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
