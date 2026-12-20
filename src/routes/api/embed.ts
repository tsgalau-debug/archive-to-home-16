import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { getGeminiClient } from "@/server-lib/gemini-client";
import {
  embedState,
  extractAiErrorStatus,
  getCachedEmbedding,
  parseQuotaCooldownMs,
  setCachedEmbedding,
} from "@/server-lib/turn-helpers";

const NonEmptyText = z.string().trim().min(1).max(50_000);
const MAX_BATCH_CHARS = 500_000;

const Body = z
  .object({
    text: NonEmptyText.optional(),
    texts: z.array(NonEmptyText).min(1).max(256).optional(),
  })
  .refine((v) => v.text !== undefined || v.texts !== undefined, {
    message: 'Missing parameter "text" or "texts"',
  })
  .refine(
    (v) => !v.texts || v.texts.reduce((sum, item) => sum + item.length, 0) <= MAX_BATCH_CHARS,
    {
      message: `Total batch character length exceeds ${MAX_BATCH_CHARS}`,
    },
  );

const inFlightEmbeds = new Map<string, Promise<number[]>>();

export const Route = createFileRoute("/api/embed")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const parsed = Body.safeParse(await request.json().catch(() => null));
        if (!parsed.success) {
          return Response.json(
            { error: 'Missing or invalid parameter "text" or "texts"' },
            { status: 400 },
          );
        }
        const text = parsed.data.text;
        const texts = parsed.data.texts;
        const now = Date.now();
        if (now < embedState.cooldownUntil) {
          const retryAfterMs = Math.max(1000, embedState.cooldownUntil - now);
          return Response.json(
            {
              error: "Embedding provider is on quota cooldown. Please try again shortly.",
              degraded: true,
              quotaCooldownUntil: embedState.cooldownUntil,
              retryAfterMs,
            },
            {
              status: 429,
              headers: { "Retry-After": String(Math.ceil(retryAfterMs / 1000)) },
            },
          );
        }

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
        const uniqueList = Array.from(new Set(list));
        const pendingToAwait: Array<Promise<number[]>> = [];
        const missing: string[] = [];

        for (const item of uniqueList) {
          if (getCachedEmbedding(item)) continue;
          const active = inFlightEmbeds.get(item);
          if (active) {
            pendingToAwait.push(active);
          } else {
            missing.push(item);
          }
        }

        const EMBED_CHUNK_SIZE = 64;
        const createdResolvers = new Map<
          string,
          { resolve: (vals: number[]) => void; reject: (err: unknown) => void }
        >();

        for (const key of missing) {
          let resolveFn!: (vals: number[]) => void;
          let rejectFn!: (err: unknown) => void;
          const p = new Promise<number[]>((res, rej) => {
            resolveFn = res;
            rejectFn = rej;
          });
          // Prevent unhandled rejection when no concurrent caller awaits this key
          p.catch(() => {});
          inFlightEmbeds.set(key, p);
          createdResolvers.set(key, { resolve: resolveFn, reject: rejectFn });
        }

        try {
          if (missing.length > 0) {
            for (let offset = 0; offset < missing.length; offset += EMBED_CHUNK_SIZE) {
              const batch = missing.slice(offset, offset + EMBED_CHUNK_SIZE);
              if (ai) {
                const result = await ai.models.embedContent({
                  model: "gemini-embedding-2",
                  contents: batch,
                  config: { outputDimensionality: 768 },
                });
                (result.embeddings ?? []).forEach((row, idx) => {
                  const key = batch[idx];
                  const vals = row.values;
                  if (key && Array.isArray(vals) && vals.length > 0) {
                    setCachedEmbedding(key, vals);
                    createdResolvers.get(key)?.resolve(vals);
                  }
                });
              } else if (lovableKey) {
                const { generateEmbeddings } = await import("@lovable.dev/ai-gateway");
                const res = await generateEmbeddings({
                  model: "google/gemini-embedding-2",
                  input: batch,
                  dimensions: 768,
                });
                for (const row of res.data ?? []) {
                  const key = batch[row.index];
                  const vals = row.embedding;
                  if (key && Array.isArray(vals) && vals.length > 0) {
                    const numVals = vals as number[];
                    setCachedEmbedding(key, numVals);
                    createdResolvers.get(key)?.resolve(numVals);
                  }
                }
              }
            }

            for (const key of missing) {
              if (!getCachedEmbedding(key)) {
                throw new Error("Embedding provider returned empty embedding values.");
              }
            }
          }

          if (pendingToAwait.length > 0) {
            await Promise.all(pendingToAwait);
          }

          if (list.some((item) => !getCachedEmbedding(item))) {
            throw new Error("Embedding provider returned empty embedding values.");
          }

          if (texts) {
            return Response.json({
              embeddings: texts.map((t) => getCachedEmbedding(t)!),
              degraded: false,
            });
          }
          return Response.json({ embedding: getCachedEmbedding(text!)!, degraded: false });
        } catch (err) {
          for (const handlers of createdResolvers.values()) {
            handlers.reject(err);
          }
          const msg = err instanceof Error ? `${err.name} ${err.message}` : String(err);
          const status = extractAiErrorStatus(err);
          const isQuotaError =
            status === 429 ||
            status === 503 ||
            /quota|resource_exhausted|rate.?limit|429/i.test(msg);
          const cooldownMs = isQuotaError ? parseQuotaCooldownMs(msg) : 0;
          if (isQuotaError && cooldownMs > 0) {
            embedState.cooldownUntil = Date.now() + cooldownMs;
          }
          const init: ResponseInit =
            status === 429
              ? {
                  status,
                  headers: { "Retry-After": String(Math.ceil(cooldownMs / 1000)) },
                }
              : { status };
          return Response.json(
            {
              error: msg,
              degraded: true,
              ...(isQuotaError
                ? {
                    quotaCooldownUntil: embedState.cooldownUntil,
                    retryAfterMs: cooldownMs,
                  }
                : {}),
            },
            init,
          );
        } finally {
          for (const key of createdResolvers.keys()) {
            inFlightEmbeds.delete(key);
          }
        }
      },
    },
  },
});
