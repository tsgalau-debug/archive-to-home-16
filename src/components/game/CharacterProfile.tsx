import { Fragment, useState, useRef, useEffect } from "react";
import { useGameState } from "@/game/react";
import { Icon } from "./Icon";
import { GameStateService } from "@/game/game-state.service";
import { resolveItemInfo } from "@/game/item-system";
import {
  type NpcTrustDisplay,
  getEffectiveGearBonuses,
} from "@/game/character/character.types";

export function CharacterProfile({
  onToast,
}: {
  onToast?: (message: string) => void;
}) {
  const gameState = useGameState();
  const [showProfileModal, setShowProfileModal] = useState<boolean>(false);
  const [nameControl, setNameControl] = useState<string>("");
  const [titleControl, setTitleControl] = useState<string>("");
  const [personalityControl, setPersonalityControl] = useState<string>("");
  const [backgroundControl, setBackgroundControl] = useState<string>("");
  const [goalControl, setGoalControl] = useState<string>("");
  const gearBonuses = (() => {
    gameState.stateVersion();
    return getEffectiveGearBonuses(
      gameState.mcState.equipped,
      gameState.mcState.inventory,
    );
  })();

  function getPlayerName(): string {
    gameState.stateVersion();
    const name = gameState.mcState.name;
    return typeof name === "string" && name.trim().length > 0
      ? name
      : gameState.activeStory()?.mcName || "Protagonis";
  }

  function getPlayerTitle(): string {
    gameState.stateVersion();
    const title = gameState.mcState.title;
    return typeof title === "string" && title.trim().length > 0
      ? title
      : gameState.activeStory()?.mcTitle || "Pengembara";
  }

  function getPlayerPersonality(): string {
    gameState.stateVersion();
    return (
      gameState.mcState.personality ||
      gameState.activeStory()?.mcPersonality ||
      `Tenang, jeli mengamati sekitar, dan bertindak sebagai ${getPlayerTitle()}`
    );
  }

  function getPlayerBackground(): string {
    gameState.stateVersion();
    const loc =
      gameState.mcState.locationName ||
      gameState.activeStory()?.locationName ||
      "Titik Awal";
    const world = gameState.activeStory()?.worldSetting || "Dunia Petualangan";
    return (
      gameState.mcState.background ||
      gameState.activeStory()?.mcBackground ||
      `Seorang ${getPlayerTitle()} yang memulai langkah di ${loc} (${world})`
    );
  }

  function getPlayerGoal(): string {
    gameState.stateVersion();
    const world = gameState.activeStory()?.worldSetting || "Dunia Petualangan";
    return (
      gameState.mcState.goal ||
      gameState.activeStory()?.mcGoal ||
      `Menentukan arah perjalanan dan menyelesaikan tujuan di ${world}`
    );
  }

  function getPlayerLevel(): number {
    gameState.stateVersion();
    return gameState.mcState.level ?? 1;
  }

  function getPlayerExp(): number {
    return gameState.mcState.exp ?? 35;
  }

  function getPlayerMaxExp(): number {
    return gameState.mcState.maxExp ?? 100;
  }

  function getExpPercent(): number {
    const exp = getPlayerExp();
    const max = getPlayerMaxExp();
    if (max <= 0) return 0;
    return Math.min(100, Math.round((exp / max) * 100));
  }

  function getPlayerHp(): number {
    const hp = gameState.mcState.stats?.["hp"];
    if (hp !== undefined) {
      const num = Number(hp);
      return Number.isNaN(num) ? 85 : num;
    }
    return 85;
  }

  function getPlayerMaxHp(): number {
    const maxHp = gameState.mcState.stats?.["maxHp"];
    const bonus = gearBonuses.maxHp ?? 0;
    if (maxHp !== undefined) {
      const num = Number(maxHp);
      return (Number.isNaN(num) ? 100 : num) + bonus;
    }
    return 100 + bonus;
  }

  function getHpPercent(): number {
    const hp = getPlayerHp();
    const max = getPlayerMaxHp();
    if (max <= 0) return 0;
    return Math.min(100, Math.max(0, Math.round((hp / max) * 100)));
  }

  function getPlayerSp(): number {
    const sp = gameState.mcState.stats?.["sp"];
    if (sp !== undefined) {
      const num = Number(sp);
      return Number.isNaN(num) ? 42 : num;
    }
    return 42;
  }

  function getPlayerMaxSp(): number {
    const maxSp = gameState.mcState.stats?.["maxSp"];
    const bonus = gearBonuses.maxSp ?? 0;
    if (maxSp !== undefined) {
      const num = Number(maxSp);
      return (Number.isNaN(num) ? 50 : num) + bonus;
    }
    return 50 + bonus;
  }

  function getSpPercent(): number {
    const sp = getPlayerSp();
    const max = getPlayerMaxSp();
    if (max <= 0) return 0;
    return Math.min(100, Math.max(0, Math.round((sp / max) * 100)));
  }

  function getEffectiveStatNumber(statKey: string): number {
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

  function getCombatRating(): number {
    const hp = getPlayerHp();
    const sp = getPlayerSp();
    const str = getEffectiveStatNumber("strength");
    const cha = getEffectiveStatNumber("charisma");
    const sta = getEffectiveStatNumber("stamina");
    const agi = getEffectiveStatNumber("agility");

    return Math.round(
      hp * 0.3 + sp * 0.4 + str * 1.2 + agi * 1 + sta * 0.8 + cha * 0.5,
    );
  }

  function hasConsumablesInInventory(): boolean {
    const list = gameState.mcState.inventory ?? [];
    return list.some((item) => {
      const info = resolveItemInfo(item);
      return (
        info.category === "consumable" || info.consumableEffect !== undefined
      );
    });
  }

  function quickConsumeFood() {
    const list = gameState.mcState.inventory ?? [];
    const food = list.find((item) => {
      const info = resolveItemInfo(item);
      return (
        info.category === "consumable" || info.consumableEffect !== undefined
      );
    });

    if (food !== undefined) {
      const res = gameState.useItem(food);
      onToast?.(res.message);
    }
  }

  function getTrustDelta(npcName: string): number | null {
    gameState.stateVersion();
    const changes = gameState.mcState.lastStoryImpact?.trustChanges;
    if (!changes || changes[npcName] === undefined) return null;
    return changes[npcName];
  }

  function getFactionEntries(): { id: string; name: string; stance: string }[] {
    gameState.stateVersion();
    const factions = gameState.factions || {};
    return Object.entries(factions).map(([id, val]) => {
      if (val && typeof val === "object") {
        const rep = typeof val.reputation === "number" ? val.reputation : 0;
        const tier = GameStateService.getFactionReputationTier(rep);
        return {
          id,
          name: val.name || id.replace(/^FAC_/, "").replace(/_/g, " "),
          stance: `Rep ${rep >= 0 ? "+" : ""}${rep} (${tier.label})`,
        };
      }
      return {
        id,
        name: id.replace(/^FAC_/, "").replace(/_/g, " "),
        stance: String(val || ""),
      };
    });
  }

  function getNpcTrustList(): NpcTrustDisplay[] {
    gameState.stateVersion();
    const trustObj: Record<string, number | string> = {
      ...(gameState.mcState.trust ?? {}),
    };

    for (const [npcKey, state] of Object.entries(gameState.npcStates)) {
      const displayName =
        state.nama || npcKey.replace(/^NPC_/, "").replace(/_\d+$/, "");
      if (
        displayName &&
        trustObj[displayName] === undefined &&
        trustObj[npcKey] === undefined
      ) {
        trustObj[displayName] = 50;
      }
    }

    const list: NpcTrustDisplay[] = [];

    for (const [rawName, rawVal] of Object.entries(trustObj)) {
      const npcState =
        Object.values(gameState.npcStates).find((s) => s.nama === rawName) ||
        gameState.npcStates[rawName];
      const displayName =
        npcState?.nama || rawName.replace(/^NPC_/, "").replace(/_\d+$/, "");

      const num =
        typeof rawVal === "number"
          ? rawVal
          : typeof rawVal === "string"
            ? Number.parseInt(rawVal, 10)
            : 50;
      const clamped = Number.isNaN(num) ? 50 : Math.min(100, Math.max(0, num));

      let tier = "Netral";
      let badgeClass = "text-zinc-400";
      let barColor = "bg-zinc-500";

      if (clamped >= 80) {
        tier = "Sekutu Erat";
        badgeClass = "text-emerald-400";
        barColor = "bg-emerald-500";
      } else if (clamped >= 60) {
        tier = "Sahabat";
        badgeClass = "text-teal-400";
        barColor = "bg-teal-500";
      } else if (clamped >= 40) {
        tier = "Kenalan";
        badgeClass = "text-zinc-400";
        barColor = "bg-zinc-500";
      } else if (clamped >= 20) {
        tier = "Waspada";
        badgeClass = "text-amber-400";
        barColor = "bg-amber-500";
      } else {
        tier = "Bermusuhan";
        badgeClass = "text-red-400";
        barColor = "bg-red-500";
      }

      list.push({
        name: displayName,
        value: clamped,
        tier,
        badgeClass,
        barColor,
        location: npcState?.lokasi ?? npcState?.location,
        mood: npcState?.mood,
        faction: npcState?.faksi,
      });
    }

    return list;
  }

  function onInteractNpcInStory(npcName: string) {
    const actionPrompt = `Aku menghampiri ${npcName} dan mengajaknya berbicara tentang situasi terkini.`;
    gameState.queueStoryAction(actionPrompt);
    onToast?.(`Aksi berbicara dengan ${npcName} disiapkan di Chronicle.`);
  }

  function openEditProfile() {
    setNameControl(getPlayerName());
    setTitleControl(getPlayerTitle());
    setPersonalityControl(getPlayerPersonality());
    setBackgroundControl(getPlayerBackground());
    setGoalControl(getPlayerGoal());
    setShowProfileModal(true);
  }

  function onSaveProfile() {
    const nameVal = nameControl;
    const titleVal = titleControl;
    const defaultName = gameState.activeStory()?.mcName || "Protagonis";
    const defaultTitle = gameState.activeStory()?.mcTitle || "Pengembara";
    const name =
      typeof nameVal === "string" && nameVal.trim().length > 0
        ? nameVal.trim()
        : defaultName;
    const title =
      typeof titleVal === "string" && titleVal.trim().length > 0
        ? titleVal.trim()
        : defaultTitle;
    gameState.updateProfile(name, title, {
      personality: personalityControl || undefined,
      background: backgroundControl || undefined,
      goal: goalControl || undefined,
    });
    setShowProfileModal(false);
    onToast?.("Profil & karakterisasi protagonis berhasil diperbarui.");
  }
  return (
    <>
      <div
        className={["divide-y divide-zinc-800/80 text-zinc-200"]
          .filter(Boolean)
          .join(" ")}
      >
        <section className={["pb-5 space-y-4"].filter(Boolean).join(" ")}>
          <div
            className={["flex items-start justify-between gap-4"]
              .filter(Boolean)
              .join(" ")}
          >
            <div className={["min-w-0"].filter(Boolean).join(" ")}>
              <div
                className={["flex items-center gap-2"]
                  .filter(Boolean)
                  .join(" ")}
              >
                <h2
                  className={[
                    "text-lg sm:text-xl font-bold tracking-tight text-zinc-100 truncate",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {getPlayerName()}
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    openEditProfile();
                  }}
                  title="Ubah Nama & Gelar Karakter"
                  className={[
                    "p-1 text-zinc-500 hover:text-emerald-400 transition-colors shrink-0",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  <Icon
                    className={["text-[15px] w-[15px] h-[15px]"]
                      .filter(Boolean)
                      .join(" ")}
                    name="edit"
                  />
                </button>
              </div>

              <div
                className={[
                  "flex flex-wrap items-center gap-1.5 mt-1 text-xs text-zinc-400 font-mono tabular-nums",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                <span
                  className={["text-emerald-400 font-sans font-medium"]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {getPlayerTitle()}
                </span>
                <span
                  aria-hidden="true"
                  className={["text-zinc-700"].filter(Boolean).join(" ")}
                >
                  ·
                </span>
                <span className={["text-amber-400"].filter(Boolean).join(" ")}>
                  Lv. {getPlayerLevel()}
                </span>
                <span
                  aria-hidden="true"
                  className={["text-zinc-700"].filter(Boolean).join(" ")}
                >
                  ·
                </span>
                <span
                  className={["text-zinc-300 font-sans"]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {gameState.mcState.status || "Healthy"}
                </span>
              </div>

              <div
                className={[
                  "mt-2.5 space-y-1 text-[11px] text-zinc-400 leading-relaxed",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                <div>
                  <span
                    className={["text-zinc-500 font-mono"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    Sifat:
                  </span>
                  <span
                    className={["text-zinc-300 ml-1"].filter(Boolean).join(" ")}
                  >
                    {getPlayerPersonality()}
                  </span>
                </div>
                <div>
                  <span
                    className={["text-zinc-500 font-mono"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    Latar:
                  </span>
                  <span
                    className={["text-zinc-300 ml-1"].filter(Boolean).join(" ")}
                  >
                    {getPlayerBackground()}
                  </span>
                </div>
                <div>
                  <span
                    className={["text-zinc-500 font-mono"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    Tujuan:
                  </span>
                  <span
                    className={["text-emerald-400/90 ml-1"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {getPlayerGoal()}
                  </span>
                </div>
              </div>
            </div>

            <div
              className={["text-right shrink-0 font-mono tabular-nums"]
                .filter(Boolean)
                .join(" ")}
            >
              <span
                className={[
                  "text-[10px] uppercase tracking-wider text-zinc-500 block",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                Rating Tempur
              </span>
              <span
                className={["text-lg font-bold text-amber-400"]
                  .filter(Boolean)
                  .join(" ")}
              >
                {getCombatRating()}
              </span>
            </div>
          </div>

          <div className={["space-y-1.5"].filter(Boolean).join(" ")}>
            <div
              className={[
                "flex justify-between items-center text-[11px] font-mono tabular-nums text-zinc-400",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              <span>Pengalaman (EXP)</span>
              <span>
                {getPlayerExp()} / {getPlayerMaxExp()} ({getExpPercent()}%)
              </span>
            </div>
            <div
              className={["w-full bg-zinc-900 h-1 overflow-hidden"]
                .filter(Boolean)
                .join(" ")}
            >
              <div
                className={[
                  "bg-amber-400 h-full transition-transform duration-200 origin-left",
                ]
                  .filter(Boolean)
                  .join(" ")}
                style={{ width: getExpPercent() + "%" }}
              ></div>
            </div>
          </div>
        </section>

        <section className={["py-5 space-y-4"].filter(Boolean).join(" ")}>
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
              Vitalitas & Energi
            </h3>
            {hasConsumablesInInventory() ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    quickConsumeFood();
                  }}
                  className={[
                    "text-[11px] font-mono text-emerald-400 hover:text-emerald-300 transition-colors flex items-center gap-1 whitespace-nowrap",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  <Icon
                    className={["text-[13px] w-[13px] h-[13px]"]
                      .filter(Boolean)
                      .join(" ")}
                    name="restaurant"
                  />
                  <span>Pulihkan Cepat</span>
                </button>
              </>
            ) : (
              <></>
            )}
          </div>

          <div className={["grid grid-cols-2 gap-6"].filter(Boolean).join(" ")}>
            <div className={["space-y-1.5"].filter(Boolean).join(" ")}>
              <div
                className={[
                  "flex justify-between items-baseline text-xs font-mono tabular-nums",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                <span className={["text-zinc-400"].filter(Boolean).join(" ")}>
                  HP
                </span>
                <span
                  className={["text-zinc-100 font-semibold"]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {getPlayerHp()}{" "}
                  <span className={["text-zinc-500"].filter(Boolean).join(" ")}>
                    / {getPlayerMaxHp()}
                  </span>
                </span>
              </div>
              <div
                className={["w-full bg-zinc-900 h-1.5 overflow-hidden"]
                  .filter(Boolean)
                  .join(" ")}
              >
                <div
                  className={[
                    "h-full transition-all duration-200",
                    getHpPercent() > 50 ? "bg-emerald-500" : "",
                    getHpPercent() <= 50 && getHpPercent() > 25
                      ? "bg-amber-500"
                      : "",
                    getHpPercent() <= 25 ? "bg-red-500" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  style={{ width: getHpPercent() + "%" }}
                ></div>
              </div>
            </div>

            <div className={["space-y-1.5"].filter(Boolean).join(" ")}>
              <div
                className={[
                  "flex justify-between items-baseline text-xs font-mono tabular-nums",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                <span className={["text-zinc-400"].filter(Boolean).join(" ")}>
                  SP
                </span>
                <span
                  className={["text-zinc-100 font-semibold"]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {getPlayerSp()}{" "}
                  <span className={["text-zinc-500"].filter(Boolean).join(" ")}>
                    / {getPlayerMaxSp()}
                  </span>
                </span>
              </div>
              <div
                className={["w-full bg-zinc-900 h-1.5 overflow-hidden"]
                  .filter(Boolean)
                  .join(" ")}
              >
                <div
                  className={["bg-cyan-400 h-full transition-all duration-200"]
                    .filter(Boolean)
                    .join(" ")}
                  style={{ width: getSpPercent() + "%" }}
                ></div>
              </div>
            </div>
          </div>

          {gameState.combat.inCombat ? (
            <>
              <div
                className={[
                  "pt-3 border-t border-red-900/50 flex items-center justify-between gap-2 text-xs",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                <div
                  className={["flex items-center gap-2 text-red-400 font-mono"]
                    .filter(Boolean)
                    .join(" ")}
                >
                  <Icon
                    className={["text-[15px] w-[15px] h-[15px]"]
                      .filter(Boolean)
                      .join(" ")}
                    name="warning"
                  />
                  <span>
                    Pertarungan Aktif · {gameState.combat.enemies.length} Musuh
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    gameState.activeTab.set("story");
                  }}
                  className={[
                    "text-xs font-mono text-red-300 hover:text-white underline underline-offset-4 whitespace-nowrap",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  Buka Kronik
                </button>
              </div>
            </>
          ) : (
            <></>
          )}

          {(() => {
            const impact = gameState.mcState.lastStoryImpact;
            return impact ? (
              <>
                <div
                  className={[
                    "pt-3 border-t border-zinc-800/60 space-y-1.5 text-xs",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  <div
                    className={[
                      "flex items-center justify-between text-[11px] font-mono text-zinc-500 tabular-nums",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    <span
                      className={["text-emerald-400"].filter(Boolean).join(" ")}
                    >
                      Dampak Putaran Terakhir
                    </span>
                    <span>{impact.timestamp}</span>
                  </div>
                  <p
                    className={[
                      "text-zinc-300 italic font-serif text-xs leading-relaxed",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    "{impact.summary}"
                  </p>
                  <div
                    className={[
                      "flex flex-wrap items-center gap-2 text-[11px] font-mono tabular-nums text-zinc-400",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {impact.hpDelta ? (
                      <>
                        <span
                          className={[
                            impact.hpDelta < 0 ? "text-red-400" : "",
                            impact.hpDelta > 0 ? "text-emerald-400" : "",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          {impact.hpDelta > 0 ? "+" : ""}
                          {impact.hpDelta} HP
                        </span>
                      </>
                    ) : (
                      <></>
                    )}
                    {impact.spDelta ? (
                      <>
                        <span
                          className={[
                            impact.spDelta < 0 ? "text-blue-400" : "",
                            impact.spDelta > 0 ? "text-cyan-400" : "",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          {impact.spDelta > 0 ? "+" : ""}
                          {impact.spDelta} SP
                        </span>
                      </>
                    ) : (
                      <></>
                    )}
                    {impact.expGained ? (
                      <>
                        <span
                          className={["text-amber-400"]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          +{impact.expGained} EXP
                        </span>
                      </>
                    ) : (
                      <></>
                    )}
                    {impact.itemsAdded && impact.itemsAdded.length > 0 ? (
                      <>
                        <span
                          className={["text-zinc-300"]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          +{impact.itemsAdded.join(", ")}
                        </span>
                      </>
                    ) : (
                      <></>
                    )}
                  </div>
                </div>
              </>
            ) : (
              <></>
            );
          })()}
        </section>

        <section className={["pt-5 space-y-3"].filter(Boolean).join(" ")}>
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
              Relasi Karakter & Faksi
            </h3>
            <span
              className={["text-[11px] font-mono text-zinc-500 tabular-nums"]
                .filter(Boolean)
                .join(" ")}
            >
              {getNpcTrustList().length} Entitas
            </span>
          </div>

          {getFactionEntries().length > 0 ? (
            <>
              <div
                className={["py-2 border-b border-zinc-800/60 space-y-1.5"]
                  .filter(Boolean)
                  .join(" ")}
              >
                <span
                  className={[
                    "text-[10px] font-mono uppercase tracking-wider text-zinc-500 block",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  Faksi Dunia
                </span>
                {getFactionEntries().map((fac, index) => (
                  <Fragment key={fac.id}>
                    <div
                      className={[
                        "flex items-baseline justify-between gap-2 text-xs py-0.5",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      <span
                        className={["text-zinc-200 font-medium truncate"]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {fac.name}
                      </span>
                      <span
                        className={[
                          "text-[11px] text-zinc-400 truncate max-w-[60%] text-right",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {fac.stance}
                      </span>
                    </div>
                  </Fragment>
                ))}
              </div>
            </>
          ) : (
            <></>
          )}

          <div
            className={["divide-y divide-zinc-800/60"]
              .filter(Boolean)
              .join(" ")}
          >
            {getNpcTrustList().length ? (
              getNpcTrustList().map((npc, index) => (
                <Fragment key={npc.name}>
                  <div
                    className={["py-3 first:pt-1 last:pb-0 space-y-1.5"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    <div
                      className={["flex items-baseline justify-between gap-2"]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      <div
                        className={[
                          "min-w-0 flex items-baseline gap-1.5 flex-wrap",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        <span
                          className={["text-xs font-semibold text-zinc-100"]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          {npc.name}
                        </span>
                        <span
                          aria-hidden="true"
                          className={["text-zinc-700"]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          ·
                        </span>
                        <span
                          className={["text-[11px] text-zinc-400"]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          {npc.tier}
                        </span>
                        {(() => {
                          const delta = getTrustDelta(npc.name);
                          return delta ? (
                            <>
                              <span
                                className={[
                                  "text-[10px] font-mono tabular-nums",
                                  delta > 0 ? "text-emerald-400" : "",
                                  delta < 0 ? "text-red-400" : "",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                ({delta > 0 ? "+" : ""}
                                {delta})
                              </span>
                            </>
                          ) : (
                            <></>
                          );
                        })()}
                      </div>

                      <div
                        className={[
                          "flex items-center gap-3 shrink-0 font-mono text-xs tabular-nums",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        <span
                          className={["text-amber-400"]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          {npc.value}/100
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            onInteractNpcInStory(npc.name);
                          }}
                          title="Ajak bicara di Chronicle"
                          className={[
                            "text-[11px] text-zinc-400 hover:text-emerald-400 transition-colors flex items-center gap-1 whitespace-nowrap",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          <Icon
                            className={["text-[13px] w-[13px] h-[13px]"]
                              .filter(Boolean)
                              .join(" ")}
                            name="chat_bubble_outline"
                          />
                          <span>Bicara</span>
                        </button>
                      </div>
                    </div>

                    {npc.faction || npc.location || npc.mood ? (
                      <>
                        <div
                          className={[
                            "flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-500",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          {npc.faction ? (
                            <>
                              <span
                                className={["text-zinc-400"]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                {npc.faction}
                              </span>
                            </>
                          ) : (
                            <></>
                          )}
                          {npc.faction && npc.location ? (
                            <>
                              <span
                                aria-hidden="true"
                                className={["text-zinc-700"]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                ·
                              </span>
                            </>
                          ) : (
                            <></>
                          )}
                          {npc.location ? (
                            <>
                              <span>{npc.location}</span>
                            </>
                          ) : (
                            <></>
                          )}
                          {(npc.faction || npc.location) && npc.mood ? (
                            <>
                              <span
                                aria-hidden="true"
                                className={["text-zinc-700"]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                ·
                              </span>
                            </>
                          ) : (
                            <></>
                          )}
                          {npc.mood ? (
                            <>
                              <span
                                className={["italic text-zinc-400"]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                "{npc.mood}"
                              </span>
                            </>
                          ) : (
                            <></>
                          )}
                        </div>
                      </>
                    ) : (
                      <></>
                    )}

                    <div
                      className={["w-full bg-zinc-900 h-1 overflow-hidden"]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      <div
                        className={[
                          "h-full transition-all duration-200",
                          npc.barColor,
                        ]
                          .filter(Boolean)
                          .join(" ")}
                        style={{ width: npc.value + "%" }}
                      ></div>
                    </div>
                  </div>
                </Fragment>
              ))
            ) : (
              <>
                <div
                  className={["py-6 text-xs text-zinc-500"]
                    .filter(Boolean)
                    .join(" ")}
                >
                  Belum ada karakter yang ditemui dalam kronik ini.
                </div>
              </>
            )}
          </div>
        </section>
      </div>

      {showProfileModal ? (
        <>
          <div
            className={[
              "fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            <div
              className={[
                "bg-zinc-950 border border-zinc-800 max-w-md w-full p-5 space-y-4",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              <div
                className={[
                  "flex items-center justify-between pb-3 border-b border-zinc-800",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                <h4
                  className={[
                    "text-xs font-semibold text-zinc-100 uppercase tracking-wider font-mono",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  Kustomisasi Detail Karakter Utama
                </h4>
                <button
                  type="button"
                  onClick={() => {
                    setShowProfileModal(false);
                  }}
                  className={[
                    "text-zinc-500 hover:text-zinc-100 transition-colors",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  <Icon
                    className={["text-[16px] w-[16px] h-[16px]"]
                      .filter(Boolean)
                      .join(" ")}
                    name="close"
                  />
                </button>
              </div>

              <div className={["space-y-3"].filter(Boolean).join(" ")}>
                <div
                  className={["grid grid-cols-1 sm:grid-cols-2 gap-3"]
                    .filter(Boolean)
                    .join(" ")}
                >
                  <div>
                    <label
                      className={["text-[11px] text-zinc-400 block mb-1"]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      Nama Karakter
                    </label>
                    <input
                      value={nameControl}
                      onChange={(event) => setNameControl(event.target.value)}
                      type="text"
                      placeholder="Nama Karakter"
                      className={[
                        "w-full bg-zinc-900/50 border-b border-zinc-700 px-2.5 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-emerald-500",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    />
                  </div>

                  <div>
                    <label
                      className={["text-[11px] text-zinc-400 block mb-1"]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      Gelar / Peran
                    </label>
                    <input
                      value={titleControl}
                      onChange={(event) => setTitleControl(event.target.value)}
                      type="text"
                      placeholder="Gelar / Peran"
                      className={[
                        "w-full bg-zinc-900/50 border-b border-zinc-700 px-2.5 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-emerald-500",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    />
                  </div>
                </div>

                <div>
                  <label
                    className={["text-[11px] text-zinc-400 block mb-1"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    Kepribadian & Pembawaan
                  </label>
                  <input
                    value={personalityControl}
                    onChange={(event) =>
                      setPersonalityControl(event.target.value)
                    }
                    type="text"
                    placeholder="Cth: Tenang, bijaksana, dan perhatian pada keluarga"
                    className={[
                      "w-full bg-zinc-900/50 border-b border-zinc-700 px-2.5 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-emerald-500",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  />
                </div>

                <div>
                  <label
                    className={["text-[11px] text-zinc-400 block mb-1"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    Latar Belakang Singkat
                  </label>
                  <input
                    value={backgroundControl}
                    onChange={(event) =>
                      setBackgroundControl(event.target.value)
                    }
                    type="text"
                    placeholder="Cth: Tuan rumah Kediaman Takeshi yang menghargai kedamaian"
                    className={[
                      "w-full bg-zinc-900/50 border-b border-zinc-700 px-2.5 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-emerald-500",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  />
                </div>

                <div>
                  <label
                    className={["text-[11px] text-zinc-400 block mb-1"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    Tujuan / Motivasi Utama
                  </label>
                  <input
                    value={goalControl}
                    onChange={(event) => setGoalControl(event.target.value)}
                    type="text"
                    placeholder="Cth: Menjaga keharmonisan kediaman dan melindungi kerabat"
                    className={[
                      "w-full bg-zinc-900/50 border-b border-zinc-700 px-2.5 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-emerald-500",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  />
                </div>
              </div>

              <div
                className={[
                  "flex justify-end gap-3 pt-3 border-t border-zinc-800/80",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                <button
                  type="button"
                  onClick={() => {
                    setShowProfileModal(false);
                  }}
                  className={[
                    "px-3 py-1.5 text-zinc-400 hover:text-zinc-200 text-xs transition-colors",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSaveProfile();
                  }}
                  className={[
                    "px-4 py-1.5 border border-emerald-500/60 hover:bg-emerald-500/10 text-emerald-300 text-xs font-mono uppercase tracking-wider transition-colors flex items-center gap-1",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  <Icon
                    className={["text-[14px] w-[14px] h-[14px]"]
                      .filter(Boolean)
                      .join(" ")}
                    name="check"
                  />
                  <span>Simpan</span>
                </button>
              </div>
            </div>
          </div>
        </>
      ) : (
        <></>
      )}
    </>
  );
}
