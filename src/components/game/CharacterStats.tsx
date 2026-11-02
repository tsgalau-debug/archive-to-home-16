import { Fragment, useState, useRef, useEffect } from "react";
import { useGameState } from "@/game/react";
import { Icon } from "./Icon";
import { getEffectiveGearBonuses } from "@/game/character/character.types";

export function CharacterStats({
  onToast,
}: {
  onToast?: (message: string) => void;
}) {
  const gameState = useGameState();

  const gearBonuses = (() => {
    gameState.stateVersion();
    return getEffectiveGearBonuses(
      gameState.mcState.equipped,
      gameState.mcState.inventory,
    );
  })();

  function getArchetypeLabel(): string {
    const arch = gameState.activeStory()?.characterArchetype || "balanced";
    const labels: Record<string, string> = {
      balanced: "Seimbang",
      warrior: "Petarung / Pendekar",
      diplomat: "Diplomat / Bangsawan",
      scout: "Pengintai / Agen",
      scholar: "Cendekiawan / Teknisi",
    };
    return labels[arch] || "Seimbang";
  }

  function getEffectiveStatNumber(statKey: string): number {
    gameState.stateVersion();
    const raw = gameState.mcState.stats?.[statKey];
    let base = 70;
    if (typeof raw === "string" && raw.toLowerCase() === "max") {
      base = 99;
    } else if (raw !== undefined) {
      const parsed = Number(raw);
      base = Number.isNaN(parsed) ? 70 : parsed;
    }
    const bonus =
      (gearBonuses as Record<string, number | undefined>)[statKey] ?? 0;
    return base + bonus;
  }

  function getEffectiveStat(statKey: string): string {
    return getEffectiveStatNumber(statKey).toString();
  }

  function getStatWidth(val: number | string | undefined): string {
    if (val === undefined || val === "") return "0%";
    if (typeof val === "string" && val.toLowerCase() === "max") return "100%";
    const num = Number(val);
    if (Number.isNaN(num)) return "0%";
    return `${Math.min(100, Math.max(0, num)).toString()}%`;
  }

  function getRadarPolygonPoints(): string {
    const radius = 80;
    const center = 100;
    const clamp = (v: number) => Math.min(100, Math.max(10, v)) / 100;

    const str = clamp(getEffectiveStatNumber("strength"));
    const cha = clamp(getEffectiveStatNumber("charisma"));
    const sta = clamp(getEffectiveStatNumber("stamina"));
    const agi = clamp(getEffectiveStatNumber("agility"));

    const top = `${center},${Math.round(center - radius * str)}`;
    const right = `${Math.round(center + radius * cha)},${center}`;
    const bottom = `${center},${Math.round(center + radius * sta)}`;
    const left = `${Math.round(center - radius * agi)},${center}`;

    return `${top} ${right} ${bottom} ${left}`;
  }
  return (
    <>
      <div
        className={["divide-y divide-zinc-800/80 text-zinc-200"]
          .filter(Boolean)
          .join(" ")}
      >
        <section
          className={[
            "pb-6 grid grid-cols-1 md:grid-cols-12 gap-6 items-center",
          ]
            .filter(Boolean)
            .join(" ")}
        >
          <div
            className={[
              "md:col-span-5 flex flex-col items-center justify-center py-2",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            <svg
              viewBox="0 0 200 200"
              aria-label="Grafik Radar Atribut Karakter"
              className={["w-44 h-44 overflow-visible select-none"]
                .filter(Boolean)
                .join(" ")}
            >
              <polygon
                points="100,20 180,100 100,180 20,100"
                fill="none"
                stroke="#353a47"
                strokeWidth="1"
              />
              <polygon
                points="100,46 154,100 100,154 46,100"
                fill="none"
                stroke="#353a47"
                strokeWidth="1"
                strokeDasharray="2 2"
              />
              <polygon
                points="100,73 127,100 100,127 73,100"
                fill="none"
                stroke="#353a47"
                strokeWidth="1"
              />

              <line
                x1="100"
                y1="20"
                x2="100"
                y2="180"
                stroke="#353a47"
                strokeWidth="1"
              />
              <line
                x1="20"
                y1="100"
                x2="180"
                y2="100"
                stroke="#353a47"
                strokeWidth="1"
              />

              <polygon
                points={getRadarPolygonPoints()}
                fill="rgba(16, 185, 129, 0.14)"
                stroke="#10b981"
                strokeWidth="1.5"
              />

              <text
                x="100"
                y="11"
                textAnchor="middle"
                className={["fill-zinc-400 text-[9px] font-mono"]
                  .filter(Boolean)
                  .join(" ")}
              >
                STR {getEffectiveStatNumber("strength")}
              </text>
              <text
                x="188"
                y="103"
                textAnchor="start"
                className={["fill-zinc-400 text-[9px] font-mono"]
                  .filter(Boolean)
                  .join(" ")}
              >
                CHA {getEffectiveStatNumber("charisma")}
              </text>
              <text
                x="100"
                y="195"
                textAnchor="middle"
                className={["fill-zinc-400 text-[9px] font-mono"]
                  .filter(Boolean)
                  .join(" ")}
              >
                STA {getEffectiveStatNumber("stamina")}
              </text>
              <text
                x="12"
                y="103"
                textAnchor="end"
                className={["fill-zinc-400 text-[9px] font-mono"]
                  .filter(Boolean)
                  .join(" ")}
              >
                AGI {getEffectiveStatNumber("agility")}
              </text>
            </svg>
          </div>

          <div
            className={[
              "md:col-span-7 divide-y divide-zinc-800/60 border-t md:border-t-0 border-zinc-800/60 pt-4 md:pt-0",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            <div
              className={["pb-2 flex items-baseline justify-between"]
                .filter(Boolean)
                .join(" ")}
            >
              <span
                className={["text-xs font-semibold text-zinc-300"]
                  .filter(Boolean)
                  .join(" ")}
              >
                Ringkasan Kapabilitas Taktis
              </span>
              <span
                className={["text-[11px] font-mono text-zinc-500"]
                  .filter(Boolean)
                  .join(" ")}
              >
                Basis + Perlengkapan
              </span>
            </div>

            <div
              className={[
                "py-2 flex items-center justify-between text-xs font-mono tabular-nums",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              <span
                className={["text-zinc-400 font-sans"]
                  .filter(Boolean)
                  .join(" ")}
              >
                Arketipe Dasar
              </span>
              <span
                className={["text-emerald-400 uppercase"]
                  .filter(Boolean)
                  .join(" ")}
              >
                {getArchetypeLabel()}
              </span>
            </div>

            <div
              className={[
                "py-2 flex items-center justify-between text-xs font-mono tabular-nums",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              <span
                className={["text-zinc-400 font-sans"]
                  .filter(Boolean)
                  .join(" ")}
              >
                Pertahanan Fisik (DEF)
              </span>
              <span className={["text-zinc-200"].filter(Boolean).join(" ")}>
                +{gearBonuses.defense || 0}
              </span>
            </div>

            <div
              className={[
                "py-2 flex items-center justify-between text-xs font-mono tabular-nums",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              <span
                className={["text-zinc-400 font-sans"]
                  .filter(Boolean)
                  .join(" ")}
              >
                Bonus Serangan Senjata (ATK)
              </span>
              <span className={["text-zinc-200"].filter(Boolean).join(" ")}>
                +{gearBonuses.strength || 0}
              </span>
            </div>

            <div
              className={[
                "py-2 flex items-center justify-between text-xs font-mono tabular-nums",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              <span
                className={["text-zinc-400 font-sans"]
                  .filter(Boolean)
                  .join(" ")}
              >
                Kapasitas Inventaris Maksimal
              </span>
              <span className={["text-zinc-200"].filter(Boolean).join(" ")}>
                {20 + (gearBonuses.capacity || 0)} Slot
              </span>
            </div>
          </div>
        </section>

        <section className={["pt-6 space-y-4"].filter(Boolean).join(" ")}>
          <div
            className={["flex items-center justify-between"]
              .filter(Boolean)
              .join(" ")}
          >
            <h3
              className={["text-xs font-semibold text-zinc-300 tracking-tight"]
                .filter(Boolean)
                .join(" ")}
            >
              Rincian Atribut Utama
            </h3>
            <span
              className={["text-[11px] font-mono text-zinc-500 tabular-nums"]
                .filter(Boolean)
                .join(" ")}
            >
              Skala 0 – 100
            </span>
          </div>

          <div
            className={["divide-y divide-zinc-800/60"]
              .filter(Boolean)
              .join(" ")}
          >
            <div
              className={["py-3.5 first:pt-1 space-y-1.5"]
                .filter(Boolean)
                .join(" ")}
            >
              <div
                className={["flex justify-between items-baseline text-xs"]
                  .filter(Boolean)
                  .join(" ")}
              >
                <div>
                  <span
                    className={["font-semibold text-zinc-100"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    Strength
                  </span>
                  <span
                    aria-hidden="true"
                    className={["text-zinc-600 mx-1.5"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    ·
                  </span>
                  <span className={["text-zinc-400"].filter(Boolean).join(" ")}>
                    Kekuatan Fisik & Daya Hantam
                  </span>
                </div>
                <div
                  className={[
                    "font-mono tabular-nums flex items-baseline gap-2",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {gearBonuses.strength ? (
                    <>
                      <span
                        className={["text-[11px] text-emerald-400"]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        (+{gearBonuses.strength} gear)
                      </span>
                    </>
                  ) : (
                    <></>
                  )}
                  <span
                    className={["text-sm font-bold text-emerald-400"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {getEffectiveStat("strength")}
                  </span>
                </div>
              </div>
              <div
                className={["w-full bg-zinc-900 h-1 overflow-hidden"]
                  .filter(Boolean)
                  .join(" ")}
              >
                <div
                  className={[
                    "bg-emerald-500 h-full transition-all duration-200",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  style={{ width: getStatWidth(getEffectiveStat("strength")) }}
                ></div>
              </div>
              <p
                className={["text-[11px] text-zinc-500"]
                  .filter(Boolean)
                  .join(" ")}
              >
                Mempengaruhi besaran tebasan senjata berat, beban maksimal, dan
                intimidasi fisik.
              </p>
            </div>

            <div className={["py-3.5 space-y-1.5"].filter(Boolean).join(" ")}>
              <div
                className={["flex justify-between items-baseline text-xs"]
                  .filter(Boolean)
                  .join(" ")}
              >
                <div>
                  <span
                    className={["font-semibold text-zinc-100"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    Charisma
                  </span>
                  <span
                    aria-hidden="true"
                    className={["text-zinc-600 mx-1.5"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    ·
                  </span>
                  <span className={["text-zinc-400"].filter(Boolean).join(" ")}>
                    Pesona, Diplomasi & Wibawa
                  </span>
                </div>
                <div
                  className={[
                    "font-mono tabular-nums flex items-baseline gap-2",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {gearBonuses.charisma ? (
                    <>
                      <span
                        className={["text-[11px] text-cyan-400"]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        (+{gearBonuses.charisma} gear)
                      </span>
                    </>
                  ) : (
                    <></>
                  )}
                  <span
                    className={["text-sm font-bold text-cyan-400"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {getEffectiveStat("charisma")}
                  </span>
                </div>
              </div>
              <div
                className={["w-full bg-zinc-900 h-1 overflow-hidden"]
                  .filter(Boolean)
                  .join(" ")}
              >
                <div
                  className={["bg-cyan-400 h-full transition-all duration-200"]
                    .filter(Boolean)
                    .join(" ")}
                  style={{ width: getStatWidth(getEffectiveStat("charisma")) }}
                ></div>
              </div>
              <p
                className={["text-[11px] text-zinc-500"]
                  .filter(Boolean)
                  .join(" ")}
              >
                Mempermudah persuasi, mempercepat peningkatan kepercayaan NPC,
                dan negosiasi harga.
              </p>
            </div>

            <div className={["py-3.5 space-y-1.5"].filter(Boolean).join(" ")}>
              <div
                className={["flex justify-between items-baseline text-xs"]
                  .filter(Boolean)
                  .join(" ")}
              >
                <div>
                  <span
                    className={["font-semibold text-zinc-100"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    Stamina
                  </span>
                  <span
                    aria-hidden="true"
                    className={["text-zinc-600 mx-1.5"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    ·
                  </span>
                  <span className={["text-zinc-400"].filter(Boolean).join(" ")}>
                    Daya Tahan & Ketahanan Fisik
                  </span>
                </div>
                <div
                  className={[
                    "font-mono tabular-nums flex items-baseline gap-2",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {gearBonuses.stamina ? (
                    <>
                      <span
                        className={["text-[11px] text-amber-400"]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        (+{gearBonuses.stamina} gear)
                      </span>
                    </>
                  ) : (
                    <></>
                  )}
                  <span
                    className={["text-sm font-bold text-amber-400"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {getEffectiveStat("stamina")}
                  </span>
                </div>
              </div>
              <div
                className={["w-full bg-zinc-900 h-1 overflow-hidden"]
                  .filter(Boolean)
                  .join(" ")}
              >
                <div
                  className={["bg-amber-400 h-full transition-all duration-200"]
                    .filter(Boolean)
                    .join(" ")}
                  style={{ width: getStatWidth(getEffectiveStat("stamina")) }}
                ></div>
              </div>
              <p
                className={["text-[11px] text-zinc-500"]
                  .filter(Boolean)
                  .join(" ")}
              >
                Memperpanjang kapasitas tenaga tempur, ketahanan racun/cuaca
                ekstrem, dan pemulihan SP.
              </p>
            </div>

            <div
              className={["py-3.5 last:pb-0 space-y-1.5"]
                .filter(Boolean)
                .join(" ")}
            >
              <div
                className={["flex justify-between items-baseline text-xs"]
                  .filter(Boolean)
                  .join(" ")}
              >
                <div>
                  <span
                    className={["font-semibold text-zinc-100"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    Agility
                  </span>
                  <span
                    aria-hidden="true"
                    className={["text-zinc-600 mx-1.5"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    ·
                  </span>
                  <span className={["text-zinc-400"].filter(Boolean).join(" ")}>
                    Kelincahan, Refleks & Inisiatif
                  </span>
                </div>
                <div
                  className={[
                    "font-mono tabular-nums flex items-baseline gap-2",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {gearBonuses.agility ? (
                    <>
                      <span
                        className={["text-[11px] text-purple-400"]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        (+{gearBonuses.agility} gear)
                      </span>
                    </>
                  ) : (
                    <></>
                  )}
                  <span
                    className={["text-sm font-bold text-purple-400"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {getEffectiveStat("agility")}
                  </span>
                </div>
              </div>
              <div
                className={["w-full bg-zinc-900 h-1 overflow-hidden"]
                  .filter(Boolean)
                  .join(" ")}
              >
                <div
                  className={[
                    "bg-purple-400 h-full transition-all duration-200",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  style={{ width: getStatWidth(getEffectiveStat("agility")) }}
                ></div>
              </div>
              <p
                className={["text-[11px] text-zinc-500"]
                  .filter(Boolean)
                  .join(" ")}
              >
                Meningkatkan peluang menghindar serangan, kecepatan penyergapan,
                dan ketepatan gerak.
              </p>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
