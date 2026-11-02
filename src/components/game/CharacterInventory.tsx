import { Fragment, useState, useRef, useEffect } from "react";
import { useGameState } from "@/game/react";
import { Icon } from "./Icon";
import {
  type ItemInfo,
  resolveItemInfo,
  parseCurrencyFromInventory,
} from "@/game/item-system";
import {
  resolveEquippedItem,
  getEffectiveGearBonuses,
  getRarityLabel as rarityLabel,
  getRarityTextColor as rarityTextColor,
  getRarityBadgeClass as rarityBadgeClass,
} from "@/game/character/character.types";

export function CharacterInventory({
  onToast,
}: {
  onToast?: (message: string) => void;
}) {
  const gameState = useGameState();
  const [activeCategory, setActiveCategory] = useState<
    "all" | "gear" | "consumable" | "quest"
  >("all");
  const [selectedItem, setSelectedItem] = useState<ItemInfo | null>(null);
  const [selectedSlotForEquip, setSelectedSlotForEquip] = useState<
    "weapon" | "armor" | "accessory" | "bag" | null
  >(null);
  const [showAddModal, setShowAddModal] = useState<boolean>(false);
  const [newItemNameControl, setNewItemNameControl] = useState<string>("");
  const gearBonuses = (() => {
    gameState.stateVersion();
    return getEffectiveGearBonuses(
      gameState.mcState.equipped,
      gameState.mcState.inventory,
    );
  })();

  function getMaxCapacity(): number {
    const base = 20;
    return base + (gearBonuses.capacity ?? 0);
  }

  function getEquippedItem(
    type: "weapon" | "armor" | "accessory" | "bag",
  ): string | null {
    gameState.stateVersion();
    return resolveEquippedItem(
      gameState.mcState.equipped,
      gameState.mcState.inventory,
      type,
    );
  }

  function isItemEquipped(itemName: string): boolean {
    gameState.stateVersion();
    const equipped = gameState.mcState.equipped ?? {};
    return Object.values(equipped).includes(itemName);
  }

  function getItemInfo(itemName: string): ItemInfo {
    return resolveItemInfo(itemName);
  }

  function getFilteredInventory(): string[] {
    gameState.stateVersion();
    const list = gameState.mcState.inventory ?? [];
    if (activeCategory === "all") {
      return list;
    }

    return list.filter((item) => {
      const info = resolveItemInfo(item);
      if (activeCategory === "gear") {
        return ["weapon", "armor", "accessory", "bag"].includes(info.category);
      }
      if (activeCategory === "consumable") {
        return (
          info.category === "consumable" || info.consumableEffect !== undefined
        );
      }
      if (activeCategory === "quest") {
        return info.category === "quest" || info.category === "currency";
      }
      return true;
    });
  }

  function getCurrencyInfo() {
    return parseCurrencyFromInventory(gameState.mcState.inventory ?? []);
  }

  function openItemInspector(info: ItemInfo) {
    setSelectedItem(info);
  }

  function openEquipSlot(slot: "weapon" | "armor" | "accessory" | "bag") {
    const current = getEquippedItem(slot);
    if (current === null) {
      setSelectedSlotForEquip(slot);
    } else {
      setSelectedItem(resolveItemInfo(current));
    }
  }

  function getCompatibleItemsForSlot(
    slot: "weapon" | "armor" | "accessory" | "bag",
  ): string[] {
    const list = gameState.mcState.inventory ?? [];
    return list.filter((item) => {
      const info = resolveItemInfo(item);
      return info.slot === slot;
    });
  }

  function onUseItem(item: string) {
    const res = gameState.useItem(item);
    onToast?.(res.message);
  }

  function onEquipItem(
    item: string,
    slot?: "weapon" | "armor" | "accessory" | "bag",
  ) {
    gameState.equipItem(item, slot);
    onToast?.(`Berhasil memasang ${item}!`);
  }

  function onUnequipItem(slot?: "weapon" | "armor" | "accessory" | "bag") {
    if (!slot) return;
    gameState.unequipItem(slot);
    onToast?.(`Berhasil melepas perlengkapan.`);
  }

  function onDropItem(item: string) {
    gameState.dropItem(item);
    onToast?.(`Barang "${item}" dibuang dari tas.`);
  }

  function onUseInStory(itemName: string) {
    const actionPrompt = `Aku menggunakan ${itemName} untuk membantuku mengatasi situasi saat ini.`;
    gameState.queueStoryAction(actionPrompt);
    onToast?.(`Aksi "${itemName}" disiapkan di Chronicle.`);
  }

  function openAddModal() {
    setNewItemNameControl("");
    setShowAddModal(true);
  }

  function onAddNewItem() {
    const val = newItemNameControl;
    if (typeof val === "string" && val.trim().length > 0) {
      gameState.addItem(val.trim());
      onToast?.(`Item "${val.trim()}" ditambahkan ke tas.`);
      setShowAddModal(false);
    }
  }

  function getRarityLabel(rarity: string): string {
    return rarityLabel(rarity);
  }

  function getRarityTextColor(rarity: string): string {
    return rarityTextColor(rarity);
  }

  function getRarityBadgeClass(rarity: string): string {
    return rarityBadgeClass(rarity);
  }
  return (
    <>
      <div
        className={["divide-y divide-zinc-800/80 text-zinc-200"]
          .filter(Boolean)
          .join(" ")}
      >
        <section className={["pb-5 space-y-3"].filter(Boolean).join(" ")}>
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
              Perlengkapan Terpasang
            </h3>
            <span
              className={["text-[11px] font-mono text-zinc-500"]
                .filter(Boolean)
                .join(" ")}
            >
              Pilih slot untuk ganti
            </span>
          </div>

          <div
            className={[
              "grid grid-cols-2 sm:grid-cols-4 border-y border-zinc-800/80 divide-y sm:divide-y-0 sm:divide-x divide-zinc-800/80",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            <button
              type="button"
              onClick={() => {
                openEquipSlot("weapon");
              }}
              className={[
                "py-3 px-3 text-left hover:bg-zinc-900/40 transition-colors flex flex-col justify-between gap-1.5 group",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              <div
                className={[
                  "flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-zinc-500",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                <span>Senjata</span>
                <Icon
                  className={[
                    "text-[13px] w-[13px] h-[13px]",
                    getEquippedItem("weapon") ? "text-emerald-400" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  name="hardware"
                />
              </div>
              <div
                className={[
                  "text-xs font-semibold truncate",
                  getEquippedItem("weapon") ? "text-zinc-100" : "",
                  !getEquippedItem("weapon") ? "text-zinc-500" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                {getEquippedItem("weapon") || "Kosong"}
              </div>
              <div
                className={[
                  "text-[10px] font-mono tabular-nums",
                  getEquippedItem("weapon") ? "text-emerald-400" : "",
                  !getEquippedItem("weapon") ? "text-zinc-600" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                {getEquippedItem("weapon")
                  ? "+" + (gearBonuses.strength || 0) + " ATK"
                  : "Pasang"}
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                openEquipSlot("armor");
              }}
              className={[
                "py-3 px-3 text-left hover:bg-zinc-900/40 transition-colors flex flex-col justify-between gap-1.5 group",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              <div
                className={[
                  "flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-zinc-500",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                <span>Zirah</span>
                <Icon
                  className={[
                    "text-[13px] w-[13px] h-[13px]",
                    getEquippedItem("armor") ? "text-cyan-400" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  name="shield"
                />
              </div>
              <div
                className={[
                  "text-xs font-semibold truncate",
                  getEquippedItem("armor") ? "text-zinc-100" : "",
                  !getEquippedItem("armor") ? "text-zinc-500" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                {getEquippedItem("armor") || "Kosong"}
              </div>
              <div
                className={[
                  "text-[10px] font-mono tabular-nums",
                  getEquippedItem("armor") ? "text-cyan-400" : "",
                  !getEquippedItem("armor") ? "text-zinc-600" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                {getEquippedItem("armor")
                  ? "+" + (gearBonuses.defense || 0) + " DEF"
                  : "Pasang"}
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                openEquipSlot("accessory");
              }}
              className={[
                "py-3 px-3 text-left hover:bg-zinc-900/40 transition-colors flex flex-col justify-between gap-1.5 group",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              <div
                className={[
                  "flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-zinc-500",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                <span>Aksesoris</span>
                <Icon
                  className={[
                    "text-[13px] w-[13px] h-[13px]",
                    getEquippedItem("accessory") ? "text-amber-400" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  name="watch"
                />
              </div>
              <div
                className={[
                  "text-xs font-semibold truncate",
                  getEquippedItem("accessory") ? "text-zinc-100" : "",
                  !getEquippedItem("accessory") ? "text-zinc-500" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                {getEquippedItem("accessory") || "Kosong"}
              </div>
              <div
                className={[
                  "text-[10px] font-mono tabular-nums",
                  getEquippedItem("accessory") ? "text-amber-400" : "",
                  !getEquippedItem("accessory") ? "text-zinc-600" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                {getEquippedItem("accessory")
                  ? "+" + (gearBonuses.charisma || 0) + " CHA"
                  : "Pasang"}
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                openEquipSlot("bag");
              }}
              className={[
                "py-3 px-3 text-left hover:bg-zinc-900/40 transition-colors flex flex-col justify-between gap-1.5 group",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              <div
                className={[
                  "flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-zinc-500",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                <span>Wadah</span>
                <Icon
                  className={[
                    "text-[13px] w-[13px] h-[13px]",
                    getEquippedItem("bag") ? "text-purple-400" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  name="backpack"
                />
              </div>
              <div
                className={[
                  "text-xs font-semibold truncate",
                  getEquippedItem("bag") ? "text-zinc-100" : "",
                  !getEquippedItem("bag") ? "text-zinc-500" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                {getEquippedItem("bag") || "Standar"}
              </div>
              <div
                className={[
                  "text-[10px] font-mono tabular-nums",
                  getEquippedItem("bag") ? "text-purple-400" : "",
                  !getEquippedItem("bag") ? "text-zinc-600" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                {getEquippedItem("bag")
                  ? "+" + (gearBonuses.capacity || 10) + " Slot"
                  : "20 Slot"}
              </div>
            </button>
          </div>
        </section>

        <section className={["pt-5 space-y-3"].filter(Boolean).join(" ")}>
          <div
            className={[
              "flex flex-wrap items-center justify-between gap-3 text-xs font-mono tabular-nums",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            <div
              className={["flex items-center gap-2 text-zinc-400"]
                .filter(Boolean)
                .join(" ")}
            >
              <span>
                Dompet:{" "}
                <strong
                  className={["text-amber-400 font-semibold"]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {getCurrencyInfo().label}
                </strong>
              </span>
              <span
                aria-hidden="true"
                className={["text-zinc-700"].filter(Boolean).join(" ")}
              >
                ·
              </span>
              <span>
                Kapasitas:{" "}
                <strong
                  className={["text-zinc-200 font-semibold"]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {gameState.mcState.inventory?.length ?? 0}/{getMaxCapacity()}
                </strong>
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                openAddModal();
              }}
              title="Tambah Barang Kustom"
              className={[
                "text-xs font-mono text-emerald-400 hover:text-emerald-300 transition-colors flex items-center gap-1 whitespace-nowrap",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              <Icon
                className={["text-[14px] w-[14px] h-[14px]"]
                  .filter(Boolean)
                  .join(" ")}
                name="add"
              />
              <span>Tambah Barang</span>
            </button>
          </div>

          <div
            className={[
              "flex items-center gap-4 border-b border-zinc-800/80 overflow-x-auto no-scrollbar",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            <button
              type="button"
              onClick={() => {
                setActiveCategory("all");
              }}
              className={[
                "pb-2 border-b-2 text-xs font-medium transition-colors whitespace-nowrap",
                activeCategory === "all" ? "border-emerald-500" : "",
                activeCategory === "all" ? "text-zinc-100" : "",
                activeCategory !== "all" ? "border-transparent" : "",
                activeCategory !== "all" ? "text-zinc-500" : "",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              Semua ({gameState.mcState.inventory?.length ?? 0})
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveCategory("gear");
              }}
              className={[
                "pb-2 border-b-2 text-xs font-medium transition-colors whitespace-nowrap",
                activeCategory === "gear" ? "border-emerald-500" : "",
                activeCategory === "gear" ? "text-zinc-100" : "",
                activeCategory !== "gear" ? "border-transparent" : "",
                activeCategory !== "gear" ? "text-zinc-500" : "",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              Perlengkapan
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveCategory("consumable");
              }}
              className={[
                "pb-2 border-b-2 text-xs font-medium transition-colors whitespace-nowrap",
                activeCategory === "consumable" ? "border-emerald-500" : "",
                activeCategory === "consumable" ? "text-zinc-100" : "",
                activeCategory !== "consumable" ? "border-transparent" : "",
                activeCategory !== "consumable" ? "text-zinc-500" : "",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              Konsumsi
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveCategory("quest");
              }}
              className={[
                "pb-2 border-b-2 text-xs font-medium transition-colors whitespace-nowrap",
                activeCategory === "quest" ? "border-emerald-500" : "",
                activeCategory === "quest" ? "text-zinc-100" : "",
                activeCategory !== "quest" ? "border-transparent" : "",
                activeCategory !== "quest" ? "text-zinc-500" : "",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              Misi & Berharga
            </button>
          </div>

          <div
            className={["divide-y divide-zinc-800/60"]
              .filter(Boolean)
              .join(" ")}
          >
            {getFilteredInventory().length ? (
              getFilteredInventory().map((item, index) => (
                <Fragment key={index}>
                  {(() => {
                    const info = getItemInfo(item);
                    return (
                      <>
                        {(() => {
                          const isEquipped = isItemEquipped(item);
                          return (
                            <>
                              <div
                                className={[
                                  "py-3 flex items-center justify-between gap-3 group hover:bg-zinc-900/30 px-1 transition-colors",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                <div
                                  onClick={() => {
                                    openItemInspector(info);
                                  }}
                                  className={[
                                    "flex items-center gap-3 min-w-0 cursor-pointer flex-1",
                                  ]
                                    .filter(Boolean)
                                    .join(" ")}
                                >
                                  <Icon
                                    className={[
                                      "text-[18px] w-[18px] h-[18px] shrink-0",
                                      info.rarity === "legendary"
                                        ? "text-amber-400"
                                        : "",
                                      info.rarity === "rare"
                                        ? "text-blue-400"
                                        : "",
                                      info.rarity === "uncommon"
                                        ? "text-emerald-400"
                                        : "",
                                      info.rarity === "common"
                                        ? "text-zinc-500"
                                        : "",
                                    ]
                                      .filter(Boolean)
                                      .join(" ")}
                                    name="{{ info.icon }}"
                                  />

                                  <div
                                    className={["min-w-0 flex-1"]
                                      .filter(Boolean)
                                      .join(" ")}
                                  >
                                    <div
                                      className={[
                                        "flex items-baseline gap-2 flex-wrap",
                                      ]
                                        .filter(Boolean)
                                        .join(" ")}
                                    >
                                      <span
                                        className={[
                                          "text-xs sm:text-sm text-zinc-100 font-medium truncate",
                                        ]
                                          .filter(Boolean)
                                          .join(" ")}
                                      >
                                        {info.name}
                                      </span>
                                      {isEquipped ? (
                                        <>
                                          <span
                                            className={[
                                              "text-[10px] font-mono text-emerald-400 uppercase tracking-wider",
                                            ]
                                              .filter(Boolean)
                                              .join(" ")}
                                          >
                                            · Terpasang
                                          </span>
                                        </>
                                      ) : (
                                        <></>
                                      )}
                                    </div>

                                    <div
                                      className={[
                                        "flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-500 mt-0.5",
                                      ]
                                        .filter(Boolean)
                                        .join(" ")}
                                    >
                                      <span
                                        className={["capitalize"]
                                          .filter(Boolean)
                                          .join(" ")}
                                      >
                                        {info.category}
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
                                        className={[
                                          "font-mono",
                                          getRarityTextColor(info.rarity),
                                        ]
                                          .filter(Boolean)
                                          .join(" ")}
                                      >
                                        {getRarityLabel(info.rarity)}
                                      </span>

                                      {info.consumableEffect ? (
                                        <>
                                          <span
                                            aria-hidden="true"
                                            className={["text-zinc-700"]
                                              .filter(Boolean)
                                              .join(" ")}
                                          >
                                            ·
                                          </span>
                                          <span
                                            className={[
                                              "text-emerald-400 font-mono tabular-nums",
                                            ]
                                              .filter(Boolean)
                                              .join(" ")}
                                          >
                                            +{info.consumableEffect.hp || 0} HP
                                          </span>
                                        </>
                                      ) : (
                                        <></>
                                      )}
                                      {info.statBonus?.strength ? (
                                        <>
                                          <span
                                            aria-hidden="true"
                                            className={["text-zinc-700"]
                                              .filter(Boolean)
                                              .join(" ")}
                                          >
                                            ·
                                          </span>
                                          <span
                                            className={[
                                              "text-emerald-400 font-mono tabular-nums",
                                            ]
                                              .filter(Boolean)
                                              .join(" ")}
                                          >
                                            +{info.statBonus?.strength} STR
                                          </span>
                                        </>
                                      ) : (
                                        <></>
                                      )}
                                      {info.statBonus?.defense ? (
                                        <>
                                          <span
                                            aria-hidden="true"
                                            className={["text-zinc-700"]
                                              .filter(Boolean)
                                              .join(" ")}
                                          >
                                            ·
                                          </span>
                                          <span
                                            className={[
                                              "text-cyan-400 font-mono tabular-nums",
                                            ]
                                              .filter(Boolean)
                                              .join(" ")}
                                          >
                                            +{info.statBonus?.defense} DEF
                                          </span>
                                        </>
                                      ) : (
                                        <></>
                                      )}
                                    </div>
                                  </div>
                                </div>

                                <div
                                  className={[
                                    "flex items-center gap-3 shrink-0 font-mono text-xs",
                                  ]
                                    .filter(Boolean)
                                    .join(" ")}
                                >
                                  {info.category === "consumable" ||
                                  info.consumableEffect ? (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          onUseItem(item);
                                        }}
                                        className={[
                                          "text-emerald-400 hover:text-emerald-300 transition-colors flex items-center gap-1 whitespace-nowrap",
                                        ]
                                          .filter(Boolean)
                                          .join(" ")}
                                      >
                                        <Icon
                                          className={[
                                            "text-[13px] w-[13px] h-[13px]",
                                          ]
                                            .filter(Boolean)
                                            .join(" ")}
                                          name="restaurant"
                                        />
                                        <span>Gunakan</span>
                                      </button>
                                    </>
                                  ) : (
                                    <></>
                                  )}

                                  {info.slot ? (
                                    <>
                                      {isEquipped ? (
                                        <>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              onUnequipItem(info.slot);
                                            }}
                                            className={[
                                              "text-zinc-400 hover:text-zinc-200 transition-colors flex items-center gap-1 whitespace-nowrap",
                                            ]
                                              .filter(Boolean)
                                              .join(" ")}
                                          >
                                            <Icon
                                              className={[
                                                "text-[13px] w-[13px] h-[13px]",
                                              ]
                                                .filter(Boolean)
                                                .join(" ")}
                                              name="close"
                                            />
                                            <span>Lepas</span>
                                          </button>
                                        </>
                                      ) : (
                                        <>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              onEquipItem(item, info.slot);
                                            }}
                                            className={[
                                              "text-emerald-400 hover:text-emerald-300 transition-colors flex items-center gap-1 whitespace-nowrap",
                                            ]
                                              .filter(Boolean)
                                              .join(" ")}
                                          >
                                            <Icon
                                              className={[
                                                "text-[13px] w-[13px] h-[13px]",
                                              ]
                                                .filter(Boolean)
                                                .join(" ")}
                                              name="check"
                                            />
                                            <span>Pasang</span>
                                          </button>
                                        </>
                                      )}
                                    </>
                                  ) : (
                                    <></>
                                  )}

                                  <button
                                    type="button"
                                    onClick={() => {
                                      openItemInspector(info);
                                    }}
                                    title="Rincian Barang"
                                    className={[
                                      "text-zinc-500 hover:text-zinc-200 transition-colors p-1",
                                    ]
                                      .filter(Boolean)
                                      .join(" ")}
                                  >
                                    <Icon
                                      className={[
                                        "text-[15px] w-[15px] h-[15px]",
                                      ]
                                        .filter(Boolean)
                                        .join(" ")}
                                      name="east"
                                    />
                                  </button>
                                </div>
                              </div>
                            </>
                          );
                        })()}
                      </>
                    );
                  })()}
                </Fragment>
              ))
            ) : (
              <>
                <div
                  className={[
                    "py-8 text-center text-xs text-zinc-500 space-y-2",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  <p>Tidak ada barang dalam kategori ini.</p>
                  <button
                    type="button"
                    onClick={() => {
                      openAddModal();
                    }}
                    className={[
                      "text-emerald-400 hover:text-emerald-300 font-mono underline underline-offset-4",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    + Tambah Barang Baru
                  </button>
                </div>
              </>
            )}
          </div>
        </section>
      </div>

      {selectedItem ? (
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
                "bg-zinc-950 border border-zinc-800 max-w-sm w-full p-5 space-y-4 relative",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              <div
                className={[
                  "flex items-start justify-between gap-3 pb-3 border-b border-zinc-800",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                <div>
                  <h4
                    className={["text-sm font-bold text-zinc-100"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {selectedItem.name}
                  </h4>
                  <div
                    className={[
                      "flex items-center gap-1.5 mt-1 text-[11px] font-mono text-zinc-400",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    <span
                      className={[getRarityTextColor(selectedItem.rarity)]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {getRarityLabel(selectedItem.rarity)}
                    </span>
                    <span
                      aria-hidden="true"
                      className={["text-zinc-700"].filter(Boolean).join(" ")}
                    >
                      ·
                    </span>
                    <span className={["capitalize"].filter(Boolean).join(" ")}>
                      {selectedItem.category}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedItem(null);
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

              <p
                className={["text-xs text-zinc-300 leading-relaxed"]
                  .filter(Boolean)
                  .join(" ")}
              >
                {selectedItem.description}
              </p>

              {selectedItem.statBonus ? (
                <>
                  <div
                    className={[
                      "pt-2 border-t border-zinc-800/80 space-y-1 text-xs font-mono tabular-nums",
                    ]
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
                      Efek Atribut
                    </span>
                    <div
                      className={["flex flex-wrap gap-3 pt-1"]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {selectedItem.statBonus.strength ? (
                        <>
                          <span
                            className={["text-emerald-400"]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            +{selectedItem.statBonus.strength} STR
                          </span>
                        </>
                      ) : (
                        <></>
                      )}
                      {selectedItem.statBonus.defense ? (
                        <>
                          <span
                            className={["text-cyan-400"]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            +{selectedItem.statBonus.defense} DEF
                          </span>
                        </>
                      ) : (
                        <></>
                      )}
                      {selectedItem.statBonus.agility ? (
                        <>
                          <span
                            className={["text-purple-400"]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            +{selectedItem.statBonus.agility} AGI
                          </span>
                        </>
                      ) : (
                        <></>
                      )}
                      {selectedItem.statBonus.charisma ? (
                        <>
                          <span
                            className={["text-blue-400"]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            +{selectedItem.statBonus.charisma} CHA
                          </span>
                        </>
                      ) : (
                        <></>
                      )}
                      {selectedItem.statBonus.stamina ? (
                        <>
                          <span
                            className={["text-amber-400"]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            +{selectedItem.statBonus.stamina} STA
                          </span>
                        </>
                      ) : (
                        <></>
                      )}
                      {selectedItem.statBonus.capacity ? (
                        <>
                          <span
                            className={["text-zinc-300"]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            +{selectedItem.statBonus.capacity} Slot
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
              )}

              {selectedItem.consumableEffect ? (
                <>
                  <div
                    className={[
                      "pt-2 border-t border-zinc-800/80 text-xs font-mono tabular-nums text-emerald-400 space-y-1",
                    ]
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
                      Khasiat Konsumsi
                    </span>
                    {selectedItem.consumableEffect.hp ? (
                      <>
                        <div>+{selectedItem.consumableEffect.hp} HP</div>
                      </>
                    ) : (
                      <></>
                    )}
                    {selectedItem.consumableEffect.sp ? (
                      <>
                        <div>+{selectedItem.consumableEffect.sp} SP</div>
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
                className={[
                  "divide-y divide-zinc-800/80 border-t border-zinc-800 pt-1 text-xs font-mono",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                {selectedItem.category === "consumable" ||
                selectedItem.consumableEffect ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        onUseItem(selectedItem.name);
                        setSelectedItem(null);
                      }}
                      className={[
                        "w-full py-2.5 text-left text-emerald-400 hover:text-emerald-300 flex items-center justify-between transition-colors",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      <span>Gunakan Sekarang</span>
                      <Icon
                        className={["text-[15px] w-[15px] h-[15px]"]
                          .filter(Boolean)
                          .join(" ")}
                        name="restaurant"
                      />
                    </button>
                  </>
                ) : (
                  <></>
                )}

                {selectedItem.slot ? (
                  <>
                    {isItemEquipped(selectedItem.name) ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            onUnequipItem(selectedItem.slot);
                            setSelectedItem(null);
                          }}
                          className={[
                            "w-full py-2.5 text-left text-zinc-300 hover:text-white flex items-center justify-between transition-colors",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          <span>Lepas Dari Perlengkapan</span>
                          <Icon
                            className={["text-[15px] w-[15px] h-[15px]"]
                              .filter(Boolean)
                              .join(" ")}
                            name="close"
                          />
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            onEquipItem(selectedItem.name, selectedItem.slot);
                            setSelectedItem(null);
                          }}
                          className={[
                            "w-full py-2.5 text-left text-emerald-400 hover:text-emerald-300 flex items-center justify-between transition-colors",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          <span>
                            Pasang Sebagai {selectedItem.slot?.toUpperCase()}
                          </span>
                          <Icon
                            className={["text-[15px] w-[15px] h-[15px]"]
                              .filter(Boolean)
                              .join(" ")}
                            name="check"
                          />
                        </button>
                      </>
                    )}
                  </>
                ) : (
                  <></>
                )}

                <button
                  type="button"
                  onClick={() => {
                    onUseInStory(selectedItem.name);
                    setSelectedItem(null);
                  }}
                  className={[
                    "w-full py-2.5 text-left text-zinc-300 hover:text-white flex items-center justify-between transition-colors",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  <span>Gunakan Dalam Kronik Cerita</span>
                  <Icon
                    className={["text-[15px] w-[15px] h-[15px]"]
                      .filter(Boolean)
                      .join(" ")}
                    name="auto_stories"
                  />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onDropItem(selectedItem.name);
                    setSelectedItem(null);
                  }}
                  className={[
                    "w-full py-2.5 text-left text-red-400 hover:text-red-300 flex items-center justify-between transition-colors",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  <span>Buang Dari Tas</span>
                  <Icon
                    className={["text-[15px] w-[15px] h-[15px]"]
                      .filter(Boolean)
                      .join(" ")}
                    name="delete"
                  />
                </button>
              </div>
            </div>
          </div>
        </>
      ) : (
        <></>
      )}

      {selectedSlotForEquip ? (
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
                "bg-zinc-950 border border-zinc-800 max-w-sm w-full p-5 space-y-4 relative",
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
                    "text-xs font-semibold text-zinc-100 uppercase font-mono tracking-wider",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  Pilih Perlengkapan · {selectedSlotForEquip}
                </h4>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedSlotForEquip(null);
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

              <div
                className={[
                  "divide-y divide-zinc-800/60 max-h-60 overflow-y-auto",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                {getCompatibleItemsForSlot(selectedSlotForEquip).length ? (
                  getCompatibleItemsForSlot(selectedSlotForEquip).map(
                    (compatibleItem, index) => (
                      <Fragment key={compatibleItem}>
                        {(() => {
                          const cInfo = getItemInfo(compatibleItem);
                          return (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  onEquipItem(
                                    compatibleItem,
                                    selectedSlotForEquip,
                                  );
                                  setSelectedSlotForEquip(null);
                                }}
                                className={[
                                  "w-full py-2.5 px-1 hover:bg-zinc-900/50 flex items-center justify-between gap-2 text-left transition-colors",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                <div>
                                  <span
                                    className={[
                                      "text-xs font-semibold text-zinc-100 block",
                                    ]
                                      .filter(Boolean)
                                      .join(" ")}
                                  >
                                    {cInfo.name}
                                  </span>
                                  <span
                                    className={[
                                      "text-[11px] font-mono text-zinc-500",
                                    ]
                                      .filter(Boolean)
                                      .join(" ")}
                                  >
                                    {getRarityLabel(cInfo.rarity)}
                                  </span>
                                </div>
                                <span
                                  className={[
                                    "text-xs font-mono text-emerald-400",
                                  ]
                                    .filter(Boolean)
                                    .join(" ")}
                                >
                                  Pasang
                                </span>
                              </button>
                            </>
                          );
                        })()}
                      </Fragment>
                    ),
                  )
                ) : (
                  <>
                    <div
                      className={["py-6 text-center text-zinc-500 text-xs"]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      Tidak ada barang di tas yang cocok untuk slot{" "}
                      {selectedSlotForEquip}.
                    </div>
                  </>
                )}
              </div>

              {getEquippedItem(selectedSlotForEquip) ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      onUnequipItem(selectedSlotForEquip);
                      setSelectedSlotForEquip(null);
                    }}
                    className={[
                      "w-full pt-3 border-t border-zinc-800 text-red-400 hover:text-red-300 font-mono text-xs text-left transition-colors",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    Lepas Perlengkapan Saat Ini
                  </button>
                </>
              ) : (
                <></>
              )}
            </div>
          </div>
        </>
      ) : (
        <></>
      )}

      {showAddModal ? (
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
                "bg-zinc-950 border border-zinc-800 max-w-sm w-full p-5 space-y-4",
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
                    "text-xs font-semibold text-zinc-100 uppercase font-mono tracking-wider",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  Tambah Barang ke Tas
                </h4>
                <button
                  type="button"
                  onClick={() => {
                    setShowAddModal(false);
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
                <div>
                  <label
                    className={["text-[11px] text-zinc-400 block mb-1"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    Nama Barang
                  </label>
                  <input
                    value={newItemNameControl}
                    onChange={(event) =>
                      setNewItemNameControl(event.target.value)
                    }
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        onAddNewItem();
                      }
                    }}
                    type="text"
                    placeholder="Contoh: Ramuan Penyembuh, Belati Baja..."
                    className={[
                      "w-full bg-zinc-900/50 border-b border-zinc-700 px-2.5 py-1.5 text-sm text-zinc-100 focus:outline-none focus:border-emerald-500",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  />
                </div>

                <div>
                  <span
                    className={[
                      "text-[10px] font-mono uppercase tracking-wider text-zinc-500 block mb-1.5",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    Contoh Cepat
                  </span>
                  <div
                    className={["flex flex-wrap gap-1.5 font-mono text-[11px]"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setNewItemNameControl("Ramuan Penyembuh");
                      }}
                      className={[
                        "px-2 py-1 border border-zinc-800 hover:border-emerald-500/50 text-zinc-300 transition-colors",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      Ramuan Penyembuh
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setNewItemNameControl("Ramuan Mana");
                      }}
                      className={[
                        "px-2 py-1 border border-zinc-800 hover:border-emerald-500/50 text-zinc-300 transition-colors",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      Ramuan Mana
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setNewItemNameControl("Zirah Rantai Besi");
                      }}
                      className={[
                        "px-2 py-1 border border-zinc-800 hover:border-emerald-500/50 text-zinc-300 transition-colors",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      Zirah Rantai Besi
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setNewItemNameControl("Cincin Pelindung Kuno");
                      }}
                      className={[
                        "px-2 py-1 border border-zinc-800 hover:border-emerald-500/50 text-zinc-300 transition-colors",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      Cincin Pelindung Kuno
                    </button>
                  </div>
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
                    setShowAddModal(false);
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
                  disabled={!newItemNameControl?.trim()}
                  onClick={() => {
                    onAddNewItem();
                  }}
                  className={[
                    "px-4 py-1.5 border border-emerald-500/60 hover:bg-emerald-500/10 disabled:opacity-40 text-emerald-300 text-xs font-mono uppercase tracking-wider transition-colors",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  Tambahkan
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
