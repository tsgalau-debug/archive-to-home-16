import { Fragment, useState, useRef, useEffect } from "react";
import { useEngine, useGameState } from "@/game/react";
import { Icon } from "./Icon";
import {
  type CreateStoryPayload,
  type CharacterArchetype,
  type InitialCustomNpcInput,
  type NpcScheduleArchetype,
} from "@/game/game-state.service";
import {
  inferInitialCustomNpcTrust,
  resolveInitialCharacterStats,
} from "@/game/world-genesis";
interface StoryPreset {
  title: string;
  mcName: string;
  mcTitle: string;
  mcPersonality?: string;
  mcBackground?: string;
  mcGoal?: string;
  worldSetting: string;
  locationName: string;
  initialWeapon: string;
  characterArchetype: CharacterArchetype;
  prologuePrompt: string;
  initialNpcs?: InitialCustomNpcInput[];
}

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
      invalid: key === "title" ? value[key].trim().length < 2 : !value[key].trim(),
    }),
    patchValue: (next: Partial<T>) => setValue((v) => ({ ...v, ...next })),
    reset: (next: T) => {
      setValue(next);
      setTouched({});
    },
    getRawValue: () => value,
  };
}

const VALID_ARCHETYPES: ReadonlySet<string> = new Set([
  "resident",
  "companion",
  "guard",
  "merchant",
  "scholar",
  "wanderer",
]);

const VALID_MC_ARCHETYPES: ReadonlySet<string> = new Set([
  "balanced",
  "warrior",
  "diplomat",
  "scout",
  "scholar",
]);

export function StoryManager({ onClose }: { onClose: () => void }) {
  const gameState = useGameState();
  const engine = useEngine();
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );

  const isCreatingNew = useLocalSignal<boolean>(false);
  const isBusy = useLocalSignal<boolean>(false);
  const feedbackMessage = useLocalSignal<string | null>(null);
  const confirmDeleteId = useLocalSignal<string | null>(null);
  const customSectionTab = useLocalSignal<"mc" | "npcs">("mc");
  const customInitialNpcs = useLocalSignal<InitialCustomNpcInput[]>([]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (confirmDeleteId()) {
        confirmDeleteId.set(null);
        return;
      }
      if (isCreatingNew()) {
        isCreatingNew.set(false);
        return;
      }
      onClose?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const presets: StoryPreset[] = [
    {
      title: "Senja di Kediaman Takeshi",
      mcName: "Takeshi",
      mcTitle: "Tuan Rumah Kediaman",
      mcPersonality:
        "Tenang, bijaksana, dan sangat peduli pada keharmonisan rumah",
      mcBackground:
        "Pemilik Kediaman Takeshi di Desa Lembah Sakura yang hidup berdampingan bersama kerabat dekatnya",
      mcGoal:
        "Menjaga kedamaian keseharian di Kediaman Takeshi dan mempererat ikatan keluarga",
      worldSetting: "Desa Lembah Sakura",
      locationName: "Ruang Tamu Kediaman Takeshi",
      initialWeapon: "Kipas Lipat Kayu",
      characterArchetype: "diplomat",
      prologuePrompt:
        "Aku duduk bersantai di ruang tamu bersama Aiko yang sedang menyeduh teh hijau hangat, sementara Hana merapikan gulungan kaligrafi di dekat beranda.",
      initialNpcs: [
        {
          nama: "Aiko",
          peran: "Keluarga & Penghuni Kediaman Takeshi",
          scheduleArchetype: "resident",
          kepribadian: "Lembut, perhatian, dan telaten mengurus kediaman",
          tujuan: "Menjaga kenyamanan Kediaman Takeshi bersama Takeshi",
          aktivitas: "Menyeduh teh hijau hangat di meja rendah ruang tamu.",
          trust: 80,
        },
        {
          nama: "Hana",
          peran: "Sahabat & Penghuni Kediaman Takeshi",
          scheduleArchetype: "resident",
          kepribadian: "Ceria, rapi, dan menyukai seni kaligrafi",
          tujuan: "Merawat koleksi gulungan keluarga dan halaman kediaman",
          aktivitas:
            "Merapikan gulungan kaligrafi di dekat beranda ruang tamu.",
          trust: 75,
        },
      ],
    },
    {
      title: "Petualangan di Desa Yamato",
      mcName: "Kuro",
      mcTitle: "Pengembara Pedang",
      worldSetting: "Dunia Auralis: Desa Yamato",
      locationName: "Desa Yamato",
      initialWeapon: "Pedang Legendaris",
      characterArchetype: "balanced",
      prologuePrompt:
        "Tiba di Desa Yamato setelah perjalanan panjang melintasi lembah kabut. Angin berhembus sejuk membawa aroma rempah pasar desa.",
    },
    {
      title: "Klan Kage Lembah Kabut",
      mcName: "Ren",
      mcTitle: "Shinobi Pengintai",
      worldSetting: "Lembah Kabut Kage",
      locationName: "Puncak Jurang Gagak",
      initialWeapon: "Belati Kembar Chidori",
      characterArchetype: "scout",
      prologuePrompt:
        "Berdiri di dahan pohon cemara kuno mengamati benteng musuh di kejauhan di bawah guyuran hujan gerimis.",
    },
    {
      title: "Penyihir Kristal Auralis",
      mcName: "Elena",
      mcTitle: "Arkana Penjelajah",
      worldSetting: "Kekaisaran Auralis",
      locationName: "Perpustakaan Kuno Ibukota",
      initialWeapon: "Tongkat Kristal Biru",
      characterArchetype: "scholar",
      prologuePrompt:
        "Membuka gulungan naskah sihir kuno yang bersinar di tengah keheningan ruang arkana ibukota.",
    },
    {
      title: "Sang Kurir Distrik Neon",
      mcName: "Kenji",
      mcTitle: "Operatif Jalanan",
      worldSetting: "Kota Cyber Neon-Aura",
      locationName: "Lorong Sektor 7",
      initialWeapon: "Pedang Plasma Termal",
      characterArchetype: "warrior",
      prologuePrompt:
        "Menyalakan motor magi-cyber di bawah guyuran lampu neon gang sempit, bersiap mengantarkan paket rahasia.",
    },
  ];

  const createForm = useLocalForm(
    {
      title: "",
      mcName: "",
      mcTitle: "Pengembara",
      mcPersonality: "",
      mcBackground: "",
      mcGoal: "",
      customInventoryText: "",
      worldSetting: "Dunia Petualangan",
      locationName: "Gerbang Kota",
      initialWeapon: "Pedang Tempa",
      characterArchetype: "balanced",
      prologuePrompt: "",
    },
    (v) =>
      v.title.trim().length >= 2 &&
      ["mcName", "mcTitle", "worldSetting", "locationName"].every(
        (k) => !!v[k as keyof typeof v].trim(),
      ),
  );

  const draftNpcForm = useLocalForm({
    nama: "",
    peran: "",
    scheduleArchetype: "resident",
    kepribadian: "",
    aktivitas: "",
    trustMode: "auto",
  });

  function getPreviewStats(): Record<string, number> {
    const raw = createForm.value;
    return resolveInitialCharacterStats(
      (raw.characterArchetype as CharacterArchetype) || "balanced",
      raw.mcTitle || "Pengembara",
    );
  }

  function openCreateModal() {
    createForm.reset({
      title: "",
      mcName: "",
      mcTitle: "Pengembara",
      mcPersonality: "",
      mcBackground: "",
      mcGoal: "",
      customInventoryText: "",
      worldSetting: "Dunia Petualangan",
      locationName: "Gerbang Kota",
      initialWeapon: "Pedang Tempa",
      characterArchetype: "balanced",
      prologuePrompt: "",
    });
    customInitialNpcs.set([]);
    draftNpcForm.reset({
      nama: "",
      peran: "",
      scheduleArchetype: "resident",
      kepribadian: "",
      aktivitas: "",
      trustMode: "auto",
    });
    customSectionTab.set("mc");
    setJsonMsg(null);
    confirmDeleteId.set(null);
    isCreatingNew.set(true);
  }

  const jsonFileRef = useRef<HTMLInputElement>(null);
  const [jsonMsg, setJsonMsg] = useState<string | null>(null);

  function downloadJsonTemplate() {
    const template = {
      ...createForm.value,
      title: createForm.value.title || "Judul Cerita",
      mcName: createForm.value.mcName || "Nama Tokoh Utama",
      initialNpcs: customInitialNpcs().length
        ? customInitialNpcs()
        : [
            {
              nama: "Nama NPC",
              peran: "Peran",
              scheduleArchetype: "resident",
              kepribadian: "Kepribadian",
              deskripsiFisik: "Tinggi, rambut hitam panjang, mata cokelat, memakai kimono biru",
              aktivitas: "Aktivitas",
              trust: 35,
            },
          ],
    };
    const blob = new Blob([JSON.stringify(template, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "template-cerita.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  async function onJsonFile(file: File) {
    try {
      if (file.size > 2 * 1024 * 1024) {
        setJsonMsg("Ukuran file terlalu besar (maksimal 2 MB).");
        return;
      }
      const data = JSON.parse(await file.text()) as Record<string, unknown>;
      if (!data || typeof data !== "object" || Array.isArray(data)) {
        throw new Error("Invalid root object");
      }
      const keys = Object.keys(createForm.value) as (keyof typeof createForm.value)[];
      const patch: Record<string, string> = {};
      for (const k of keys) {
        const val = data[k];
        if (typeof val === "string" || typeof val === "number" || typeof val === "boolean") {
          patch[k] = String(val);
        }
      }
      if (
        patch["characterArchetype"] !== undefined &&
        !VALID_MC_ARCHETYPES.has(patch["characterArchetype"])
      ) {
        patch["characterArchetype"] = "balanced";
      }
      if (Array.isArray(data["customInventory"])) {
        const items = data["customInventory"]
          .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
          .map((item) => item.trim());
        patch["customInventoryText"] = items.join(", ");
      }
      createForm.patchValue(patch);
      const initialNpcs = data["initialNpcs"];
      if (Array.isArray(initialNpcs)) {
        const sanitizedNpcs: InitialCustomNpcInput[] = [];
        for (const rawNpc of initialNpcs.slice(0, 24)) {
          if (!rawNpc || typeof rawNpc !== "object" || Array.isArray(rawNpc)) continue;
          const n = rawNpc as Record<string, unknown>;
          const rawName = n["nama"];
          if (typeof rawName !== "string" || !rawName.trim()) continue;
          const hasTrustField =
            n["trust"] !== undefined &&
            n["trust"] !== null &&
            String(n["trust"]).trim() !== "";
          const rawTrust = hasTrustField ? Number(n["trust"]) : Number.NaN;
          const safeTrust = Number.isFinite(rawTrust)
            ? Math.max(0, Math.min(100, Math.round(rawTrust)))
            : undefined;
          const rawArch = n["scheduleArchetype"];
          const arch = typeof rawArch === "string" && VALID_ARCHETYPES.has(rawArch)
            ? (rawArch as NpcScheduleArchetype)
            : "resident";
          const rawPeran = n["peran"];
          const rawKepribadian = n["kepribadian"];
          const rawFisik = n["deskripsiFisik"];
          const rawTujuan = n["tujuan"];
          const rawAktivitas = n["aktivitas"];
          sanitizedNpcs.push({
            nama: rawName.trim(),
            peran: typeof rawPeran === "string" && rawPeran.trim() ? rawPeran.trim() : undefined,
            scheduleArchetype: arch,
            kepribadian: typeof rawKepribadian === "string" && rawKepribadian.trim() ? rawKepribadian.trim() : undefined,
            deskripsiFisik: typeof rawFisik === "string" && rawFisik.trim() ? rawFisik.trim() : undefined,
            tujuan: typeof rawTujuan === "string" && rawTujuan.trim() ? rawTujuan.trim() : undefined,
            aktivitas: typeof rawAktivitas === "string" && rawAktivitas.trim() ? rawAktivitas.trim() : undefined,
            ...(safeTrust !== undefined ? { trust: safeTrust } : {}),
          });
        }
        customInitialNpcs.set(sanitizedNpcs);
      }
      setJsonMsg(`Berhasil memuat "${file.name}".`);
    } catch {
      setJsonMsg("File JSON tidak valid.");
    }
  }

  function applyPreset(preset: StoryPreset) {
    createForm.patchValue({
      title: preset.title,
      mcName: preset.mcName,
      mcTitle: preset.mcTitle,
      mcPersonality: preset.mcPersonality || "",
      mcBackground: preset.mcBackground || "",
      mcGoal: preset.mcGoal || "",
      customInventoryText: "",
      worldSetting: preset.worldSetting,
      locationName: preset.locationName,
      initialWeapon: preset.initialWeapon,
      characterArchetype: preset.characterArchetype,
      prologuePrompt: preset.prologuePrompt,
    });
    customInitialNpcs.set(preset.initialNpcs ? [...preset.initialNpcs] : []);
  }

  function addDraftInitialNpc() {
    const val = draftNpcForm.getRawValue();
    const nama = val.nama.trim();
    if (!nama) return;
    const parsedExplicitTrust =
      val.trustMode && val.trustMode !== "auto"
        ? Number(val.trustMode)
        : Number.NaN;
    const explicitTrust = Number.isFinite(parsedExplicitTrust)
      ? Math.max(0, Math.min(100, Math.round(parsedExplicitTrust)))
      : undefined;

    const newNpc: InitialCustomNpcInput = {
      nama,
      peran: val.peran.trim() || undefined,
      scheduleArchetype: val.scheduleArchetype as NpcScheduleArchetype,
      kepribadian: val.kepribadian.trim() || undefined,
      aktivitas: val.aktivitas.trim() || undefined,
      ...(explicitTrust !== undefined ? { trust: explicitTrust } : {}),
    };
    const existing = customInitialNpcs().filter(
      (n) => n.nama.toLowerCase() !== nama.toLowerCase(),
    );
    customInitialNpcs.set([...existing, newNpc]);
    draftNpcForm.reset({
      nama: "",
      peran: "",
      scheduleArchetype: "resident",
      kepribadian: "",
      aktivitas: "",
      trustMode: "auto",
    });
  }

  function resolveDraftNpcTrustPreview(npc: InitialCustomNpcInput): {
    score: number;
    tier: string;
  } {
    const form = createForm.value;
    const score = inferInitialCustomNpcTrust({
      explicitTrust: npc.trust,
      npcName: npc.nama,
      peran: npc.peran,
      kepribadian: npc.kepribadian,
      tujuan: npc.tujuan,
      aktivitas: npc.aktivitas,
      lokasi: npc.lokasi,
      mcLocation: form.locationName,
      mcName: form.mcName,
      mcBackground: form.mcBackground,
      worldSetting: form.worldSetting,
      prologuePrompt: form.prologuePrompt,
      scheduleArchetype: npc.scheduleArchetype,
    });
    const tier =
      score >= 80
        ? "Sekutu Erat"
        : score >= 60
          ? "Sahabat"
          : score >= 40
            ? "Kenalan"
            : score >= 30
              ? "Asing"
              : score >= 15
                ? "Waspada"
                : "Bermusuhan";
    return { score, tier };
  }

  function removeDraftInitialNpc(index: number) {
    const next = [...customInitialNpcs()];
    next.splice(index, 1);
    customInitialNpcs.set(next);
  }

  async function onCreateStorySubmit() {
    if (createForm.invalid || isBusy() || engine.isProcessing()) return;

    isBusy.set(true);
    try {
      const raw = createForm.value;
      const customInventory = (raw.customInventoryText || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

      const payload: CreateStoryPayload = {
        title: raw.title.trim() || "Kisah Baru",
        mcName: raw.mcName.trim() || "Protagonis",
        mcTitle: raw.mcTitle.trim() || "Pengembara",
        mcPersonality: raw.mcPersonality?.trim() || undefined,
        mcBackground: raw.mcBackground?.trim() || undefined,
        mcGoal: raw.mcGoal?.trim() || undefined,
        customInventory:
          customInventory.length > 0 ? customInventory : undefined,
        initialNpcs:
          customInitialNpcs().length > 0 ? customInitialNpcs() : undefined,
        worldSetting: raw.worldSetting.trim() || "Dunia Petualangan",
        locationName: raw.locationName.trim() || "Gerbang Kota",
        initialWeapon: raw.initialWeapon.trim() || "Pedang Tempa",
        characterArchetype:
          (raw.characterArchetype as CharacterArchetype) || "balanced",
        prologuePrompt: raw.prologuePrompt.trim() || "",
      };

      await gameState.createNewStory(payload);
      feedbackMessage.set(
        `Kisah baru "${payload.title}" berhasil dibuat dan diaktifkan!`,
      );
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        onClose();
      }, 600);
    } catch (err) {
      console.error("Gagal membuat cerita baru:", err);
    } finally {
      isBusy.set(false);
    }
  }

  async function onSwitchStory(storyId: string) {
    if (isBusy() || engine.isProcessing()) return;
    isBusy.set(true);
    try {
      const ok = await gameState.switchStory(storyId);
      if (ok) {
        feedbackMessage.set("Berhasil beralih cerita.");
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => {
          onClose();
        }, 400);
      }
    } finally {
      isBusy.set(false);
    }
  }

  function onContinueCurrent() {
    gameState.activeTab.set("story");
    onClose();
  }

  async function onDuplicateStory(storyId: string) {
    if (isBusy() || engine.isProcessing()) return;
    isBusy.set(true);
    try {
      await gameState.duplicateStory(storyId);
      feedbackMessage.set("Cabang timeline baru berhasil dibuat!");
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        onClose();
      }, 500);
    } catch (err) {
      console.error("Gagal menduplikasi cerita:", err);
    } finally {
      isBusy.set(false);
    }
  }

  async function onResetCurrentStory() {
    if (isBusy() || engine.isProcessing()) return;
    isBusy.set(true);
    try {
      await gameState.resetCurrentStory();
      feedbackMessage.set("Kisah berhasil di-reset ke kondisi awal.");
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        onClose();
      }, 500);
    } finally {
      isBusy.set(false);
    }
  }

  async function onDeleteStory(storyId: string) {
    if (isBusy() || engine.isProcessing()) return;
    isBusy.set(true);
    try {
      const deleted = await gameState.deleteStory(storyId);
      confirmDeleteId.set(null);
      feedbackMessage.set(
        deleted ? "Cerita berhasil dihapus." : "Gagal menghapus cerita.",
      );
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        feedbackMessage.set(null);
      }, 2000);
    } finally {
      isBusy.set(false);
    }
  }

  function formatLastPlayed(timestamp?: number): string {
    if (!timestamp) return "Baru saja";
    const diff = Date.now() - timestamp;
    if (diff < 60000) return "Baru saja";
    if (diff < 3600000) return `${Math.floor(diff / 60000)} menit lalu`;
    if (diff < 86400000) return `${Math.floor(diff / 3600000)} jam lalu`;
    return `${Math.floor(diff / 86400000)} hari lalu`;
  }

  return (
    <>
      <div
        className={[
          "fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200",
        ]
          .filter(Boolean)
          .join(" ")}
      >
        <div
          className={[
            "w-full max-w-4xl max-h-[90vh] bg-zinc-950 border border-zinc-800 rounded-sm shadow-2xl flex flex-col overflow-hidden",
          ]
            .filter(Boolean)
            .join(" ")}
        >
          <div
            className={[
              "px-5 py-3.5 border-b border-zinc-800 flex items-center justify-between gap-3 bg-zinc-900/50 shrink-0",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            <div
              className={["flex items-center gap-3 min-w-0"].filter(Boolean).join(" ")}
            >
              <div
                className={[
                  "w-8 h-8 rounded-sm bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                <Icon
                  name="auto_stories"
                  className={["text-[18px] w-[18px] h-[18px]"]
                    .filter(Boolean)
                    .join(" ")}
                />
              </div>
              <div className="min-w-0">
                <h2
                  className={[
                    "text-sm sm:text-base font-semibold text-zinc-100 leading-snug",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  Daftar Cerita &amp; Studio Kustomisasi
                </h2>
                <p
                  className={["text-xs text-zinc-400 truncate sm:whitespace-normal"]
                    .filter(Boolean)
                    .join(" ")}
                >
                  Pilih cerita yang sedang berjalan atau rancang cerita kustom
                  lengkap dengan detail MC &amp; NPC awal.
                </p>
              </div>
            </div>

            <div
              className={["flex items-center gap-2 shrink-0"].filter(Boolean).join(" ")}
            >
              {!isCreatingNew() ? (
                <>
                  <button
                    id="btn-open-create-story"
                    type="button"
                    onClick={(event) => {
                      openCreateModal();
                    }}
                    className={[
                      "px-3.5 py-1.5 rounded-sm bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    <Icon
                      name="add"
                      className={["text-[15px] w-[15px] h-[15px]"]
                        .filter(Boolean)
                        .join(" ")}
                    />
                    <span>Cerita Baru</span>
                  </button>
                </>
              ) : null}
              <button
                id="btn-close-story-manager"
                type="button"
                onClick={(event) => {
                  onClose?.();
                }}
                aria-label="Tutup Manajer Cerita"
                className={[
                  "p-1.5 rounded-sm text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                <Icon
                  name="close"
                  className={["text-[18px] w-[18px] h-[18px]"]
                    .filter(Boolean)
                    .join(" ")}
                />
              </button>
            </div>
          </div>

          {feedbackMessage() ? (
            <>
              <div
                className={[
                  "px-5 py-2 bg-emerald-950/40 border-b border-emerald-800/40 text-emerald-400 text-xs flex items-center gap-2 animate-in fade-in",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                <Icon
                  name="check_circle"
                  className={["text-[16px] w-[16px] h-[16px]"]
                    .filter(Boolean)
                    .join(" ")}
                />
                <span>{feedbackMessage()}</span>
              </div>
            </>
          ) : null}

          <div
            className={["flex-1 overflow-y-auto p-5"].filter(Boolean).join(" ")}
          >
            {isCreatingNew() ? (
              <>
                <div className={["space-y-5"].filter(Boolean).join(" ")}>
                  <div
                    className={[
                      "flex items-center justify-between pb-2 border-b border-zinc-800",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    <div>
                      <h3
                        className={["text-sm font-bold text-zinc-100"]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        Studio Konfigurasi Cerita Baru
                      </h3>
                      <p
                        className={["text-xs text-zinc-400"]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        Sesuaikan latar dunia, karakterisasi mendalam protagonis
                        (MC), serta daftar tokoh NPC pendamping awal.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={(event) => {
                        isCreatingNew.set(false);
                      }}
                      className={[
                        "text-xs text-zinc-400 hover:text-zinc-200 flex items-center gap-1 transition-colors",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      <Icon
                        name="arrow_back"
                        className={["text-[14px] w-[14px] h-[14px]"]
                          .filter(Boolean)
                          .join(" ")}
                      />
                      <span>Kembali ke Daftar</span>
                    </button>
                  </div>

                  <div>
                    <label
                      className={[
                        "text-[11px] font-mono uppercase tracking-wider text-zinc-400 font-semibold mb-2 block",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      Template Cepat (Atau Tulis Cerita Kustom Anda Sendiri di
                      Bawah)
                    </label>
                    <div
                      className={["grid grid-cols-2 sm:grid-cols-5 gap-2"]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {presets.map((preset) => (
                        <Fragment key={preset.title}>
                          <button
                            type="button"
                            onClick={(event) => {
                              applyPreset(preset);
                            }}
                            className={[
                              "text-left p-2.5 rounded-sm bg-zinc-900/50 hover:bg-zinc-900 border border-zinc-800 hover:border-emerald-500/40 transition-all text-xs group",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            <div
                              className={[
                                "font-semibold text-zinc-200 group-hover:text-emerald-400 truncate",
                              ]
                                .filter(Boolean)
                                .join(" ")}
                            >
                              {preset.title}
                            </div>
                            <div
                              className={["text-[10px] text-zinc-500 truncate"]
                                .filter(Boolean)
                                .join(" ")}
                            >
                              {preset.mcName} &bull; {preset.mcTitle}
                            </div>
                          </button>
                        </Fragment>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 border-y border-zinc-800 py-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 mr-auto">
                      Template JSON
                    </span>
                    <button
                      type="button"
                      onClick={downloadJsonTemplate}
                      className="text-xs flex items-center gap-1 px-2.5 py-1 rounded-sm border border-zinc-700 text-zinc-300 hover:bg-zinc-800 transition-colors"
                    >
                      <Icon name="download" className="text-[14px] w-[14px] h-[14px]" />
                      <span>Unduh Template</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => jsonFileRef.current?.click()}
                      className="text-xs flex items-center gap-1 px-2.5 py-1 rounded-sm border border-zinc-700 text-zinc-300 hover:bg-zinc-800 transition-colors"
                    >
                      <Icon name="upload" className="text-[14px] w-[14px] h-[14px]" />
                      <span>Unggah JSON</span>
                    </button>
                    <input
                      ref={jsonFileRef}
                      type="file"
                      accept="application/json,.json"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) onJsonFile(f);
                        e.target.value = "";
                      }}
                    />
                    {jsonMsg ? (
                      <p className="w-full text-[11px] text-zinc-400">{jsonMsg}</p>
                    ) : null}
                  </div>

                  <form
                    onSubmit={(event) => {
                      event.preventDefault();
                      onCreateStorySubmit();
                    }}
                    className={["space-y-4"].filter(Boolean).join(" ")}
                  >
                    <div
                      className={["grid grid-cols-1 sm:grid-cols-2 gap-4"]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      <div>
                        <label
                          className={[
                            "text-xs font-semibold text-zinc-300 block mb-1",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          Judul Cerita *
                        </label>
                        <input
                          id="input-story-title"
                          type="text"
                          value={createForm.value.title}
                          onChange={(event) =>
                            createForm.patchValue({ title: event.target.value })
                          }
                          onBlur={() => createForm.touch("title")}
                          placeholder="cth: Senja Tenang di Kediaman Takeshi"
                          className={[
                            "w-full bg-zinc-900 border border-zinc-800 rounded-sm px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-emerald-500",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        />
                        {createForm.get("title")?.touched &&
                        createForm.get("title")?.invalid ? (
                          <>
                            <span
                              className={[
                                "text-[10px] text-rose-400 mt-1 block",
                              ]
                                .filter(Boolean)
                                .join(" ")}
                            >
                              Judul cerita wajib diisi.
                            </span>
                          </>
                        ) : null}
                      </div>

                      <div>
                        <label
                          className={[
                            "text-xs font-semibold text-zinc-300 block mb-1",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          Latar Dunia / Genre Setting *
                        </label>
                        <input
                          id="input-world-setting"
                          type="text"
                          value={createForm.value.worldSetting}
                          onChange={(event) =>
                            createForm.patchValue({
                              worldSetting: event.target.value,
                            })
                          }
                          onBlur={() => createForm.touch("worldSetting")}
                          placeholder="cth: Desa Lembah Sakura / Cyberpunk Neo-Jakarta / Kerajaan Fantasi"
                          className={[
                            "w-full bg-zinc-900 border border-zinc-800 rounded-sm px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-emerald-500",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        />
                      </div>

                      <div>
                        <label
                          className={[
                            "text-xs font-semibold text-zinc-300 block mb-1",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          Nama Protagonis (MC) *
                        </label>
                        <input
                          id="input-mc-name"
                          type="text"
                          value={createForm.value.mcName}
                          onChange={(event) =>
                            createForm.patchValue({
                              mcName: event.target.value,
                            })
                          }
                          onBlur={() => createForm.touch("mcName")}
                          placeholder="cth: Takeshi / Ren / Elena"
                          className={[
                            "w-full bg-zinc-900 border border-zinc-800 rounded-sm px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-emerald-500",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        />
                      </div>

                      <div>
                        <label
                          className={[
                            "text-xs font-semibold text-zinc-300 block mb-1",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          Gelar / Peran MC *
                        </label>
                        <input
                          id="input-mc-title"
                          type="text"
                          value={createForm.value.mcTitle}
                          onChange={(event) =>
                            createForm.patchValue({
                              mcTitle: event.target.value,
                            })
                          }
                          onBlur={() => createForm.touch("mcTitle")}
                          placeholder="cth: Tuan Rumah / Detektif Swasta / Pengembara Pedang"
                          className={[
                            "w-full bg-zinc-900 border border-zinc-800 rounded-sm px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-emerald-500",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        />
                      </div>

                      <div>
                        <label
                          className={[
                            "text-xs font-semibold text-zinc-300 block mb-1",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          Lokasi Awal Cerita *
                        </label>
                        <input
                          id="input-location-name"
                          type="text"
                          value={createForm.value.locationName}
                          onChange={(event) =>
                            createForm.patchValue({
                              locationName: event.target.value,
                            })
                          }
                          onBlur={() => createForm.touch("locationName")}
                          placeholder="cth: Ruang Tamu Kediaman Takeshi / Pelabuhan Kabut"
                          className={[
                            "w-full bg-zinc-900 border border-zinc-800 rounded-sm px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-emerald-500",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        />
                      </div>

                      <div>
                        <label
                          className={[
                            "text-xs font-semibold text-zinc-300 block mb-1",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          Senjata / Benda Pegangan Utama
                        </label>
                        <input
                          id="input-initial-weapon"
                          type="text"
                          value={createForm.value.initialWeapon}
                          onChange={(event) =>
                            createForm.patchValue({
                              initialWeapon: event.target.value,
                            })
                          }
                          onBlur={() => createForm.touch("initialWeapon")}
                          placeholder="cth: Kipas Lipat Kayu / Katana Warisan / Buku Catatan"
                          className={[
                            "w-full bg-zinc-900 border border-zinc-800 rounded-sm px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-emerald-500",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        />
                      </div>
                    </div>

                    <div
                      className={[
                        "grid grid-cols-1 sm:grid-cols-2 gap-4 items-end",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      <div>
                        <label
                          className={[
                            "text-xs font-semibold text-zinc-300 block mb-1",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          Spesialisasi Atribut Karakter
                        </label>
                        <div className="relative">
                          <select
                            id="input-mc-archetype"
                            value={createForm.value.characterArchetype}
                            onChange={(event) =>
                              createForm.patchValue({
                                characterArchetype: event.target.value,
                              })
                            }
                            onBlur={() => createForm.touch("characterArchetype")}
                            className={[
                              "w-full bg-zinc-900 border border-zinc-800 rounded-sm pl-3 pr-9 py-2 text-xs text-zinc-100 focus:outline-none focus:border-emerald-500 appearance-none cursor-pointer",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            <option value="balanced">Seimbang (Serbabisa)</option>
                            <option value="warrior">
                              Petarung / Pendekar (STR & HP Tinggi)
                            </option>
                            <option value="diplomat">
                              Diplomat / Tuan Rumah (CHA & Negosiasi)
                            </option>
                            <option value="scout">
                              Pengintai / Agen (AGI & Taktik)
                            </option>
                            <option value="scholar">
                              Cendekiawan / Peneliti (SP & Fokus Tinggi)
                            </option>
                          </select>
                          <Icon
                            name="expand_more"
                            className="text-[16px] w-[16px] h-[16px] text-zinc-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2"
                          />
                        </div>
                      </div>

                      <div
                        className={[
                          "bg-zinc-900/50 border border-zinc-800 rounded-sm px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        <span
                          className={["text-emerald-400"]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          HP {getPreviewStats()["hp"]}
                        </span>
                        <span
                          className={["text-sky-400"].filter(Boolean).join(" ")}
                        >
                          SP {getPreviewStats()["sp"]}
                        </span>
                        <span
                          className={["text-zinc-300"]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          STR {getPreviewStats()["strength"]}
                        </span>
                        <span
                          className={["text-zinc-300"]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          CHA {getPreviewStats()["charisma"]}
                        </span>
                        <span
                          className={["text-zinc-300"]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          STA {getPreviewStats()["stamina"]}
                        </span>
                        <span
                          className={["text-zinc-300"]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          AGI {getPreviewStats()["agility"]}
                        </span>
                      </div>
                    </div>

                    <div
                      className={[
                        "border border-zinc-800 rounded-sm overflow-hidden bg-zinc-900/20",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      <div
                        className={[
                          "px-3.5 py-2.5 bg-zinc-900/70 border-b border-zinc-800/80 flex flex-wrap items-center justify-between gap-2",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        <div
                          className={["flex items-center gap-4 text-xs"]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          <button
                            type="button"
                            onClick={(event) => {
                              customSectionTab.set("mc");
                            }}
                            className={[
                              "flex items-center gap-1.5 transition-colors",
                              customSectionTab() === "mc"
                                ? "text-emerald-400"
                                : "",
                              customSectionTab() === "mc"
                                ? "font-semibold"
                                : "",
                              customSectionTab() !== "mc"
                                ? "text-zinc-400"
                                : "",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            <Icon
                              name="badge"
                              className={["text-[15px] w-[15px] h-[15px]"]
                                .filter(Boolean)
                                .join(" ")}
                            />
                            <span>Detail Karakter Utama (MC)</span>
                          </button>
                          <span
                            aria-hidden="true"
                            className={["text-zinc-700"]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            |
                          </span>
                          <button
                            type="button"
                            onClick={(event) => {
                              customSectionTab.set("npcs");
                            }}
                            className={[
                              "flex items-center gap-1.5 transition-colors",
                              customSectionTab() === "npcs"
                                ? "text-emerald-400"
                                : "",
                              customSectionTab() === "npcs"
                                ? "font-semibold"
                                : "",
                              customSectionTab() !== "npcs"
                                ? "text-zinc-400"
                                : "",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            <Icon
                              name="groups"
                              className={["text-[15px] w-[15px] h-[15px]"]
                                .filter(Boolean)
                                .join(" ")}
                            />
                            <span>
                              Tokoh NPC Custom Awal (
                              {customInitialNpcs().length})
                            </span>
                          </button>
                        </div>
                        <span
                          className={["text-[10px] font-mono text-zinc-500"]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          Mendukung Kustomisasi Penuh
                        </span>
                      </div>

                      {customSectionTab() === "mc" ? (
                        <>
                          <div
                            className={[
                              "p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-3",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            <div>
                              <label
                                className={[
                                  "text-[11px] text-zinc-400 block mb-1",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                Kepribadian & Pembawaan MC
                              </label>
                              <input
                                type="text"
                                value={createForm.value.mcPersonality}
                                onChange={(event) =>
                                  createForm.patchValue({
                                    mcPersonality: event.target.value,
                                  })
                                }
                                onBlur={() => createForm.touch("mcPersonality")}
                                placeholder="cth: Tenang, hangat, namun tegas melindungi keluarga"
                                className={[
                                  "w-full bg-zinc-950 border border-zinc-800 rounded-sm px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-emerald-500",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                              />
                            </div>
                            <div>
                              <label
                                className={[
                                  "text-[11px] text-zinc-400 block mb-1",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                Tujuan / Motivasi Utama MC
                              </label>
                              <input
                                type="text"
                                value={createForm.value.mcGoal}
                                onChange={(event) =>
                                  createForm.patchValue({
                                    mcGoal: event.target.value,
                                  })
                                }
                                onBlur={() => createForm.touch("mcGoal")}
                                placeholder="cth: Menjaga ketenangan kediaman & menguak misteri masa lalu"
                                className={[
                                  "w-full bg-zinc-950 border border-zinc-800 rounded-sm px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-emerald-500",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                              />
                            </div>
                            <div>
                              <label
                                className={[
                                  "text-[11px] text-zinc-400 block mb-1",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                Latar Belakang Singkat MC
                              </label>
                              <input
                                type="text"
                                value={createForm.value.mcBackground}
                                onChange={(event) =>
                                  createForm.patchValue({
                                    mcBackground: event.target.value,
                                  })
                                }
                                onBlur={() => createForm.touch("mcBackground")}
                                placeholder="cth: Mantan pengelana yang kini menetap bersama kerabatnya"
                                className={[
                                  "w-full bg-zinc-950 border border-zinc-800 rounded-sm px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-emerald-500",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                              />
                            </div>
                            <div>
                              <label
                                className={[
                                  "text-[11px] text-zinc-400 block mb-1",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                Barang Bawaan Awal Tambahan (Pisahkan Koma)
                              </label>
                              <input
                                type="text"
                                value={createForm.value.customInventoryText}
                                onChange={(event) =>
                                  createForm.patchValue({
                                    customInventoryText: event.target.value,
                                  })
                                }
                                onBlur={() =>
                                  createForm.touch("customInventoryText")
                                }
                                placeholder="cth: Kunci Kediaman, Gulungan Kaligrafi, Cincin Pusaka"
                                className={[
                                  "w-full bg-zinc-950 border border-zinc-800 rounded-sm px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-emerald-500",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                              />
                            </div>
                          </div>
                        </>
                      ) : (
                        <>
                          <div
                            className={["p-3.5 space-y-3"]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            <div
                              className={[
                                "flex items-center justify-between text-xs",
                              ]
                                .filter(Boolean)
                                .join(" ")}
                            >
                              <p
                                className={["text-[11px] text-zinc-400"]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                Tambahkan tokoh NPC custom yang langsung hadir
                                sejak Giliran 0 (selain yang otomatis diekstrak
                                dari teks prolog).
                              </p>
                            </div>

                            <div
                              className={[
                                "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 bg-zinc-950/80 p-2.5 rounded-sm border border-zinc-800/80",
                              ]
                                .filter(Boolean)
                                .join(" ")}
                            >
                              <input
                                type="text"
                                aria-label="Nama NPC Awal"
                                value={draftNpcForm.value.nama}
                                onChange={(event) =>
                                  draftNpcForm.patchValue({
                                    nama: event.target.value,
                                  })
                                }
                                onBlur={() => draftNpcForm.touch("nama")}
                                placeholder="Nama NPC (cth: Lyra)"
                                className={[
                                  "bg-zinc-900 border border-zinc-800 rounded-sm px-2 py-1 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-emerald-500",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                              />
                              <input
                                type="text"
                                aria-label="Peran NPC Awal"
                                value={draftNpcForm.value.peran}
                                onChange={(event) =>
                                  draftNpcForm.patchValue({
                                    peran: event.target.value,
                                  })
                                }
                                onBlur={() => draftNpcForm.touch("peran")}
                                placeholder="Peran (opsional, cth: Penjaga / Adik)"
                                className={[
                                  "bg-zinc-900 border border-zinc-800 rounded-sm px-2 py-1 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-emerald-500",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                              />
                              <div className="relative">
                                <select
                                  aria-label="Jadwal NPC Awal"
                                  value={draftNpcForm.value.scheduleArchetype}
                                  onChange={(event) =>
                                    draftNpcForm.patchValue({
                                      scheduleArchetype: event.target.value,
                                    })
                                  }
                                  onBlur={() =>
                                    draftNpcForm.touch("scheduleArchetype")
                                  }
                                  className={[
                                    "w-full bg-zinc-900 border border-zinc-800 rounded-sm pl-2 pr-7 py-1 text-xs text-zinc-100 focus:outline-none focus:border-emerald-500 appearance-none cursor-pointer",
                                  ]
                                    .filter(Boolean)
                                    .join(" ")}
                                >
                                  <option value="resident">
                                    Penghuni Wilayah
                                  </option>
                                  <option value="companion">
                                    Rekan Seperjalanan
                                  </option>
                                  <option value="scholar">Cendekiawan</option>
                                  <option value="merchant">Pedagang</option>
                                  <option value="guard">Penjaga</option>
                                  <option value="wanderer">Pengelana</option>
                                </select>
                                <Icon
                                  name="expand_more"
                                  className="text-[14px] w-[14px] h-[14px] text-zinc-400 pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2"
                                />
                              </div>
                              <input
                                type="text"
                                aria-label="Kepribadian NPC Awal"
                                value={draftNpcForm.value.kepribadian}
                                onChange={(event) =>
                                  draftNpcForm.patchValue({
                                    kepribadian: event.target.value,
                                  })
                                }
                                onBlur={() => draftNpcForm.touch("kepribadian")}
                                placeholder="Sifat (opsional, cth: Tenang & teliti)"
                                className={[
                                  "bg-zinc-900 border border-zinc-800 rounded px-2 py-1 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-emerald-500",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                              />
                              <input
                                type="text"
                                aria-label="Aktivitas NPC Awal"
                                value={draftNpcForm.value.aktivitas}
                                onChange={(event) =>
                                  draftNpcForm.patchValue({
                                    aktivitas: event.target.value,
                                  })
                                }
                                onBlur={() => draftNpcForm.touch("aktivitas")}
                                placeholder="Aktivitas awal (opsional)"
                                className={[
                                  "bg-zinc-900 border border-zinc-800 rounded px-2 py-1 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-emerald-500",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                              />
                              <div className="relative">
                                <select
                                  aria-label="Relasi Awal NPC"
                                  value={draftNpcForm.value.trustMode}
                                  onChange={(event) =>
                                    draftNpcForm.patchValue({
                                      trustMode: event.target.value,
                                    })
                                  }
                                  className={[
                                    "w-full bg-zinc-900 border border-zinc-800 rounded-sm pl-2 pr-7 py-1 text-xs text-zinc-100 focus:outline-none focus:border-emerald-500 appearance-none cursor-pointer",
                                  ]
                                    .filter(Boolean)
                                    .join(" ")}
                                >
                                  <option value="auto">
                                    Otomatis (Asing 35)
                                  </option>
                                  <option value="35">
                                    Asing / Belum Kenal (35)
                                  </option>
                                  <option value="50">Kenalan (50)</option>
                                  <option value="70">Sahabat / Dekat (70)</option>
                                  <option value="85">Keluarga / Sekutu (85)</option>
                                  <option value="20">Waspada / Rival (20)</option>
                                </select>
                                <Icon
                                  name="expand_more"
                                  className="text-[14px] w-[14px] h-[14px] text-zinc-400 pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2"
                                />
                              </div>
                              <div className="col-span-full flex justify-end">
                                <button
                                  type="button"
                                  onClick={() => {
                                    addDraftInitialNpc();
                                  }}
                                  className={[
                                    "px-3 py-1 bg-emerald-600/90 hover:bg-emerald-500 text-zinc-950 font-semibold text-xs rounded flex items-center justify-center gap-1 transition-colors",
                                  ]
                                    .filter(Boolean)
                                    .join(" ")}
                                >
                                  <Icon
                                    name="person_add"
                                    className={["text-[14px] w-[14px] h-[14px]"]
                                      .filter(Boolean)
                                      .join(" ")}
                                  />
                                  <span>Tambah NPC</span>
                                </button>
                              </div>
                            </div>

                            {customInitialNpcs().length > 0 ? (
                              <>
                                <div
                                  className={[
                                    "divide-y divide-zinc-800/70 border border-zinc-800/70 rounded-lg bg-zinc-950/50",
                                  ]
                                    .filter(Boolean)
                                    .join(" ")}
                                >
                                  {customInitialNpcs().map((npc, idx) => {
                                    const trustInfo =
                                      resolveDraftNpcTrustPreview(npc);
                                    return (
                                      <Fragment key={`${npc.nama}-${idx}`}>
                                        <div
                                          className={[
                                            "px-3 py-2 flex items-center justify-between gap-2 text-xs",
                                          ]
                                            .filter(Boolean)
                                            .join(" ")}
                                        >
                                          <div
                                            className={["min-w-0 flex-1"]
                                              .filter(Boolean)
                                              .join(" ")}
                                          >
                                            <span
                                              className={[
                                                "font-semibold text-zinc-100",
                                              ]
                                                .filter(Boolean)
                                                .join(" ")}
                                            >
                                              {npc.nama}
                                            </span>
                                            <span
                                              className={["text-zinc-600 mx-1.5"]
                                                .filter(Boolean)
                                                .join(" ")}
                                            >
                                              ·
                                            </span>
                                            <span
                                              className={[
                                                "text-emerald-400 text-[11px]",
                                              ]
                                                .filter(Boolean)
                                                .join(" ")}
                                            >
                                              {npc.peran || "Tokoh Lokal"}
                                            </span>
                                            <span
                                              className={["text-zinc-600 mx-1.5"]
                                                .filter(Boolean)
                                                .join(" ")}
                                            >
                                              ·
                                            </span>
                                            <span
                                              className={[
                                                "font-mono text-[10px] text-zinc-400",
                                              ]
                                                .filter(Boolean)
                                                .join(" ")}
                                            >
                                              [{npc.scheduleArchetype}]
                                            </span>
                                            <span
                                              className={["text-zinc-600 mx-1.5"]
                                                .filter(Boolean)
                                                .join(" ")}
                                            >
                                              ·
                                            </span>
                                            <span
                                              className={[
                                                "font-mono text-[10px]",
                                                trustInfo.score >= 60
                                                  ? "text-teal-400"
                                                  : trustInfo.score < 30
                                                    ? "text-amber-400"
                                                    : "text-zinc-400",
                                              ]
                                                .filter(Boolean)
                                                .join(" ")}
                                            >
                                              Trust {trustInfo.score} ({trustInfo.tier})
                                            </span>
                                            {npc.kepribadian ? (
                                              <>
                                                <span
                                                  className={[
                                                    "text-zinc-600 mx-1.5",
                                                  ]
                                                    .filter(Boolean)
                                                    .join(" ")}
                                                >
                                                  ·
                                                </span>
                                                <span
                                                  className={[
                                                    "text-zinc-400 text-[11px]",
                                                  ]
                                                    .filter(Boolean)
                                                    .join(" ")}
                                                >
                                                  {npc.kepribadian}
                                                </span>
                                              </>
                                            ) : null}
                                          </div>
                                          <button
                                            type="button"
                                            aria-label={`Hapus ${npc.nama}`}
                                            onClick={() => {
                                              removeDraftInitialNpc(idx);
                                            }}
                                            className={[
                                              "text-zinc-500 hover:text-rose-400 transition-colors p-1",
                                            ]
                                              .filter(Boolean)
                                              .join(" ")}
                                          >
                                            <Icon
                                              name="delete"
                                              className={[
                                                "text-[14px] w-[14px] h-[14px]",
                                              ]
                                                .filter(Boolean)
                                                .join(" ")}
                                            />
                                          </button>
                                        </div>
                                      </Fragment>
                                    );
                                  })}
                                </div>
                              </>
                            ) : null}
                          </div>
                        </>
                      )}
                    </div>

                    <div>
                      <label
                        className={[
                          "text-xs font-semibold text-zinc-300 block mb-1",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        Prolog / Adegan Pertama (Tokoh yang Disebut Otomatis
                        Masuk ke Direktori NPC)
                      </label>
                      <textarea
                        id="input-prologue"
                        rows={3}
                        value={createForm.value.prologuePrompt}
                        onChange={(event) =>
                          createForm.patchValue({
                            prologuePrompt: event.target.value,
                          })
                        }
                        onBlur={() => createForm.touch("prologuePrompt")}
                        placeholder="Tuliskan adegan pembuka... (Contoh: Aku duduk di ruang tamu bersama Aiko yang sedang menyeduh teh hangat, sementara Hana merapikan halaman depan.)"
                        className={[
                          "w-full bg-zinc-900 border border-zinc-800 rounded-sm px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-emerald-500 resize-none",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      ></textarea>
                    </div>

                    <div
                      className={[
                        "flex items-center justify-end gap-3 pt-3 border-t border-zinc-800",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      <button
                        type="button"
                        onClick={(event) => {
                          isCreatingNew.set(false);
                        }}
                        className={[
                          "px-4 py-2 rounded-sm bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-semibold transition-colors",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        Batal
                      </button>
                      <button
                        id="btn-submit-new-story"
                        type="submit"
                        disabled={createForm.invalid || isBusy()}
                        className={[
                          "px-5 py-2 rounded-sm bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold transition-colors flex items-center gap-2",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        <Icon
                          name="play_arrow"
                          className={["text-[16px] w-[16px] h-[16px]"]
                            .filter(Boolean)
                            .join(" ")}
                        />
                        <span>Mulai Cerita Baru</span>
                      </button>
                    </div>
                  </form>
                </div>
              </>
            ) : (
              <>
                <div
                  className={[
                    gameState.availableStories().length === 1
                      ? "grid grid-cols-1 max-w-2xl"
                      : "grid grid-cols-1 md:grid-cols-2 gap-3.5",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {gameState.availableStories().map((story) => (
                    <Fragment key={story.id}>
                      <div
                        className={[
                          "bg-zinc-900/40 border border-zinc-800 rounded-sm p-4 flex flex-col justify-between transition-colors hover:border-zinc-700 relative group",
                          story.id === gameState.activeStoryId()
                            ? "border-emerald-500/80 bg-emerald-950/15"
                            : "",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        <div>
                          <div
                            className={[
                              "flex items-start justify-between gap-2 mb-2",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            <div
                              className={["flex items-baseline gap-2 flex-wrap min-w-0"]
                                .filter(Boolean)
                                .join(" ")}
                            >
                              <h4
                                className={[
                                  "text-sm font-semibold text-zinc-100 group-hover:text-emerald-400 transition-colors",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                {story.title}
                              </h4>
                              {story.id === gameState.activeStoryId() ? (
                                <>
                                  <span
                                    aria-hidden="true"
                                    className="text-zinc-600 text-xs"
                                  >
                                    ·
                                  </span>
                                  <span
                                    className={[
                                      "text-[10px] font-mono font-semibold uppercase tracking-wider text-emerald-400",
                                    ]
                                      .filter(Boolean)
                                      .join(" ")}
                                  >
                                    Aktif
                                  </span>
                                </>
                              ) : null}
                            </div>

                            <span
                              className={[
                                "text-[11px] font-mono text-zinc-400 tabular-nums shrink-0",
                              ]
                                .filter(Boolean)
                                .join(" ")}
                            >
                              {story.turnCount || 0} Giliran
                            </span>
                          </div>

                          <div
                            className={[
                              "grid grid-cols-2 gap-2 text-xs py-2 my-2 border-y border-zinc-800/60 font-sans",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            <div>
                              <span
                                className={[
                                  "text-[9px] font-mono uppercase tracking-wider text-zinc-500 block",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                Protagonis
                              </span>
                              <span
                                className={["text-zinc-200 font-semibold"]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                {story.mcName}
                              </span>
                              <span
                                className={["text-zinc-500 text-[11px] block"]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                ({story.mcTitle || "Pengembara"})
                              </span>
                            </div>
                            <div>
                              <span
                                className={[
                                  "text-[9px] font-mono uppercase tracking-wider text-zinc-500 block",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                Dunia & Lokasi
                              </span>
                              <span
                                className={[
                                  "text-zinc-200 font-semibold truncate block",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                {story.locationName}
                              </span>
                              <span
                                className={[
                                  "text-zinc-500 text-[11px] truncate block",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                {story.worldSetting}
                              </span>
                            </div>
                          </div>

                          {story.summary ? (
                            <>
                              <p
                                className={[
                                  "text-xs text-zinc-400 line-clamp-2 italic font-serif mb-3",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                "{story.summary}"
                              </p>
                            </>
                          ) : null}
                        </div>

                        <div
                          className={[
                            "flex flex-col gap-2 pt-2 border-t border-zinc-800/50 mt-2",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          {confirmDeleteId() === story.id ? (
                            <div
                              role="alertdialog"
                              aria-label={`Konfirmasi hapus ${story.title}`}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-red-900/60 bg-red-950/25 px-3 py-2 text-xs"
                            >
                              <span className="text-red-200 font-medium truncate max-w-full">
                                Hapus permanen &ldquo;{story.title}&rdquo;?
                              </span>
                              <div className="flex items-center gap-1.5 ml-auto">
                                <button
                                  type="button"
                                  onClick={() => confirmDeleteId.set(null)}
                                  disabled={isBusy()}
                                  className="px-2.5 py-1 rounded-sm bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium transition-colors"
                                >
                                  Batal
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onDeleteStory(story.id)}
                                  disabled={isBusy() || engine.isProcessing()}
                                  className="px-2.5 py-1 rounded-sm bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
                                >
                                  Hapus Permanen
                                </button>
                              </div>
                            </div>
                          ) : null}

                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={["text-[10px] font-mono text-zinc-500"]
                                .filter(Boolean)
                                .join(" ")}
                            >
                              {formatLastPlayed(story.lastPlayedAt)}
                            </span>

                            <div
                              className={["flex items-center gap-1.5"]
                                .filter(Boolean)
                                .join(" ")}
                            >
                              {story.id !== gameState.activeStoryId() ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={(event) => {
                                      onSwitchStory(story.id);
                                    }}
                                    disabled={isBusy() || engine.isProcessing()}
                                    className={[
                                      "px-3 py-1.5 rounded-sm bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold transition-colors flex items-center gap-1",
                                    ]
                                      .filter(Boolean)
                                      .join(" ")}
                                  >
                                    <Icon
                                      name="play_circle"
                                      className={["text-[14px] w-[14px] h-[14px]"]
                                        .filter(Boolean)
                                        .join(" ")}
                                    />
                                    <span>Pilih</span>
                                  </button>
                                </>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={(event) => {
                                      onContinueCurrent();
                                    }}
                                    className={[
                                      "px-3 py-1.5 rounded-sm bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-emerald-400 text-xs font-semibold transition-colors flex items-center gap-1",
                                    ]
                                      .filter(Boolean)
                                      .join(" ")}
                                  >
                                    <Icon
                                      name="arrow_forward"
                                      className={["text-[14px] w-[14px] h-[14px]"]
                                        .filter(Boolean)
                                        .join(" ")}
                                    />
                                    <span>Lanjut</span>
                                  </button>
                                </>
                              )}

                              <button
                                type="button"
                                onClick={(event) => {
                                  onDuplicateStory(story.id);
                                }}
                                disabled={isBusy() || engine.isProcessing()}
                                aria-label={`Duplikasi ${story.title}`}
                                title="Buat Cabang Timeline Baru Dari Cerita Ini"
                                className={[
                                  "p-1.5 rounded-sm bg-zinc-800/80 hover:bg-zinc-700 disabled:opacity-50 text-zinc-400 hover:text-purple-300 transition-colors",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                <Icon
                                  name="fork_right"
                                  className={["text-[15px] w-[15px] h-[15px]"]
                                    .filter(Boolean)
                                    .join(" ")}
                                />
                              </button>

                              {story.id === gameState.activeStoryId() ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={(event) => {
                                      onResetCurrentStory();
                                    }}
                                    disabled={isBusy() || engine.isProcessing()}
                                    aria-label={`Reset ${story.title}`}
                                    title="Reset Kisah Ini ke Titik Awal"
                                    className={[
                                      "p-1.5 rounded-sm bg-zinc-800/80 hover:bg-zinc-700 disabled:opacity-50 text-zinc-400 hover:text-amber-400 transition-colors",
                                    ]
                                      .filter(Boolean)
                                      .join(" ")}
                                  >
                                    <Icon
                                      name="restart_alt"
                                      className={["text-[15px] w-[15px] h-[15px]"]
                                        .filter(Boolean)
                                        .join(" ")}
                                    />
                                  </button>
                                </>
                              ) : null}

                              {gameState.availableStories().length > 1 ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={(event) => {
                                      confirmDeleteId.set(story.id);
                                    }}
                                    disabled={isBusy() || engine.isProcessing()}
                                    aria-label={`Hapus ${story.title}`}
                                    title="Hapus Cerita Ini"
                                    className={[
                                      "p-1.5 rounded-sm bg-zinc-800/80 hover:bg-red-950/60 disabled:opacity-50 text-zinc-400 hover:text-red-400 transition-colors",
                                    ]
                                      .filter(Boolean)
                                      .join(" ")}
                                  >
                                    <Icon
                                      name="delete"
                                      className={["text-[15px] w-[15px] h-[15px]"]
                                        .filter(Boolean)
                                        .join(" ")}
                                    />
                                  </button>
                                </>
                              ) : null}
                            </div>
                          </div>
                        </div>
                      </div>
                    </Fragment>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
