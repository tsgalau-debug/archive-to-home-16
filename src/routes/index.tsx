import { createFileRoute } from "@tanstack/react-router";
import { ClientOnly } from "@tanstack/react-router";
import { lazy, Suspense } from "react";

// The engine (IndexedDB, Web Worker, WASM) is browser-only, so load it after hydration.
const GameApp = lazy(() => import("@/components/game/GameApp"));

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Guardian Engine — Agentic RAG Lore Sandbox" },
      {
        name: "description",
        content: "Interactive AI story simulation with agentic RAG memory, NPC worlds, timelines and topological state sync.",
      },
      { property: "og:title", content: "Guardian Engine — Agentic RAG Lore Sandbox" },
      {
        property: "og:description",
        content: "Interactive AI story simulation with agentic RAG memory, NPC worlds, timelines and topological state sync.",
      },
    ],
  }),
  component: Index,
});

function Loading() {
  return (
    <div className="flex h-[100dvh] items-center justify-center bg-zinc-950 text-zinc-400 text-xs font-mono">
      Memuat Guardian Engine…
    </div>
  );
}

function Index() {
  return (
    <ClientOnly fallback={<Loading />}>
      <Suspense fallback={<Loading />}>
        <GameApp />
      </Suspense>
    </ClientOnly>
  );
}
