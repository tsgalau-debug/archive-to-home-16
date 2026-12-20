import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { inject, resetInjector } from "@/game/ng";
import { GameStateService } from "@/game/game-state.service";
import { SystemModal } from "@/components/game/SystemModal";

describe("SystemModal", () => {
  beforeEach(() => {
    resetInjector();
  });

  it("renders only system settings without redundant copied tabs", async () => {
    const gs = inject(GameStateService);
    await gs.loadState();

    render(<SystemModal activeModal="settings" onClose={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText("Pengaturan Sistem")).toBeInTheDocument();
    });
    expect(screen.getByLabelText(/Model AI/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Kedalaman Penalaran/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Template Gaya Narasi/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Gaya Narasi Kustom/i)).toBeInTheDocument();

    for (const duplicateTab of [
      "Misi",
      "Faksi",
      "Lore RAG",
      "Riwayat",
      "Grafik",
      "Timeline",
      "Topologi",
    ]) {
      expect(screen.queryByRole("button", { name: duplicateTab })).not.toBeInTheDocument();
    }
  });

  it("shows model-compatible thinking options and safely clamps incompatible selections on model switch", async () => {
    const gs = inject(GameStateService);
    await gs.loadState();

    render(<SystemModal activeModal="settings" onClose={vi.fn()} />);

    const modelSelect = (await screen.findByLabelText(/Model AI/i)) as HTMLSelectElement;
    const thinkingSelect = screen.getByLabelText(/Kedalaman Penalaran/i) as HTMLSelectElement;

    const getOptionValues = () =>
      Array.from(thinkingSelect.options).map((option) => option.value);

    expect(modelSelect.value).toBe("gemini-3.5-flash-lite");
    expect(getOptionValues()).toEqual(["minimal", "low", "medium", "high"]);
    expect(thinkingSelect.value).toBe("high");

    fireEvent.change(modelSelect, { target: { value: "gemini-4-hydrogen" } });
    await waitFor(() => {
      expect(getOptionValues()).toEqual(["low", "medium", "high", "xhigh"]);
    });

    fireEvent.change(thinkingSelect, { target: { value: "xhigh" } });
    await waitFor(() => {
      expect(gs.aiThinkingLevel).toBe("xhigh");
      expect(thinkingSelect.value).toBe("xhigh");
    });

    fireEvent.change(modelSelect, { target: { value: "gemini-3.5-flash-lite" } });
    await waitFor(() => {
      expect(getOptionValues()).toEqual(["minimal", "low", "medium", "high"]);
      expect(gs.aiThinkingLevel).toBe("high");
      expect(thinkingSelect.value).toBe("high");
    });

    fireEvent.change(thinkingSelect, { target: { value: "minimal" } });
    await waitFor(() => {
      expect(gs.aiThinkingLevel).toBe("minimal");
      expect(thinkingSelect.value).toBe("minimal");
    });

    fireEvent.change(modelSelect, { target: { value: "gemini-4-hydrogen" } });
    await waitFor(() => {
      expect(gs.aiThinkingLevel).toBe("low");
      expect(thinkingSelect.value).toBe("low");
    });
  });
});
