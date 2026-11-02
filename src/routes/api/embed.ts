import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import {
  embedState,
  getCachedEmbedding,
  parseQuotaCooldownMs,
  setCachedEmbedding,
  textToVector,
} from "@/server-lib/turn-helpers";

const Body = z.object({
  text: z.string().max(50_000).optional(),
  texts: z.array(z.string().max(50_000)).max(256).optional(),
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
        const text = parsed.success && parsed.data.text ? parsed.data.text : undefined;
        const texts = parsed.success ? parsed.data.texts : undefined;
        if (!text && !texts) {
          return Response.json({ error: 'Missing parameter "text" or "texts"' }, { status: 400 });
        }
        if (Date.now() < embedState.cooldownUntil) return degraded(text, texts);

        const list = texts ?? [text as string];
        const missing = list.filter((t) => !getCachedEmbedding(t));
        try {
          if (missing.length > 0) {
            const { generateEmbeddings } = await import("@lovable.dev/ai-gateway");
            const res = await generateEmbeddings({
              model: "google/gemini-embedding-2",
              input: missing,
              dimensions: 768,
            });
            for (const row of res.data ?? []) {
              const vals = row.embedding;
              if (Array.isArray(vals) && vals.length > 0) {
                setCachedEmbedding(missing[row.index] ?? "", vals as number[]);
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
          return degraded(text, texts);
        }
      },
    },
  },
});
