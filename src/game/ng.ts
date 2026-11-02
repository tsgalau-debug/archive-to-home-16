/**
 * Minimal reactive core that mirrors the signal/inject API the game engine
 * services were written against. Any write bumps a global version so React
 * views (see useEngine) re-render.
 */
type Listener = () => void;

let globalVersion = 0;
const listeners = new Set<Listener>();
let notifyScheduled = false;

function scheduleNotify() {
  globalVersion++;
  if (notifyScheduled) return;
  notifyScheduled = true;
  queueMicrotask(() => {
    notifyScheduled = false;
    for (const l of [...listeners]) l();
    runPendingEffects();
  });
}

export function subscribeEngine(l: Listener) {
  listeners.add(l);
  return () => listeners.delete(l);
}
export function getEngineVersion() {
  return globalVersion;
}
export function tick() {
  scheduleNotify();
}

// ---- dependency tracking ----
interface Node {
  deps: Set<Source>;
  dirty: () => void;
}
interface Source {
  observers: Set<Node>;
}
let currentObserver: Node | null = null;

function track(src: Source) {
  if (currentObserver) {
    src.observers.add(currentObserver);
    currentObserver.deps.add(src);
  }
}
function trigger(src: Source) {
  for (const o of [...src.observers]) o.dirty();
}
function cleanup(node: Node) {
  for (const d of node.deps) d.observers.delete(node);
  node.deps.clear();
}

export interface Signal<T> {
  (): T;
}
export interface WritableSignal<T> extends Signal<T> {
  set(v: T): void;
  update(fn: (v: T) => T): void;
  asReadonly(): Signal<T>;
}

export function signal<T>(initial: T): WritableSignal<T> {
  let value = initial;
  const src: Source = { observers: new Set() };
  const s = (() => {
    track(src);
    return value;
  }) as WritableSignal<T>;
  s.set = (v: T) => {
    if (Object.is(v, value)) return;
    value = v;
    trigger(src);
    scheduleNotify();
  };
  s.update = (fn) => s.set(fn(value));
  s.asReadonly = () => () => s();
  return s;
}

export function computed<T>(fn: () => T): Signal<T> {
  let value: T;
  let stale = true;
  const src: Source = { observers: new Set() };
  const node: Node = {
    deps: new Set(),
    dirty: () => {
      if (!stale) {
        stale = true;
        trigger(src);
      }
    },
  };
  return () => {
    if (stale) {
      cleanup(node);
      const prev = currentObserver;
      currentObserver = node;
      try {
        value = fn();
      } finally {
        currentObserver = prev;
      }
      stale = false;
    }
    track(src);
    return value;
  };
}

const pendingEffects = new Set<() => void>();
function runPendingEffects() {
  const list = [...pendingEffects];
  pendingEffects.clear();
  for (const r of list) r();
}

export function effect(fn: () => void): { destroy(): void } {
  let alive = true;
  const node: Node = {
    deps: new Set(),
    dirty: () => {
      if (alive) {
        pendingEffects.add(run);
        scheduleNotify();
      }
    },
  };
  function run() {
    if (!alive) return;
    cleanup(node);
    const prev = currentObserver;
    currentObserver = node;
    try {
      fn();
    } finally {
      currentObserver = prev;
    }
  }
  queueMicrotask(run);
  return {
    destroy() {
      alive = false;
      cleanup(node);
    },
  };
}

export function untracked<T>(fn: () => T): T {
  const prev = currentObserver;
  currentObserver = null;
  try {
    return fn();
  } finally {
    currentObserver = prev;
  }
}

// ---- DI ----
export class ApplicationRef {
  tick() {
    tick();
  }
}
const registry = new Map<unknown, unknown>();
export function inject<T>(token: new () => T, _opts?: { optional?: boolean }): T {
  let inst = registry.get(token) as T | undefined;
  if (!inst) {
    inst = new token();
    registry.set(token, inst);
  }
  return inst;
}
export function provide<T>(token: new () => T, instance: T) {
  registry.set(token, instance);
}
export function resetInjector() {
  registry.clear();
}
