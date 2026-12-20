import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { inject, resetInjector } from "@/game/ng";
import { GameStateService } from "@/game/game-state.service";
import { StoryManager } from "@/components/game/StoryManager";
import { CharacterProfile } from "@/components/game/CharacterProfile";

describe("StoryManager custom NPC initial trust", () => {
  beforeEach(() => {
    resetInjector();
  });

  it("defaults added custom NPCs without friendship context to Asing (35) instead of 70 and persists across creation & CharacterProfile", async () => {
    const gs = inject(GameStateService);
    await gs.loadState();

    const onClose = vi.fn();
    const { container, unmount } = render(<StoryManager onClose={onClose} />);

    fireEvent.click(screen.getByRole("button", { name: /Cerita Baru/i }));

    fireEvent.change(container.querySelector("#input-story-title") as HTMLInputElement, {
      target: { value: "Pelabuhan Utara" },
    });
    fireEvent.change(container.querySelector("#input-mc-name") as HTMLInputElement, {
      target: { value: "Raka" },
    });
    fireEvent.change(container.querySelector("#input-world-setting") as HTMLInputElement, {
      target: { value: "Kepulauan Maritim" },
    });
    fireEvent.change(container.querySelector("#input-location-name") as HTMLInputElement, {
      target: { value: "Dermaga Kayu" },
    });
    fireEvent.change(container.querySelector("#input-prologue") as HTMLTextAreaElement, {
      target: { value: "Raka baru turun dari kapal dagang sendirian." },
    });

    fireEvent.click(screen.getByRole("button", { name: /Tokoh NPC Custom Awal/i }));

    const relSelect = screen.getByLabelText("Relasi Awal NPC") as HTMLSelectElement;
    expect(relSelect.value).toBe("auto");

    fireEvent.change(screen.getByLabelText("Nama NPC Awal"), {
      target: { value: "Lyra" },
    });
    fireEvent.change(screen.getByLabelText("Peran NPC Awal"), {
      target: { value: "Penjaga Mercusuar" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Tambah NPC/i }));

    await waitFor(() => {
      expect(screen.getByText(/Trust 35 \(Asing\)/i)).toBeInTheDocument();
    });

    // Also add an NPC via explicit friend option and confirm it respects 70
    fireEvent.change(screen.getByLabelText("Nama NPC Awal"), {
      target: { value: "Sora" },
    });
    fireEvent.change(relSelect, { target: { value: "70" } });
    fireEvent.click(screen.getByRole("button", { name: /Tambah NPC/i }));

    await waitFor(() => {
      expect(screen.getByText(/Trust 70 \(Sahabat\)/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Mulai Cerita Baru/i }));

    await waitFor(() => {
      expect(gs.mcState.name).toBe("Raka");
      expect(gs.mcState.trust?.["Lyra"]).toBe(35);
      expect(gs.mcState.trust?.["Sora"]).toBe(70);
    });

    expect(gs.npcStates["NPC_CUSTOM_LYRA"]?.peran).toBe("Penjaga Mercusuar");

    unmount();
    render(<CharacterProfile />);

    await waitFor(() => {
      expect(screen.getByText("Lyra")).toBeInTheDocument();
      expect(screen.getAllByText("Asing / Netral").length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText("35/100").length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText("Sora")).toBeInTheDocument();
      expect(screen.getByText("Sahabat")).toBeInTheDocument();
      expect(screen.getByText("70/100")).toBeInTheDocument();
    });
  });

  it("does not fall back to trust 70 when importing JSON initialNpcs without a trust field", async () => {
    const gs = inject(GameStateService);
    await gs.loadState();

    const { container } = render(<StoryManager onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Cerita Baru/i }));

    const fileInput = container.querySelector('input[type="file"][accept*=".json"]') as HTMLInputElement;
    expect(fileInput).toBeTruthy();

    const jsonPayload = {
      title: "Kota Pelabuhan",
      mcName: "Raka",
      mcTitle: "Pelaut",
      worldSetting: "Kepulauan Barat",
      locationName: "Pasar Ikan",
      initialWeapon: "Pisau Lipat",
      prologuePrompt: "Baru menginjakkan kaki di pasar ikan.",
      initialNpcs: [
        {
          nama: "Toren",
          peran: "Pemilik Kedai",
          scheduleArchetype: "merchant",
        },
      ],
    };

    const mockFile = {
      name: "custom-story.json",
      size: 256,
      text: async () => JSON.stringify(jsonPayload),
    } as unknown as File;

    fireEvent.change(fileInput, { target: { files: [mockFile] } });

    await waitFor(() => {
      expect(screen.getByText(/Berhasil memuat "custom-story\.json"/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Tokoh NPC Custom Awal/i }));

    await waitFor(() => {
      expect(screen.getByText("Toren")).toBeInTheDocument();
      expect(screen.getByText(/Trust 35 \(Asing\)/i)).toBeInTheDocument();
    });
  });
});
