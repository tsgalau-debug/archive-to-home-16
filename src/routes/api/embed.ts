import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { getGeminiClient } from "@/server-lib/gemini-client";
import {
  embedState,
  getCachedEmbedding,
  parseQuotaCooldownMs,
  setCachedEmbedding,
  textToVector,
} from "@/server-lib/turn-helpers";

const NonEmptyText = z.string().trim().min(1).max(50_000);

const Body = z
  .object({
    text: NonEmptyText.optional(),
    texts: z.array(NonEmptyText).min(1).max(256).optional(),
  })
  .refine((v) => v.text !== undefined || v.texts !== undefined, {
    message: 'Missing parameter "text" or "texts"',
  });

function degraded(text?: string, texts?: string[]) {
  if (texts) {
    return Response.json({
      embeddings: texts.map((t) => getCachedEmbedding(t) ?? textToVector(t)),
      degraded: true,
      quotaCooldownUntil: embedState.cooldownUntil,
    });
  }
  return Response.json({
    embedding: text ? (getCachedEmbedding(text) ?? textToVector(text)) : [],
    degraded: true,
    quotaCooldownUntil: embedState.cooldownUntil,
  });
}

export const Route = createFileRoute("/api/embed")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const parsed = Body.safeParse(await request.json().catch(() => null));
        if (!parsed.success) {
          return Response.json({ error: 'Missing or invalid parameter "text" or "texts"' }, { status: 400 });
        }
        const text = parsed.data.text;
        const texts = parsed.data.texts;
        if (Date.now() < embedState.cooldownUntil) return degraded(text, texts);

        const ai = getGeminiClient();
        const lovableKey = process.env["LOVABLE_API_KEY"]?.trim();
        if (!ai && !lovableKey) {
          return Response.json(
            {
              error:
                "GEMINI_API_KEY is not configured. Please check the attached API key in Settings > Secrets.",
            },
            { status: 500 },
          );
        }

        const list = texts ?? [text as string];
        const missing = Array.from(new Set(list.filter((t) => !getCachedEmbedding(t))));
        try {
          if (missing.length > 0) {
            if (ai) {
              const result = await ai.models.embedContent({
                model: "gemini-embedding-2",
                contents: missing,
                config: { outputDimensionality: 768 },
              });
              (result.embeddings ?? []).forEach((row, idx) => {
                const key = missing[idx];
                const vals = row.values;
                if (key && Array.isArray(vals) && vals.length > 0) {
                  setCachedEmbedding(key, vals);
                }
              });
            } else if (lovableKey) {
              const { generateEmbeddings } = await import("@lovable.dev/ai-gateway");
              const res = await generateEmbeddings({
                model: "google/gemini-embedding-2",
                input: missing,
                dimensions: 768,
              });
              for (const row of res.data ?? []) {
                const key = missing[row.index];
                const vals = row.embedding;
                if (key && Array.isArray(vals) && vals.length > 0) {
                  setCachedEmbedding(key, vals as number[]);
                }
              }
            }
          }
          if (texts) {
            return Response.json({
              embeddings: texts.map((t) => getCachedEmbedding(t) ?? textToVector(t)),
              degraded: false,
            });
          }
          return Response.json({ embedding: getCachedEmbedding(text!) ?? textToVector(text!), degraded: false });
        } catch (err) {
          const msg = err instanceof Error ? `${err.name} ${err.message}` : String(err);
          embedState.cooldownUntil = Date.now() + parseQuotaCooldownMs(msg);
          return Response.json(
            { error: msg, quotaCooldownUntil: embedState.cooldownUntil },
            { status: msg.includes("429") || msg.includes("RESOURCE_EXHAUSTED") ? 429 : 500 },
          );
        }
      },
    },
  },
});
