import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  buildKnowledgeGraphDocKey,
  isDocActiveInOtherWorld,
  planStaleDocReconciliation,
  selectScopedPresetLorebookEntries,
  type ActiveWorldWeightView,
} from '../../game/rag/kg-sync-helper';
import { BaseIndexer, type DocumentHeader, type IndexedChunk } from '../../game/rag/base-indexer';
import { RetrievalPipeline } from '../../game/rag/hybrid-pipeline';
import { rebuildPipelineFromIndexer } from '../../game/rag/pipeline-bridge';
import { hashTerm } from './rag-test-helpers';
import { provide, resetInjector, signal } from '../../game/ng';
import { GameStateService } from '../../game/game-state.service';
import { LoreEngineService } from '../../game/rag/lore-engine.service';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

function makeChunk(id: string, docId: string, text: string): IndexedChunk {
  const words = text.toLowerCase().match(/\b\w+\b/g) || [];
  const tf = new Map<string, number>();
  const freq: Record<string, number> = {};
  for (const w of words) freq[w] = (freq[w] || 0) + 1;
  const maxF = Math.max(...Object.values(freq), 1);
  for (const [k, v] of Object.entries(freq)) tf.set(k, v / maxF);

  return {
    id,
    docId,
    text,
    termFreq: tf,
    modifiedAt: Date.now(),
  };
}

function fakeHash(value: string): string {
  let h = 2166136261;
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

describe('RAG Knowledge Graph Sync Helper', () => {
  it('builds stable kg_ doc keys distinguishing entity and fact', () => {
    const k1 = buildKnowledgeGraphDocKey('Hukum Pelabuhan', 'Dilarang berlayar saat kabut merah', fakeHash);
    const k2 = buildKnowledgeGraphDocKey('Hukum Pelabuhan', 'Dilarang berlayar saat kabut merah', fakeHash);
    const k3 = buildKnowledgeGraphDocKey('Hukum Pelabuhan', 'Boleh berlayar siang hari', fakeHash);
    const k4 = buildKnowledgeGraphDocKey('Hukum Kota', 'Dilarang berlayar saat kabut merah', fakeHash);

    expect(k1.startsWith('kg_Hukum Pelabuhan_')).toBe(true);
    expect(k1).toBe(k2);
    expect(k1).not.toBe(k3);
    expect(k1).not.toBe(k4);
  });

  describe('planStaleDocReconciliation', () => {
    it('unbinds and purges deleted/edited kg_ docs in single-world mode', () => {
      const docIdMap = new Map<string, number>([
        ['kg_Hukum_old', 0],
        ['kg_Hukum_new', 1],
        ['static_Auralis', 2],
      ]);
      const multiWorld: ActiveWorldWeightView = {
        maxWorlds: 4,
        active: [1, 0, 0, 0],
        worlds: [{ docWeights: [1.0, 1.0, 1.5] }, null, null, null],
      };
      const activeKeys = new Set(['kg_Hukum_new']);

      const plan = planStaleDocReconciliation(docIdMap, 'kg_', activeKeys, multiWorld, 0);

      expect(plan.unbindIds).toEqual([{ docKey: 'kg_Hukum_old', docId: 0 }]);
      expect(plan.purgeDocs).toEqual([{ docKey: 'kg_Hukum_old', docId: 0 }]);
    });

    it('unbinds without purging when another active branch still references the doc', () => {
      const docIdMap = new Map<string, number>([
        ['kg_Relic_v1', 0],
        ['kg_Relic_v2', 1],
      ]);
      const multiWorld: ActiveWorldWeightView = {
        maxWorlds: 4,
        active: [1, 1, 0, 0],
        worlds: [
          { docWeights: [1.0, 0] }, // trunk still keeps docId 0 alive
          { docWeights: [0.8, 1.0] }, // branch 1 replaces v1 with v2
          null,
          null,
        ],
      };

      expect(isDocActiveInOtherWorld(0, multiWorld, 1)).toBe(true);
      expect(isDocActiveInOtherWorld(0, multiWorld, 0)).toBe(true);

      const plan = planStaleDocReconciliation(docIdMap, 'kg_', new Set(['kg_Relic_v2']), multiWorld, 1);

      expect(plan.unbindIds).toEqual([{ docKey: 'kg_Relic_v1', docId: 0 }]);
      expect(plan.purgeDocs).toEqual([]);
    });

    it('purges doc when the only other world holding weight is inactive/pruned', () => {
      const docIdMap = new Map<string, number>([['kg_Ghost_1', 3]]);
      const multiWorld: ActiveWorldWeightView = {
        maxWorlds: 4,
        active: [1, 0, 0, 0], // slot 1 pruned
        worlds: [
          { docWeights: [0, 0, 0, 0.9] },
          { docWeights: [0, 0, 0, 1.0] },
          null,
          null,
        ],
      };

      const plan = planStaleDocReconciliation(docIdMap, 'kg_', new Set(), multiWorld, 0);

      expect(plan.unbindIds).toEqual([{ docKey: 'kg_Ghost_1', docId: 3 }]);
      expect(plan.purgeDocs).toEqual([{ docKey: 'kg_Ghost_1', docId: 3 }]);
    });

    it('does not touch docs with a different prefix', () => {
      const docIdMap = new Map<string, number>([
        ['static_Auralis', 0],
        ['ep_123', 1],
        ['kg_Removed', 2],
      ]);
      const multiWorld: ActiveWorldWeightView = {
        maxWorlds: 2,
        active: [1, 0],
        worlds: [{ docWeights: [1.5, 0.8, 1.0] }, null],
      };

      const plan = planStaleDocReconciliation(docIdMap, 'kg_', new Set(), multiWorld, 0);

      expect(plan.unbindIds).toEqual([{ docKey: 'kg_Removed', docId: 2 }]);
      expect(plan.purgeDocs).toEqual([{ docKey: 'kg_Removed', docId: 2 }]);
    });
  });

  describe('selectScopedPresetLorebookEntries', () => {
    const sampleLorebook = {
      Auralis: 'Kerajaan cahaya di barat',
      Yamato: 'Kepulauan baja di timur',
      'Sektor 7': 'Lorong neon bawah tanah',
      Kosong: '   ',
    };

    it('returns empty array for custom stories with empty or missing activeLoreKeys', () => {
      expect(selectScopedPresetLorebookEntries(sampleLorebook, [])).toEqual([]);
      expect(selectScopedPresetLorebookEntries(sampleLorebook, null)).toEqual([]);
      expect(selectScopedPresetLorebookEntries(sampleLorebook, undefined)).toEqual([]);
    });

    it('returns only matching activeLoreKeys (case-insensitive, trimmed)', () => {
      const selected = selectScopedPresetLorebookEntries(sampleLorebook, ['  auralis ', 'SEKTOR 7', 'Kosong']);
      expect(selected).toEqual([
        ['Auralis', 'Kerajaan cahaya di barat'],
        ['Sektor 7', 'Lorong neon bawah tanah'],
      ]);
    });

    it('excludes preset entries overridden by non-empty knowledgeGraph facts', () => {
      const selected = selectScopedPresetLorebookEntries(
        sampleLorebook,
        ['Auralis', 'Yamato'],
        {
          auralis: ['Auralis kini telah menjadi republik'],
          Yamato: [], // empty array does not override
        }
      );
      expect(selected).toEqual([['Yamato', 'Kepulauan baja di timur']]);
    });
  });

  describe('BaseIndexer purge + CSR rebuild integration', () => {
    it('removes deleted kg_ docs from BM25 and CSR, and allows clean re-indexing', async () => {
      const indexer = new BaseIndexer({ maxDocs: 64, maxResults: 16 });
      const pipeline = new RetrievalPipeline(256, 64, 16, 32, 10, 10, 3);
      const docIdMap = new Map<string, number>();
      const chunkMap = new Map<string, IndexedChunk>();
      const resolveChunks = async (ids: string[]) =>
        ids.map((id) => chunkMap.get(id)).filter((c): c is IndexedChunk => c !== undefined);

      const oldKey = buildKnowledgeGraphDocKey('Hukum Pelabuhan', 'Dilarang berlayar saat kabut merah', fakeHash);
      const oldText = '[Hukum Pelabuhan] Dilarang berlayar saat kabut merah';
      const oldChunk = makeChunk(`${oldKey}_0`, oldKey, oldText);
      chunkMap.set(oldChunk.id, oldChunk);
      indexer.indexDocument(
        { id: oldKey, chunkIds: [oldChunk.id], metadata: {}, modifiedAt: 1, accessCount: 0 } as DocumentHeader,
        [oldChunk]
      );
      docIdMap.set(oldKey, 0);
      rebuildPipelineFromIndexer(indexer, pipeline, docIdMap, 256, 64, hashTerm);

      expect(indexer.hasTerm('kabut')).toBe(true);
      const before = await indexer.retrieve(
        { terms: ['kabut', 'merah'], filters: {}, fieldBoost: {}, maxResults: 10, minScore: 0.01 },
        resolveChunks
      );
      expect(before.length).toBeGreaterThan(0);

      // Delete old doc & rebuild CSR
      indexer.deleteDocument(oldKey);
      chunkMap.delete(oldChunk.id);
      docIdMap.delete(oldKey);
      rebuildPipelineFromIndexer(indexer, pipeline, docIdMap, 256, 64, hashTerm);

      const afterDelete = await indexer.retrieve(
        { terms: ['kabut', 'merah'], filters: {}, fieldBoost: {}, maxResults: 10, minScore: 0.01 },
        resolveChunks
      );
      expect(afterDelete.length).toBe(0);
      expect(pipeline.invLists.data).toBe(0);

      // Re-add the same fact later in the session
      const reChunk = makeChunk(`${oldKey}_1`, oldKey, oldText);
      chunkMap.set(reChunk.id, reChunk);
      indexer.indexDocument(
        { id: oldKey, chunkIds: [reChunk.id], metadata: {}, modifiedAt: 2, accessCount: 0 } as DocumentHeader,
        [reChunk]
      );
      docIdMap.set(oldKey, 1);
      rebuildPipelineFromIndexer(indexer, pipeline, docIdMap, 256, 64, hashTerm);

      const afterReAdd = await indexer.retrieve(
        { terms: ['kabut', 'merah'], filters: {}, fieldBoost: {}, maxResults: 10, minScore: 0.01 },
        resolveChunks
      );
      expect(afterReAdd.length).toBeGreaterThan(0);
      expect(pipeline.invLists.data).toBeGreaterThan(0);
    });
  });

  describe('LoreEngineService pending sync queue & delegation', () => {
    const originalWorker = globalThis.Worker;

    interface PostedMsg {
      id: number;
      action: string;
      payload?: Record<string, unknown>;
    }

    let postedMessages: PostedMsg[] = [];
    let workerInstance: {
      onmessage: ((ev: { data: unknown }) => void) | null;
      postMessage: (msg: PostedMsg) => void;
      terminate: () => void;
    } | null = null;

    beforeEach(() => {
      resetInjector();
      postedMessages = [];
      workerInstance = null;

      let capturedOnMessage: ((ev: { data: unknown }) => void) | null = null;
      workerInstance = {
        get onmessage() {
          return capturedOnMessage;
        },
        set onmessage(fn) {
          capturedOnMessage = fn;
        },
        postMessage(msg: PostedMsg) {
          postedMessages.push(msg);
        },
        terminate() {
          // noop
        },
      };

      class FakeWorker {
        set onmessage(fn: ((ev: { data: unknown }) => void) | null) {
          capturedOnMessage = fn;
        }
        get onmessage() {
          return capturedOnMessage;
        }
        postMessage(msg: PostedMsg) {
          postedMessages.push(msg);
        }
        terminate() {
          // noop
        }
      }

      globalThis.Worker = FakeWorker as unknown as typeof Worker;
    });

    afterEach(() => {
      globalThis.Worker = originalWorker;
      resetInjector();
    });

    it('queues refreshDynamicContext when worker is not ready and flushes with activeLoreKeys after init', async () => {
      const mockGameState = {
        activeStoryId: signal('custom_1'),
        isLoaded: signal(false),
        activeLoreKeys: ['Pelabuhan'],
        knowledgeGraph: { Pelabuhan: ['Dilarang berlayar malam'] },
        knowledgeWeights: {},
        chronicle: [],
        logs: [],
        timelineDagState: null,
        timelineSnapshots: {},
        rlPolicySnapshot: null,
        registerResetHook: vi.fn(),
        registerStorySwitchHook: vi.fn(),
      } as unknown as GameStateService;

      provide(GameStateService, mockGameState);
      const service = new LoreEngineService();

      expect(service.isReady()).toBe(false);
      // Init message should include activeLoreKeys and knowledgeGraph
      expect(postedMessages).toHaveLength(1);
      expect(postedMessages[0]?.action).toBe('init');
      expect(postedMessages[0]?.payload?.['activeLoreKeys']).toEqual(['Pelabuhan']);
      expect(postedMessages[0]?.payload?.['knowledgeGraph']).toEqual({
        Pelabuhan: ['Dilarang berlayar malam'],
      });

      // Call refreshDynamicContext BEFORE worker finishes init — must queue, not drop
      await service.refreshDynamicContext();
      expect(postedMessages.filter((m) => m.action === 'sync')).toHaveLength(0);

      // Update lore before init completes to ensure flushed sync sends latest state
      mockGameState.knowledgeGraph = { Pelabuhan: ['Dilarang berlayar malam', 'Pajak naik 10%'] };

      // Resolve worker init
      const initId = postedMessages[0]!.id;
      workerInstance!.onmessage?.({ data: { id: initId, result: { ready: true, dag: null } } });

      // Wait microtasks for flush
      await Promise.resolve();
      await Promise.resolve();

      const syncMsgs = postedMessages.filter((m) => m.action === 'sync');
      expect(syncMsgs).toHaveLength(1);
      expect(syncMsgs[0]?.payload?.['activeLoreKeys']).toEqual(['Pelabuhan']);
      expect(syncMsgs[0]?.payload?.['kg']).toEqual({
        Pelabuhan: ['Dilarang berlayar malam', 'Pajak naik 10%'],
      });
    });

    it('delegates syncKnowledgeGraph and syncEpisodicMemory to refreshDynamicContext', async () => {
      const mockGameState = {
        activeStoryId: signal('story_2'),
        isLoaded: signal(false),
        activeLoreKeys: [],
        knowledgeGraph: {},
        knowledgeWeights: {},
        chronicle: [],
        logs: [],
        timelineDagState: null,
        timelineSnapshots: {},
        rlPolicySnapshot: null,
        registerResetHook: vi.fn(),
        registerStorySwitchHook: vi.fn(),
      } as unknown as GameStateService;

      provide(GameStateService, mockGameState);
      const service = new LoreEngineService();
      const refreshSpy = vi.spyOn(service, 'refreshDynamicContext').mockResolvedValue();

      await service.syncKnowledgeGraph();
      await service.syncEpisodicMemory();

      expect(refreshSpy).toHaveBeenCalledTimes(2);
    });

    it('NpcMap.saveCustomNpc invokes loreEngine.refreshDynamicContext()', () => {
      const npcMapSource = readFileSync(resolve('src/components/game/NpcMap.tsx'), 'utf8');
      const saveBlockMatch = npcMapSource.match(/function\s+saveCustomNpc\s*\([^)]*\)\s*\{[\s\S]*?\n {2}\}/);
      expect(saveBlockMatch).not.toBeNull();
      expect(saveBlockMatch![0]).toContain('gameState.upsertCustomNpc(');
      expect(saveBlockMatch![0]).toContain('loreEngine.refreshDynamicContext()');
    });
  });
});
