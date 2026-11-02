import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { DEFAULT_TURN_SYSTEM_INSTRUCTION, generateFallbackTurn } from "@/server-lib/turn-helpers";

const Body = z.object({
  prompt: z.string().min(1).max(400_000),
  model: z.string().max(100).optional(),
  systemInstruction: z.string().max(100_000).optional(),
  temperature: z.number().min(0).max(2).optional(),
});

// Maps the game's model names to the Gemini models available via Lovable AI.
const MODEL_MAP: Record<string, string> = {
  "gemini-3.5-flash-lite": "google/gemini-3.1-flash-lite",
  "gemini-3.1-flash-lite": "google/gemini-3.1-flash-lite",
  "gemini-3.8-flash": "google/gemini-3.8-flash",
  "gemini-3.1-pro-preview": "google/gemini-3.1-pro-preview",
  "gemini-flash-latest": "google/gemini-3.5-flash",
};
type GatewayModel =
  | "google/gemini-3.1-flash-lite"
  | "google/gemini-3.8-flash"
  | "google/gemini-3.1-pro-preview"
  | "google/gemini-3.5-flash";

const cooldownUntil = new Map<string, number>();

export const Route = createFileRoute("/api/turn")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const parsed = Body.safeParse(await request.json().catch(() => null));
        if (!parsed.success) {
          return Response.json({ error: 'Missing parameter "prompt"' }, { status: 400 });
        }
        const { prompt, model, systemInstruction, temperature } = parsed.data;
        const { generateChatCompletion } = await import("@lovable.dev/ai-gateway");

        const requested = MODEL_MAP[model ?? ""] ?? "google/gemini-3.1-flash-lite";
        const all = [requested, "google/gemini-3.1-flash-lite", "google/gemini-3.8-flash", "google/gemini-3.5-flash"].filter(
          (m, i, a) => a.indexOf(m) === i,
        ) as GatewayModel[];
        const now = Date.now();
        const active = all.filter((m) => (cooldownUntil.get(m) ?? 0) <= now);
        const candidates = active.length > 0 ? active : all;

        for (const m of candidates) {
          try {
            const res = await generateChatCompletion({
              model: m,
              temperature: temperature ?? 0.5,
              messages: [
                { role: "system", content: systemInstruction || DEFAULT_TURN_SYSTEM_INSTRUCTION },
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
