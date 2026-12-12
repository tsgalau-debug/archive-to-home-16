import { afterEach, describe, expect, it, vi } from "vitest";
import { VALID_AI_MODELS } from "@/game/game-state/game-database";
import { getGeminiClient } from "@/server-lib/gemini-client";
import { Route as EmbedRoute } from "@/routes/api/embed";
import { Route as TurnRoute } from "@/routes/api/turn";

describe("Gemini Client & API Route Contracts", () => {
  const originalGeminiKey = process.env["GEMINI_API_KEY"];
  const originalLovableKey = process.env["LOVABLE_API_KEY"];

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalGeminiKey === undefined) {
      delete process.env["GEMINI_API_KEY"];
    } else {
      process.env["GEMINI_API_KEY"] = originalGeminiKey;
    }
    if (originalLovableKey === undefined) {
      delete process.env["LOVABLE_API_KEY"];
    } else {
      process.env["LOVABLE_API_KEY"] = originalLovableKey;
    }
  });

  it("exposes gemini-4-hydrogen alongside existing valid AI models", () => {
    expect(VALID_AI_MODELS.has("gemini-4-hydrogen")).toBe(true);
    expect(VALID_AI_MODELS.has("gemini-3.5-flash-lite")).toBe(true);
  });

  it("returns null from getGeminiClient when GEMINI_API_KEY is unset and constructs a client when set", () => {
    delete process.env["GEMINI_API_KEY"];
    expect(getGeminiClient()).toBeNull();

    process.env["GEMINI_API_KEY"] = "test-key-placeholder";
    const client = getGeminiClient();
    expect(client).not.toBeNull();
  });

  it("validates /api/turn and /api/embed payloads and returns explicit 500 error when no server key is configured", async () => {
    delete process.env["GEMINI_API_KEY"];
    delete process.env["LOVABLE_API_KEY"];

    const turnHandlers = (TurnRoute as unknown as { options: { server: { handlers: { POST: (ctx: { request: Request }) => Promise<Response> } } } }).options.server.handlers;
    const embedHandlers = (EmbedRoute as unknown as { options: { server: { handlers: { POST: (ctx: { request: Request }) => Promise<Response> } } } }).options.server.handlers;

    const invalidTurn = await turnHandlers.POST({
      request: new Request("http://localhost/api/turn", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      }),
    });
    expect(invalidTurn.status).toBe(400);

    const blankPromptTurn = await turnHandlers.POST({
      request: new Request("http://localhost/api/turn", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: "   " }),
      }),
    });
    expect(blankPromptTurn.status).toBe(400);

    const missingKeyTurn = await turnHandlers.POST({
      request: new Request("http://localhost/api/turn", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: "Explore the village", model: "gemini-4-hydrogen" }),
      }),
    });
    expect(missingKeyTurn.status).toBe(500);
    const turnPayload = (await missingKeyTurn.json()) as { error?: string };
    expect(turnPayload.error).toContain("GEMINI_API_KEY");

    const invalidEmbed = await embedHandlers.POST({
      request: new Request("http://localhost/api/embed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      }),
    });
    expect(invalidEmbed.status).toBe(400);

    const emptyTextsEmbed = await embedHandlers.POST({
      request: new Request("http://localhost/api/embed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ texts: [] }),
      }),
    });
    expect(emptyTextsEmbed.status).toBe(400);

    const whitespaceTextsEmbed = await embedHandlers.POST({
      request: new Request("http://localhost/api/embed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ texts: ["   "] }),
      }),
    });
    expect(whitespaceTextsEmbed.status).toBe(400);

    const emptyTextEmbed = await embedHandlers.POST({
      request: new Request("http://localhost/api/embed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: "" }),
      }),
    });
    expect(emptyTextEmbed.status).toBe(400);

    const missingKeyEmbed = await embedHandlers.POST({
      request: new Request("http://localhost/api/embed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: "Guardian Engine" }),
      }),
    });
    expect(missingKeyEmbed.status).toBe(500);
    const embedPayload = (await missingKeyEmbed.json()) as { error?: string };
    expect(embedPayload.error).toContain("GEMINI_API_KEY");
  });

  it("deduplicates /api/embed texts before calling Gemini embedContent", async () => {
    process.env["GEMINI_API_KEY"] = "test-key-embed-dedupe";
    const client = getGeminiClient()!;
    const embedSpy = vi.spyOn(client.models, "embedContent").mockResolvedValue({
      embeddings: [{ values: [0.25, 0.75] }],
    } as Awaited<ReturnType<typeof client.models.embedContent>>);

    const embedHandlers = (EmbedRoute as unknown as { options: { server: { handlers: { POST: (ctx: { request: Request }) => Promise<Response> } } } }).options.server.handlers;
    const res = await embedHandlers.POST({
      request: new Request("http://localhost/api/embed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ texts: ["unique-lore-phrase", "unique-lore-phrase"] }),
      }),
    });

    expect(res.status).toBe(200);
    expect(embedSpy).toHaveBeenCalledTimes(1);
    expect(embedSpy.mock.calls[0]?.[0]?.contents).toEqual(["unique-lore-phrase"]);
    const body = (await res.json()) as { embeddings?: number[][]; degraded?: boolean };
    expect(body.degraded).toBe(false);
    expect(body.embeddings).toEqual([[0.25, 0.75], [0.25, 0.75]]);
  });

  it("trims /api/turn model name and surfaces finishReason when Gemini returns empty output", async () => {
    process.env["GEMINI_API_KEY"] = "test-key-turn-edge";
    const client = getGeminiClient()!;
    const genSpy = vi.spyOn(client.models, "generateContent").mockResolvedValue({
      text: "   ",
      candidates: [{ finishReason: "SAFETY" }],
    } as Awaited<ReturnType<typeof client.models.generateContent>>);

    const turnHandlers = (TurnRoute as unknown as { options: { server: { handlers: { POST: (ctx: { request: Request }) => Promise<Response> } } } }).options.server.handlers;
    const res = await turnHandlers.POST({
      request: new Request("http://localhost/api/turn", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: "  Observe the obsidian gate  ",
          model: "gemini-4-hydrogen ",
        }),
      }),
    });

    expect(res.status).toBe(500);
    expect(genSpy).toHaveBeenCalled();
    expect(genSpy.mock.calls[0]?.[0]?.model).toBe("gemini-4-hydrogen");
    expect(genSpy.mock.calls[0]?.[0]?.contents).toBe("Observe the obsidian gate");
    const body = (await res.json()) as { error?: string };
    expect(body.error).toContain("SAFETY");
  });
});

