import { ThinkingLevel } from "@google/genai";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import {
  resolveThinkingLevelForModel,
  type AiThinkingLevel,
} from "@/game/game-state/ai-thinking-config";
import { getGeminiClient } from "@/server-lib/gemini-client";
import {
  DEFAULT_TURN_SYSTEM_INSTRUCTION,
  extractAiErrorStatus,
  turnCooldownUntil,
} from "@/server-lib/turn-helpers";

const Body = z.object({
  prompt: z.string().trim().min(1).max(400_000),
  model: z.string().max(100).optional(),
  thinkingLevel: z.string().max(20).optional(),
  systemInstruction: z.string().max(100_000).optional(),
  temperature: z.number().min(0).max(2).optional(),
});

const SDK_THINKING_LEVEL_MAP: Record<AiThinkingLevel, ThinkingLevel> = {
  minimal: ThinkingLevel.MINIMAL,
  low: ThinkingLevel.LOW,
  medium: ThinkingLevel.MEDIUM,
  high: ThinkingLevel.HIGH,
  xhigh: ThinkingLevel.XHIGH,
};

// Maps the game's model names to valid @google/genai models.
const GEMINI_MODEL_MAP: Record<string, string> = {
  "gemini-4-hydrogen": "gemini-4-hydrogen",
  "gemini-3.5-flash-lite": "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite": "gemini-3.5-flash-lite",
  "gemini-3.8-flash": "gemini-4-hydrogen",
  "gemini-3.1-pro-preview": "gemini-3.1-pro-preview",
  "gemini-flash-latest": "gemini-4-hydrogen",
};

// Maps the game's model names to the Gemini models available via Lovable AI.
const MODEL_MAP: Record<string, string> = {
  "gemini-4-hydrogen": "google/gemini-3.8-flash",
  "gemini-3.5-flash-lite": "google/gemini-3.1-flash-lite",
  "gemini-3.1-flash-lite": "google/gemini-3.1-flash-lite",
  "gemini-3.8-flash": "google/gemini-3.8-flash",
  "gemini-3.1-pro-preview": "google/gemini-3.1-pro-preview",
  "gemini-flash-latest": "google/gemini-3.8-flash",
};
type GatewayModel =
  | "google/gemini-3.1-flash-lite"
  | "google/gemini-3.8-flash"
  | "google/gemini-3.1-pro-preview";

function buildCooldownResponse(candidates: readonly string[], now: number): Response {
  const remainingList = candidates.map((m) => Math.max(0, (turnCooldownUntil.get(m) ?? 0) - now));
  const retryAfterMs = Math.max(1000, Math.min(...remainingList));
  const retryAfterSec = Math.ceil(retryAfterMs / 1000);
  return Response.json(
    {
      error: "Semua model AI sedang dalam masa jeda kuota. Silakan coba lagi sebentar.",
      retryAfterMs,
    },
    {
      status: 429,
      headers: { "Retry-After": String(retryAfterSec) },
    },
  );
}

function recordModelCooldown(modelId: string, status: number): number {
  const cooldownMs = status === 429 ? 15 * 60_000 : status === 402 ? 5 * 60_000 : 30_000;
  turnCooldownUntil.set(modelId, Date.now() + cooldownMs);
  return cooldownMs;
}

function buildErrorResponse(lastErr: unknown): Response {
  const status = extractAiErrorStatus(lastErr);
  const message =
    lastErr instanceof Error && lastErr.message.trim().length > 0
      ? lastErr.message
      : "Failed to generate turn with AI provider.";
  if (status === 429) {
    return Response.json(
      { error: message, retryAfterMs: 15 * 60_000 },
      { status: 429, headers: { "Retry-After": String(15 * 60) } },
    );
  }
  return Response.json({ error: message }, { status });
}

export const Route = createFileRoute("/api/turn")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const parsed = Body.safeParse(await request.json().catch(() => null));
        if (!parsed.success) {
          return Response.json({ error: 'Missing parameter "prompt"' }, { status: 400 });
        }
        const { prompt, model, thinkingLevel, systemInstruction, temperature } = parsed.data;
        const normalizedModel = model?.trim() ?? "";
        const sys = systemInstruction?.trim() || DEFAULT_TURN_SYSTEM_INSTRUCTION;
        const temp = temperature ?? 0.5;

        const ai = getGeminiClient();
        if (ai) {
          const requestedModel = GEMINI_MODEL_MAP[normalizedModel] ?? "gemini-4-hydrogen";
          const candidates = [requestedModel, "gemini-4-hydrogen", "gemini-3.5-flash-lite"].filter(
            (m, i, a) => a.indexOf(m) === i,
          );
          const now = Date.now();
          const active = candidates.filter((m) => (turnCooldownUntil.get(m) ?? 0) <= now);
          if (active.length === 0) {
            return buildCooldownResponse(candidates, now);
          }

          let lastErr: unknown = null;
          for (const gm of active) {
            try {
              const isGemini4 = gm.startsWith("gemini-4-");
              const effectiveLevel = resolveThinkingLevelForModel(gm, thinkingLevel);
              const sdkThinkingLevel = SDK_THINKING_LEVEL_MAP[effectiveLevel];
              const config =
                isGemini4 || effectiveLevel !== "minimal"
                  ? {
                      systemInstruction: sys,
                      thinkingConfig: { thinkingLevel: sdkThinkingLevel },
                    }
                  : {
                      systemInstruction: sys,
                      temperature: temp,
                      thinkingConfig: { thinkingLevel: sdkThinkingLevel },
                    };
              const response = await ai.models.generateContent({
                model: gm,
                contents: prompt,
                config,
              });
              const text = response.text?.trim() ?? "";
              if (text.length > 0) {
                turnCooldownUntil.delete(gm);
                return Response.json({ text });
              }
              const finishReason = response.candidates?.[0]?.finishReason;
              lastErr = new Error(
                finishReason
                  ? `Model ${gm} returned empty output (${String(finishReason)}).`
                  : `Model ${gm} returned empty output.`,
              );
            } catch (err) {
              lastErr = err;
              console.error("gemini turn failed", gm, err instanceof Error ? err.message : err);
              const status = extractAiErrorStatus(err);
              if (status !== 400) {
                recordModelCooldown(gm, status);
              }
              if (status === 400 || status === 402 || status === 403) {
                break;
              }
            }
          }

          return buildErrorResponse(lastErr);
        }

        const lovableKey = process.env["LOVABLE_API_KEY"]?.trim();
        if (!lovableKey) {
          return Response.json(
            {
              error:
                "GEMINI_API_KEY is not configured. Please check the attached API key in Settings > Secrets.",
            },
            { status: 500 },
          );
        }

        const { generateChatCompletion } = await import("@lovable.dev/ai-gateway");

        const requested = MODEL_MAP[normalizedModel] ?? "google/gemini-3.1-flash-lite";
        const all = [requested, "google/gemini-3.1-flash-lite", "google/gemini-3.8-flash"].filter(
          (m, i, a) => a.indexOf(m) === i,
        ) as GatewayModel[];
        const now = Date.now();
        const active = all.filter((m) => (turnCooldownUntil.get(m) ?? 0) <= now);
        if (active.length === 0) {
          return buildCooldownResponse(all, now);
        }

        let lastErr: unknown = null;
        for (const m of active) {
          try {
            const isGemini4 = m.includes("gemini-4-");
            const res = await generateChatCompletion({
              model: m,
              ...(isGemini4 ? {} : { temperature: temp }),
              messages: [
                { role: "system", content: sys },
                { role: "user", content: prompt },
              ],
            });
            const content = res.choices?.[0]?.message?.content;
            const text = typeof content === "string" ? content.trim() : "";
            if (text.length > 0) {
              turnCooldownUntil.delete(m);
              return Response.json({ text });
            }
            const finishReason = res.choices?.[0]?.finish_reason;
            lastErr = new Error(
              finishReason
                ? `Model ${m} returned empty output (${String(finishReason)}).`
                : `Model ${m} returned empty output.`,
            );
          } catch (err) {
            lastErr = err;
            console.error("turn generation failed", m, err instanceof Error ? err.message : err);
            const status = extractAiErrorStatus(err);
            if (status !== 400) {
              recordModelCooldown(m, status);
            }
            if (status === 400 || status === 402 || status === 403) {
              break;
            }
          }
        }

        return buildErrorResponse(lastErr);
      },
    },
  },
});
