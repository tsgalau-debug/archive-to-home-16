<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Game engine lives in src/game (ported Angular services) and uses the signal/inject shim in src/game/ng.ts; React views subscribe via hooks in src/game/react.ts. Why: keeps the large engine code unchanged from the original.
- The game UI is client-only (ClientOnly + lazy in src/routes/index.tsx). Why: the engine needs IndexedDB, Web Workers and WASM.
- Repository work contracts are governed by root AGENTS.yml; scoped AGENTS.yml files narrow the rules, while responsibility-specific reference files carry detail.
