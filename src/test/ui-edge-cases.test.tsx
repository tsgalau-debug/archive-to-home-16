import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { inject, resetInjector } from "@/game/ng";
import { GameStateService } from "@/game/game-state.service";
import { EngineService } from "@/game/engine.service";
import { GameDatabase } from "@/game/game-state/game-database";
import { Story } from "@/components/game/Story";
import { StoryManager } from "@/components/game/StoryManager";
import { Character } from "@/components/game/Character";
import { TimelineExplorer } from "@/components/game/TimelineExplorer";

describe("UI Edge-Case Regressions", () => {
  beforeEach(async () => {
    resetInjector();
    try {
      localStorage.clear();
    } catch {
      // ignore
    }
    const db = new GameDatabase();
    await db.sessions.clear();
    await db.stories.clear();
    await db.engineState.clear();
    db.close();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("requires explicit inline confirmation before deleting a story and supports Escape + Create resets", async () => {
    const gs = inject(GameStateService);
    await gs.loadState();

    await gs.createNewStory({
      title: "Kisah Untuk Dihapus",
      mcName: "Reno",
      mcTitle: "Penjaga",
      worldSetting: "Kota Tua",
      locationName: "Gerbang Selatan",
      initialWeapon: "Belati",
      characterArchetype: "balanced",
      prologuePrompt: "Prolog.",
    });

    const onClose = vi.fn();
    render(<StoryManager onClose={onClose} />);

    const deleteBtn = screen.getByRole("button", { name: "Hapus Kisah Untuk Dihapus" });
    fireEvent.click(deleteBtn);

    // Must show confirmation dialog instead of deleting immediately
    expect(screen.getByRole("alertdialog", { name: "Konfirmasi hapus Kisah Untuk Dihapus" })).toBeInTheDocument();
    expect(gs.availableStories().some((s) => s.title === "Kisah Untuk Dihapus")).toBe(true);

    // Cancel preserves story
    fireEvent.click(screen.getByRole("button", { name: "Batal" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(gs.availableStories().some((s) => s.title === "Kisah Untuk Dihapus")).toBe(true);

    // Confirm with Escape cancels confirmation first without closing modal
    fireEvent.click(screen.getByRole("button", { name: "Hapus Kisah Untuk Dihapus" }));
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    // Confirm permanent deletion removes story
    fireEvent.click(screen.getByRole("button", { name: "Hapus Kisah Untuk Dihapus" }));
    fireEvent.click(screen.getByRole("button", { name: "Hapus Permanen" }));
    await waitFor(() => {
      expect(gs.availableStories().some((s) => s.title === "Kisah Untuk Dihapus")).toBe(false);
    });
  });

  it("resets customInventoryText when switching presets in StoryManager Create screen", async () => {
    const gs = inject(GameStateService);
    await gs.loadState();

    render(<StoryManager onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Cerita Baru/i }));

    const invInput = screen.getByPlaceholderText(/Kunci Kediaman/i) as HTMLInputElement;
    fireEvent.change(invInput, { target: { value: "Batu Ajaib, Kompas" } });
    expect(invInput.value).toBe("Batu Ajaib, Kompas");

    fireEvent.click(screen.getByRole("button", { name: /Klan Kage Lembah Kabut/i }));
    expect((screen.getByPlaceholderText(/Kunci Kediaman/i) as HTMLInputElement).value).toBe("");
  });

  it("renders error banner with Retry, preserves customAction on failure, and blocks Enter during IME composition", async () => {
    const gs = inject(GameStateService);
    await gs.loadState();
    const engine = inject(EngineService);

    gs.chronicle.push({
      narrative: "Babak pembuka.",
      narrative_blocks: [
        { name: "Guitar Player", narration: "Memetik nada.", dialogue: "", action: "Bermain musik" },
      ],
      choices: [{ id: "c1", text: "Dengarkan musik", weight: 0.8 }],
    });

    const processSpy = vi.spyOn(engine, "processTurn").mockImplementation(async (choice: string) => {
      engine.lastFailedChoice.set(choice);
      engine.lastError.set("Jaringan offline");
    });

    render(<Story />);

    // "Guitar Player" must NOT be styled as emerald MC
    const speakerBtn = screen.getByRole("button", { name: "Guitar Player" });
    expect(speakerBtn.className).toContain("text-amber-400");
    expect(speakerBtn.className).not.toContain("text-emerald-400");

    const input = screen.getByPlaceholderText(/Ketik tindakan atau dialog kustom/i) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "Sapa musisi" } });

    // IME composition Enter should NOT submit
    fireEvent.keyUp(input, { key: "Enter", keyCode: 229, nativeEvent: { isComposing: true } } as unknown as KeyboardEvent);
    expect(processSpy).not.toHaveBeenCalled();

    // Real Enter submits and preserves input because processTurn errored
    fireEvent.keyUp(input, { key: "Enter" });
    await waitFor(() => {
      expect(processSpy).toHaveBeenCalledWith("Sapa musisi");
    });
    expect(input.value).toBe("Sapa musisi");

    // Error alert shows Coba Lagi button
    expect(screen.getByRole("alert")).toHaveTextContent("Jaringan offline");
    const retryBtn = screen.getByRole("button", { name: "Coba Lagi" });
    fireEvent.click(retryBtn);
    await waitFor(() => {
      expect(processSpy).toHaveBeenCalledTimes(2);
    });
  });

  it("does not keep mobile inventory panel visible alongside desktop stats panel after viewport resize", async () => {
    const gs = inject(GameStateService);
    await gs.loadState();

    Object.defineProperty(window, "innerWidth", { writable: true, configurable: true, value: 390 });
    render(<Character />);

    // Select inventory tab on mobile
    fireEvent.click(screen.getByRole("button", { name: /^Tas \(/i }));

    // Resize to desktop and pick Stats tab on desktop
    Object.defineProperty(window, "innerWidth", { writable: true, configurable: true, value: 1280 });
    fireEvent(window, new Event("resize"));
    fireEvent.click(screen.getByRole("button", { name: /Atribut & Analisis Radar/i }));

    await waitFor(() => {
      const invHeading = screen.getByText(/Perlengkapan Terpasang/i);
      const invWrapper = invHeading.closest("div.block");
      expect(invWrapper?.className).toContain("hidden");
    });
  });

  it("disables timeline mutation controls while engine.isProcessing() is active", async () => {
    const gs = inject(GameStateService);
    await gs.loadState();
    const engine = inject(EngineService);
    engine.isProcessing.set(true);

    render(<TimelineExplorer />);

    const forkBtn = screen.getByRole("button", { name: /Fork Garis Waktu/i });
    expect(forkBtn).toBeDisabled();
  });
});
