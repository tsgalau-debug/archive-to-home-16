import { ThinkingLevel } from "@google/genai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VALID_AI_MODELS } from "@/game/game-state/game-database";
import { getDecisionsClient, getGeminiClient } from "@/server-lib/gemini-client";
import {
  clearServerAiCooldowns,
  evaluateDecisionGuardResults,
} from "@/server-lib/turn-helpers";
import { Route as EmbedRoute } from "@/routes/api/embed";
import { Route as GuardRoute } from "@/routes/api/guard";
import { Route as TurnRoute } from "@/routes/api/turn";

describe("Gemini Client & API Route Contracts", () => {
  const originalGeminiKey = process.env["GEMINI_API_KEY"];
  const originalLovableKey = process.env["LOVABLE_API_KEY"];

  beforeEach(() => {
    clearServerAiCooldowns();
  });

  afterEach(() => {
    clearServerAiCooldowns();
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

    const oversizedBatchEmbed = await embedHandlers.POST({
      request: new Request("http://localhost/api/embed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          texts: Array.from({ length: 12 }, (_, i) => `${i}:${"a".repeat(45_000)}`),
        }),
      }),
    });
    expect(oversizedBatchEmbed.status).toBe(400);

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

  it("returns structured 429 and short-circuits during cooldown on /api/embed without faking HTTP 200", async () => {
    process.env["GEMINI_API_KEY"] = "test-key-embed-429";
    const client = getGeminiClient()!;
    const embedSpy = vi
      .spyOn(client.models, "embedContent")
      .mockRejectedValue(Object.assign(new Error("429 RESOURCE_EXHAUSTED"), { status: 429 }));

    const embedHandlers = (EmbedRoute as unknown as { options: { server: { handlers: { POST: (ctx: { request: Request }) => Promise<Response> } } } }).options.server.handlers;
    const first = await embedHandlers.POST({
      request: new Request("http://localhost/api/embed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: "uncached-embed-429-text" }),
      }),
    });

    expect(first.status).toBe(429);
    const firstBody = (await first.json()) as { error?: string; quotaCooldownUntil?: number };
    expect(firstBody.error).toContain("429");
    expect(firstBody.quotaCooldownUntil).toBeGreaterThan(Date.now());

    const second = await embedHandlers.POST({
      request: new Request("http://localhost/api/embed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: "another-uncached-embed-text" }),
      }),
    });
    expect(second.status).toBe(429);
    expect(embedSpy).toHaveBeenCalledTimes(1);
  });

  it("trims /api/turn model name, omits temperature on gemini-4-*, and short-circuits all-cooldown candidates with 429", async () => {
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
    expect(genSpy.mock.calls[0]?.[0]?.config).not.toHaveProperty("temperature");
    const body = (await res.json()) as { error?: string };
    expect(body.error).toContain("SAFETY");

    // Now test 429 cooldown across all direct candidates
    genSpy.mockReset();
    genSpy.mockRejectedValue(Object.assign(new Error("429 RESOURCE_EXHAUSTED"), { status: 429 }));

    const rateLimited = await turnHandlers.POST({
      request: new Request("http://localhost/api/turn", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: "Trigger quota", model: "gemini-4-hydrogen" }),
      }),
    });
    expect(rateLimited.status).toBe(429);
    const callCountAfterFirst = genSpy.mock.calls.length;

    const cachedCooldownRes = await turnHandlers.POST({
      request: new Request("http://localhost/api/turn", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: "Second request while cooling down", model: "gemini-4-hydrogen" }),
      }),
    });
    expect(cachedCooldownRes.status).toBe(429);
    expect(cachedCooldownRes.headers.get("Retry-After")).toBeTruthy();
    expect(genSpy.mock.calls.length).toBe(callCountAfterFirst);
  });

  it("configures gemini-3.5-flash-lite with ThinkingLevel.HIGH (max supported) and omits low temperature override", async () => {
    process.env["GEMINI_API_KEY"] = "test-key-turn-flash-lite-thinking";
    const client = getGeminiClient()!;
    const genSpy = vi.spyOn(client.models, "generateContent").mockResolvedValue({
      text: "Narasi kronik siap.",
    } as Awaited<ReturnType<typeof client.models.generateContent>>);

    const turnHandlers = (
      TurnRoute as unknown as {
        options: {
          server: { handlers: { POST: (ctx: { request: Request }) => Promise<Response> } };
        };
      }
    ).options.server.handlers;
    const res = await turnHandlers.POST({
      request: new Request("http://localhost/api/turn", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: "Inspect the ancient altar",
          model: "gemini-3.5-flash-lite",
          temperature: 0.5,
        }),
      }),
    });

    expect(res.status).toBe(200);
    expect(genSpy).toHaveBeenCalledTimes(1);
    const callArg = genSpy.mock.calls[0]?.[0];
    expect(callArg?.model).toBe("gemini-3.5-flash-lite");
    expect(callArg?.config?.thinkingConfig?.thinkingLevel).toBe(ThinkingLevel.HIGH);
    expect(callArg?.config).not.toHaveProperty("temperature");
  });

  it("passes ThinkingLevel.XHIGH on gemini-4-hydrogen and clamps safely to HIGH when falling back to gemini-3.5-flash-lite", async () => {
    process.env["GEMINI_API_KEY"] = "test-key-turn-xhigh-fallback";
    const client = getGeminiClient()!;
    const genSpy = vi
      .spyOn(client.models, "generateContent")
      .mockRejectedValueOnce(Object.assign(new Error("429 RESOURCE_EXHAUSTED"), { status: 429 }))
      .mockResolvedValueOnce({
        text: "Kelanjutan dari fallback.",
      } as Awaited<ReturnType<typeof client.models.generateContent>>);

    const turnHandlers = (
      TurnRoute as unknown as {
        options: {
          server: { handlers: { POST: (ctx: { request: Request }) => Promise<Response> } };
        };
      }
    ).options.server.handlers;
    const res = await turnHandlers.POST({
      request: new Request("http://localhost/api/turn", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: "Decipher the twin obsidian seals",
          model: "gemini-4-hydrogen",
          thinkingLevel: "xhigh",
          temperature: 0.5,
        }),
      }),
    });

    expect(res.status).toBe(200);
    expect(genSpy).toHaveBeenCalledTimes(2);
    expect(genSpy.mock.calls[0]?.[0]?.model).toBe("gemini-4-hydrogen");
    expect(genSpy.mock.calls[0]?.[0]?.config?.thinkingConfig?.thinkingLevel).toBe(
      ThinkingLevel.XHIGH,
    );
    expect(genSpy.mock.calls[0]?.[0]?.config).not.toHaveProperty("temperature");

    expect(genSpy.mock.calls[1]?.[0]?.model).toBe("gemini-3.5-flash-lite");
    expect(genSpy.mock.calls[1]?.[0]?.config?.thinkingConfig?.thinkingLevel).toBe(
      ThinkingLevel.HIGH,
    );
    expect(genSpy.mock.calls[1]?.[0]?.config).not.toHaveProperty("temperature");
  });

  it("supports ThinkingLevel.MINIMAL with explicit temperature on gemini-3.5-flash-lite", async () => {
    process.env["GEMINI_API_KEY"] = "test-key-turn-minimal";
    const client = getGeminiClient()!;
    const genSpy = vi.spyOn(client.models, "generateContent").mockResolvedValue({
      text: "Cepat dan ringkas.",
    } as Awaited<ReturnType<typeof client.models.generateContent>>);

    const turnHandlers = (
      TurnRoute as unknown as {
        options: {
          server: { handlers: { POST: (ctx: { request: Request }) => Promise<Response> } };
        };
      }
    ).options.server.handlers;
    const res = await turnHandlers.POST({
      request: new Request("http://localhost/api/turn", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: "Greet the innkeeper",
          model: "gemini-3.5-flash-lite",
          thinkingLevel: "minimal",
          temperature: 0.5,
        }),
      }),
    });

    expect(res.status).toBe(200);
    expect(genSpy).toHaveBeenCalledTimes(1);
    expect(genSpy.mock.calls[0]?.[0]?.config?.thinkingConfig?.thinkingLevel).toBe(
      ThinkingLevel.MINIMAL,
    );
    expect(genSpy.mock.calls[0]?.[0]?.config?.temperature).toBe(0.5);
  });

  it("unifies /api/turn gateway errors instead of returning synthetic HTTP 200 fallback turns", async () => {
    delete process.env["GEMINI_API_KEY"];
    process.env["LOVABLE_API_KEY"] = "test-lovable-key";

    const gatewayMock = vi.fn().mockRejectedValue(
      Object.assign(new Error("Insufficient credits"), { name: "PaymentRequiredError" }),
    );
    vi.doMock("@lovable.dev/ai-gateway", () => ({
      generateChatCompletion: gatewayMock,
      generateEmbeddings: vi.fn(),
    }));

    vi.resetModules();
    const { Route: MockedTurnRoute } = await import("@/routes/api/turn");
    const { clearServerAiCooldowns: resetMockedCooldowns } = await import("@/server-lib/turn-helpers");
    resetMockedCooldowns();

    const handlers = (MockedTurnRoute as unknown as { options: { server: { handlers: { POST: (ctx: { request: Request }) => Promise<Response> } } } }).options.server.handlers;
    const res = await handlers.POST({
      request: new Request("http://localhost/api/turn", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: "Step into the tavern", model: "gemini-3.5-flash-lite" }),
      }),
    });

    expect(res.status).toBe(402);
    const payload = (await res.json()) as { error?: string; text?: string };
    expect(payload.text).toBeUndefined();
    expect(payload.error).toContain("credits");

    vi.doUnmock("@lovable.dev/ai-gateway");
    vi.resetModules();
  });

  it("validates /api/guard, returns 503 when unconfigured, evaluates Decisions API results, and enforces 429 cooldown", async () => {
    const guardHandlers = (
      GuardRoute as unknown as {
        options: {
          server: {
            handlers: { POST: (ctx: { request: Request }) => Promise<Response> };
          };
        };
      }
    ).options.server.handlers;

    delete process.env["GEMINI_API_KEY"];
    expect(getDecisionsClient()).toBeNull();

    const invalidGuard = await guardHandlers.POST({
      request: new Request("http://localhost/api/guard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      }),
    });
    expect(invalidGuard.status).toBe(400);

    const missingKeyGuard = await guardHandlers.POST({
      request: new Request("http://localhost/api/guard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mcName: "Reno",
          currentLocation: "Kedai Kopi",
          playerChoice: "Duduk di sudut kedai",
        }),
      }),
    });
    expect(missingKeyGuard.status).toBe(503);

    process.env["GEMINI_API_KEY"] = "test-decisions-guard-key";
    const decisionsClient = getDecisionsClient()!;
    const createSpy = vi
      .spyOn(decisionsClient.decisions, "create")
      .mockResolvedValue({
        answers: {
          npc_knowledge_leak: { type: "noul", noul: 0.89, confidence: 0.91 },
          npc_presence_mismatch: { type: "noul", noul: 0.72, confidence: 0.81 },
          scene_npc_continuity_severity: {
            type: "score",
            score: 1.85,
            confidence: 0.88,
          },
          recommended_repair: {
            type: "choice",
            choice: "regenerate_with_guard",
            confidence: 0.9,
          },
        },
      } as unknown as Awaited<ReturnType<typeof decisionsClient.decisions.create>>);

    const validGuardRes = await guardHandlers.POST({
      request: new Request("http://localhost/api/guard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mcName: "Reno",
          currentLocation: "Kedai Kopi",
          playerChoice: "Menyapa Sinta",
          privateEvents: [
            {
              turnIndex: 1,
              summary: "Reno menyembunyikan dokumen sandi di loteng.",
              location: "Loteng Gudang",
            },
          ],
          worldNpcs: [
            { name: "Sinta", location: "Kedai Kopi", isAtScene: true },
          ],
          draftNarrative: "Sinta langsung menuduh Reno soal dokumen di loteng.",
          draftBlocks: [
            {
              name: "Sinta",
              narration: "Sinta menatap curiga.",
              dialogue: "Kenapa kau sembunyikan dokumen sandi di loteng?",
              action: "Menunjuk Reno",
            },
          ],
          draftNpcState: [],
        }),
      }),
    });

    expect(validGuardRes.status).toBe(200);
    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(createSpy.mock.calls[0]?.[0]?.model).toBe("gemini-decision-2");
    const guardJson = (await validGuardRes.json()) as {
      mode?: string;
      leakDetected?: boolean;
      presenceMismatchDetected?: boolean;
      shouldRegenerate?: boolean;
      recommendedRepair?: string;
    };
    expect(guardJson.mode).toBe("decisions-api");
    expect(guardJson.leakDetected).toBe(true);
    expect(guardJson.presenceMismatchDetected).toBe(true);
    expect(guardJson.shouldRegenerate).toBe(true);
    expect(guardJson.recommendedRepair).toBe("regenerate_with_guard");

    // Safety/empty answers should return HTTP 400 instead of synthetic scores
    createSpy.mockResolvedValueOnce({
      answers: undefined,
      prompt_feedback: { blockReason: "SAFETY" },
    } as unknown as Awaited<ReturnType<typeof decisionsClient.decisions.create>>);

    const noAnswersRes = await guardHandlers.POST({
      request: new Request("http://localhost/api/guard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mcName: "Reno",
          currentLocation: "Kedai Kopi",
          playerChoice: "Berbicara",
        }),
      }),
    });
    expect(noAnswersRes.status).toBe(400);

    // 429 rate-limit triggers cooldown short-circuit
    createSpy.mockRejectedValueOnce(
      Object.assign(new Error("429 RESOURCE_EXHAUSTED"), { status: 429 }),
    );
    const rateLimited = await guardHandlers.POST({
      request: new Request("http://localhost/api/guard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mcName: "Reno",
          currentLocation: "Kedai Kopi",
          playerChoice: "Trigger cooldown",
        }),
      }),
    });
    expect(rateLimited.status).toBe(429);
    const callsBeforeCooldown = createSpy.mock.calls.length;

    const cachedCooldown = await guardHandlers.POST({
      request: new Request("http://localhost/api/guard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mcName: "Reno",
          currentLocation: "Kedai Kopi",
          playerChoice: "During cooldown",
        }),
      }),
    });
    expect(cachedCooldown.status).toBe(429);
    expect(cachedCooldown.headers.get("Retry-After")).toBeTruthy();
    expect(createSpy.mock.calls.length).toBe(callsBeforeCooldown);
  });

  it("sub-batches /api/embed requests over 64 texts and does not poison global cooldown on non-quota errors or 400 /api/turn payloads", async () => {
    process.env["GEMINI_API_KEY"] = "test-key-batch-and-400";
    const client = getGeminiClient()!;
    const embedSpy = vi
      .spyOn(client.models, "embedContent")
      .mockImplementation(async ({ contents }) => {
        const rows = Array.isArray(contents) ? contents : [contents];
        return {
          embeddings: rows.map((_, i) => ({ values: [i + 0.1, 0.9] })),
        } as Awaited<ReturnType<typeof client.models.embedContent>>;
      });

    const embedHandlers = (EmbedRoute as unknown as { options: { server: { handlers: { POST: (ctx: { request: Request }) => Promise<Response> } } } }).options.server.handlers;
    const bigTexts = Array.from({ length: 70 }, (_, i) => `chunk-batch-${i}-${Date.now()}`);
    const batchRes = await embedHandlers.POST({
      request: new Request("http://localhost/api/embed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ texts: bigTexts }),
      }),
    });
    expect(batchRes.status).toBe(200);
    expect(embedSpy).toHaveBeenCalledTimes(2);
    expect((await batchRes.json() as { embeddings: number[][] }).embeddings).toHaveLength(70);

    // Empty embedding output (non-quota error) must NOT trigger global 429 cooldown
    embedSpy.mockResolvedValueOnce({ embeddings: [] } as Awaited<ReturnType<typeof client.models.embedContent>>);
    const emptyRes = await embedHandlers.POST({
      request: new Request("http://localhost/api/embed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: `non-quota-empty-${Date.now()}` }),
      }),
    });
    expect(emptyRes.status).toBe(500);

    embedSpy.mockResolvedValueOnce({ embeddings: [{ values: [0.5, 0.5] }] } as Awaited<ReturnType<typeof client.models.embedContent>>);
    const followUpEmbed = await embedHandlers.POST({
      request: new Request("http://localhost/api/embed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: `after-non-quota-${Date.now()}` }),
      }),
    });
    expect(followUpEmbed.status).toBe(200);

    // /api/turn upstream 400 error must not cooldown the model for subsequent requests
    const turnHandlers = (TurnRoute as unknown as { options: { server: { handlers: { POST: (ctx: { request: Request }) => Promise<Response> } } } }).options.server.handlers;
    const genSpy = vi
      .spyOn(client.models, "generateContent")
      .mockRejectedValueOnce(Object.assign(new Error("400 INVALID_ARGUMENT"), { status: 400 }))
      .mockResolvedValueOnce({ text: "Narasi pulih" } as Awaited<ReturnType<typeof client.models.generateContent>>);

    const err400 = await turnHandlers.POST({
      request: new Request("http://localhost/api/turn", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: "Bad request", model: "gemini-4-hydrogen" }),
      }),
    });
    expect(err400.status).toBe(400);

    const nextValid = await turnHandlers.POST({
      request: new Request("http://localhost/api/turn", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: "Valid request", model: "gemini-4-hydrogen" }),
      }),
    });
    expect(nextValid.status).toBe(200);
    expect(genSpy).toHaveBeenCalledTimes(2);
  });

  it("calibrates evaluateDecisionGuardResults for gemini-decision-2 full [0, 1] noul bounds, spread-aware score confidence, and choice margin", () => {
    // 1. Full [0, 1] noul range: 0.004 / 0 stays negative (no 0.01 floor), 0.997 triggers clean regeneration
    const cleanFullRange = evaluateDecisionGuardResults({
      npc_knowledge_leak: { type: "noul", noul: 0.004, confidence: 0.996 },
      npc_presence_mismatch: { type: "noul", noul: 0, confidence: 1 },
      temporal_reference_violation: { type: "noul", noul: 0.002, confidence: 0.998 },
      scene_npc_continuity_severity: {
        type: "score",
        score: 0.01,
        confidence: 0.99,
        probabilities: { "0": 0.99, "1": 0.01, "2": 0 },
      },
      recommended_repair: {
        type: "choice",
        choice: "accept",
        confidence: 0.97,
        probabilities: { accept: 0.97, reconcile_npc_state: 0.02, regenerate_with_guard: 0.01 },
      },
    });
    expect(cleanFullRange.leakProbability).toBe(0.004);
    expect(cleanFullRange.presenceProbability).toBe(0);
    expect(cleanFullRange.shouldRegenerate).toBe(false);
    expect(cleanFullRange.recommendedRepair).toBe("accept");

    const extremeLeak = evaluateDecisionGuardResults({
      npc_knowledge_leak: { type: "noul", noul: 0.997, confidence: 0.997 },
      recommended_repair: {
        type: "choice",
        choice: "accept",
        confidence: 0.62,
        probabilities: { accept: 0.62, reconcile_npc_state: 0.2, regenerate_with_guard: 0.18 },
      },
    });
    expect(extremeLeak.leakDetected).toBe(true);
    expect(extremeLeak.shouldRegenerate).toBe(true);
    expect(extremeLeak.recommendedRepair).toBe("regenerate_with_guard");

    // 2. Spread-aware score confidence: bimodal low-confidence score does not falsely escalate
    const bimodalAmbiguous = evaluateDecisionGuardResults({
      npc_knowledge_leak: { type: "noul", noul: 0.12, confidence: 0.88 },
      npc_presence_mismatch: { type: "noul", noul: 0.1, confidence: 0.9 },
      temporal_reference_violation: { type: "noul", noul: 0.08, confidence: 0.92 },
      scene_npc_continuity_severity: {
        type: "score",
        score: 1.45,
        confidence: 0.35,
        probabilities: { "0": 0.275, "1": 0.2, "2": 0.525 },
      },
      recommended_repair: {
        type: "choice",
        choice: "accept",
        confidence: 0.78,
        probabilities: { accept: 0.78, reconcile_npc_state: 0.12, regenerate_with_guard: 0.1 },
      },
    });
    expect(bimodalAmbiguous.severityConfidence).toBe(0.35);
    expect(bimodalAmbiguous.shouldRegenerate).toBe(false);
    expect(bimodalAmbiguous.recommendedRepair).toBe("accept");

    // Tightly clustered critical score escalates cleanly
    const clusteredCritical = evaluateDecisionGuardResults({
      npc_knowledge_leak: { type: "noul", noul: 0.61, confidence: 0.61 },
      scene_npc_continuity_severity: {
        type: "score",
        score: 1.55,
        confidence: 0.86,
        probabilities: { "0": 0.02, "1": 0.41, "2": 0.57 },
      },
      recommended_repair: {
        type: "choice",
        choice: "regenerate_with_guard",
        confidence: 0.76,
        probabilities: { accept: 0.1, reconcile_npc_state: 0.14, regenerate_with_guard: 0.76 },
      },
    });
    expect(clusteredCritical.leakDetected).toBe(true);
    expect(clusteredCritical.shouldRegenerate).toBe(true);
    expect(clusteredCritical.recommendedRepair).toBe("regenerate_with_guard");

    // 3. Narrow choice margin tie falls back to calibrated noul/score checks
    const tightChoiceMargin = evaluateDecisionGuardResults({
      npc_knowledge_leak: { type: "noul", noul: 0.62, confidence: 0.62 },
      npc_presence_mismatch: { type: "noul", noul: 0.71, confidence: 0.71 },
      recommended_repair: {
        type: "choice",
        choice: "regenerate_with_guard",
        confidence: 0.48,
        probabilities: { accept: 0.06, reconcile_npc_state: 0.46, regenerate_with_guard: 0.48 },
      },
    });
    expect(tightChoiceMargin.leakDetected).toBe(false);
    expect(tightChoiceMargin.presenceMismatchDetected).toBe(true);
    expect(tightChoiceMargin.shouldRegenerate).toBe(false);
    expect(tightChoiceMargin.recommendedRepair).toBe("reconcile_npc_state");
  });

  it("coalesces concurrent /api/embed requests and prevents redundant remote calls in worker-tokenizer-embedder", async () => {
    process.env["GEMINI_API_KEY"] = "test-key-concurrent-embed";
    const client = getGeminiClient()!;
    let releaseEmbed!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseEmbed = resolve;
    });
    const embedSpy = vi.spyOn(client.models, "embedContent").mockImplementation(async ({ contents }) => {
      await gate;
      const rows = Array.isArray(contents) ? contents : [contents];
      return {
        embeddings: rows.map(() => ({ values: [0.42, 0.58] })),
      } as Awaited<ReturnType<typeof client.models.embedContent>>;
    });

    const embedHandlers = (
      EmbedRoute as unknown as {
        options: { server: { handlers: { POST: (ctx: { request: Request }) => Promise<Response> } } };
      }
    ).options.server.handlers;

    const sharedText = `concurrent-embed-${Date.now()}`;
    const p1 = embedHandlers.POST({
      request: new Request("http://localhost/api/embed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: sharedText }),
      }),
    });
    const p2 = embedHandlers.POST({
      request: new Request("http://localhost/api/embed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: sharedText }),
      }),
    });

    await vi.waitFor(() => expect(embedSpy).toHaveBeenCalledTimes(1));
    releaseEmbed();
    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(embedSpy).toHaveBeenCalledTimes(1);

    const { _getEmbeddingProof, _resetWorkerEmbeddingCircuitBreaker } = await import(
      "@/game/rag/worker-tokenizer-embedder"
    );
    _resetWorkerEmbeddingCircuitBreaker();
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ embedding: Array.from({ length: 768 }, () => 0.1), degraded: false }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    // Blank text must not hit /api/embed even when useRemoteApi=true
    const blankProof = await _getEmbeddingProof("   ", 768, true);
    expect(blankProof.source).toBe("fallback");
    expect(blankProof.degraded).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();

    // Concurrent calls with leading/trailing whitespace share one remote fetch when origin is present
    const hadSelf = "self" in globalThis;
    const prevSelf = (globalThis as Record<string, unknown>)["self"];
    (globalThis as Record<string, unknown>)["self"] = { location: { origin: "http://localhost:3000" } };
    try {
      const [w1, w2] = await Promise.all([
        _getEmbeddingProof("kota kabut", 768, true),
        _getEmbeddingProof("  kota kabut  ", 768, true),
      ]);
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(w1.source).toBe("remote");
      expect(w2.source).toBe("remote");
    } finally {
      if (hadSelf) {
        (globalThis as Record<string, unknown>)["self"] = prevSelf;
      } else {
        delete (globalThis as Record<string, unknown>)["self"];
      }
      _resetWorkerEmbeddingCircuitBreaker();
    }
  });
});


