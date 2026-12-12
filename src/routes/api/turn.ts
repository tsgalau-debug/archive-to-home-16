import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { getGeminiClient } from "@/server-lib/gemini-client";
import { DEFAULT_TURN_SYSTEM_INSTRUCTION, generateFallbackTurn } from "@/server-lib/turn-helpers";

const Body = z.object({
  prompt: z.string().trim().min(1).max(400_000),
  model: z.string().max(100).optional(),
  systemInstruction: z.string().max(100_000).optional(),
  temperature: z.number().min(0).max(2).optional(),
});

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

const cooldownUntil = new Map<string, number>();

function extractErrorStatus(err: unknown): number {
  if (err && typeof err === "object" && "status" in err) {
    const status = (err as { status?: unknown }).status;
    if (typeof status === "number" && status >= 400 && status < 600) {
      return status;
    }
  }
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes("403") || msg.includes("PERMISSION_DENIED")) return 403;
  if (msg.includes("400") || msg.includes("API_KEY_INVALID")) return 400;
  if (msg.includes("429") || msg.includes("RESOURCE_EXHAUSTED")) return 429;
  if (msg.includes("404") || msg.includes("NOT_FOUND")) return 404;
  if (msg.includes("503") || msg.includes("UNAVAILABLE")) return 503;
  return 500;
}

export const Route = createFileRoute("/api/turn")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const parsed = Body.safeParse(await request.json().catch(() => null));
        if (!parsed.success) {
          return Response.json({ error: 'Missing parameter "prompt"' }, { status: 400 });
        }
        const { prompt, model, systemInstruction, temperature } = parsed.data;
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
          const active = candidates.filter((m) => (cooldownUntil.get(m) ?? 0) <= now);
          const ordered = active.length > 0 ? active : candidates;

          let lastErr: unknown = null;
          for (const gm of ordered) {
            try {
              const isGemini4 = gm.startsWith("gemini-4-");
              const response = await ai.models.generateContent({
                model: gm,
                contents: prompt,
                config: isGemini4
                  ? { systemInstruction: sys }
                  : { systemInstruction: sys, temperature: temp },
              });
              const text = response.text?.trim() ?? "";
              if (text.length > 0) {
                cooldownUntil.delete(gm);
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
              const status = extractErrorStatus(err);
              cooldownUntil.set(gm, Date.now() + (status === 429 ? 15 * 60_000 : 30_000));
              if (status === 400 || status === 403) {
                break;
              }
            }
          }

          const status = extractErrorStatus(lastErr);
          const message =
            lastErr instanceof Error ? lastErr.message : "Failed to generate turn with Gemini API.";
          return Response.json({ error: message }, { status });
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
        const active = all.filter((m) => (cooldownUntil.get(m) ?? 0) <= now);
        const candidates = active.length > 0 ? active : all;

        for (const m of candidates) {
          try {
            const res = await generateChatCompletion({
              model: m,
              temperature: temp,
              messages: [
                { role: "system", content: sys },
                { role: "user", content: prompt },
              ],
            });
            const content = res.choices?.[0]?.message?.content;
            const text = typeof content === "string" ? content : "";
            if (text.length > 0) {
              cooldownUntil.delete(m);
              return Response.json({ text });
            }
          } catch (err) {
            const name = err instanceof Error ? err.name : "";
            console.error("turn generation failed", m, err instanceof Error ? err.message : err);
            if (name === "PaymentRequiredError") {
              return Response.json({ text: generateFallbackTurn(prompt), degraded: true, reason: "credits" });
            }
            cooldownUntil.set(m, Date.now() + (name === "RateLimitError" ? 15 * 60_000 : 30_000));
          }
        }
        return Response.json({ text: generateFallbackTurn(prompt), degraded: true });
      },
    },
  },
});
