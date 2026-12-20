import { Fragment, useEffect, useState } from "react";
import { useEngine, useGameState, useLoreEngine } from "@/game/react";
import { Icon } from "./Icon";
import type { TimelineNode, WhatIfScenarioData } from "@/game/rag/timeline-dag";
import type { MergeResult } from "@/game/rag/world-merge-resolver";

export function TimelineExplorer() {

  const loreEngine = useLoreEngine();
  const gameState = useGameState();
  const engine = useEngine();
  const processing = engine.isProcessing();

  const dagState = loreEngine.timelineState;

  // Fork state
  const [showForkModal, setShowForkModal] = useState(false);
  const [forkName, setForkName] = useState('');
  const [forkNotes, setForkNotes] = useState('');
  const [forkSwitchImmediately, setForkSwitchImmediately] = useState(true);

  // What-If state
  const [showWhatIfModal, setShowWhatIfModal] = useState(false);
  const [whatIfPrompt, setWhatIfPrompt] = useState('');
  const [isSimulating, setIsSimulating] = useState(false);
  const [simulationResult, setSimulationResult] = useState<WhatIfScenarioData | null>(null);

  // Merge state
  const [selectedMergeNode, setSelectedMergeNode] = useState<TimelineNode | null>(null);
  const [mergeTrunkPriority, setMergeTrunkPriority] = useState(true);
  const [activeMergeReport, setActiveMergeReport] = useState<MergeResult | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => { refreshState(); }, [loreEngine]);

  function refreshState() {
    void loreEngine.fetchTimelineState();
  }

  function isNodeActive(nodeId: string): boolean {
    const activeId = dagState()?.activeTimelineId || gameState.activeTimelineId() || 'trunk';
    return activeId === nodeId;
  }

  function activeNodeName(): string {
    const activeId = dagState()?.activeTimelineId || gameState.activeTimelineId() || 'trunk';
    const node = dagState()?.nodes.find(n => n.id === activeId);
    return node ? node.name : 'Realitas Utama (Trunk)';
  }

  function countActiveBranches(): number {
    return (dagState()?.nodes || []).filter(
      n => n.id !== 'trunk' && (n.status === 'active' || n.status === 'simulating')
    ).length;
  }

  function getBranchSnapshotSummary(nodeId: string): { turns: number; location: string; kgCount: number; npcCount: number } {
    const isActive = isNodeActive(nodeId);
    const snap = isActive
      ? gameState.captureCurrentBranchSnapshot()
      : (gameState.timelineSnapshots?.[nodeId] ?? gameState.timelineSnapshots?.['trunk']);

    if (!snap) {
      return {
        turns: gameState.chronicle.length,
        location: gameState.mcState.locationName || 'Titik Awal',
        kgCount: Object.keys(gameState.knowledgeGraph || {}).length,
        npcCount: Object.keys(gameState.npcStates || {}).length
      };
    }

    let factTotal = 0;
    for (const facts of Object.values(snap.knowledgeGraph || {})) {
      if (Array.isArray(facts)) factTotal += facts.length;
    }

    return {
      turns: Array.isArray(snap.chronicle) ? snap.chronicle.length : 0,
      location: snap.mcState?.locationName || 'Titik Awal',
      kgCount: factTotal,
      npcCount: Object.keys(snap.npcStates || {}).length
    };
  }

  // Fork Handlers
  function openForkModal() {
    setForkName(`Cabang Giliran ${gameState.turnCount}`);
    setForkNotes('');
    setForkSwitchImmediately(true);
    setShowForkModal(true);
  }

  function closeForkModal() {
    setShowForkModal(false);
  }

  async function executeFork() {
    if (engine.isProcessing() || !forkName.trim()) return;
    setActionError(null);
    try {
      const activeId = dagState()?.activeTimelineId || gameState.activeTimelineId() || 'trunk';
      await loreEngine.forkTimeline(
        activeId,
        forkName.trim(),
        gameState.turnCount,
        forkNotes.trim(),
        forkSwitchImmediately
      );
      closeForkModal();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      setActionError(`Gagal membuat cabang: ${msg}`);
    }
  }

  // What-If Handlers
  function openWhatIfModal() {
    setWhatIfPrompt('');
    setSimulationResult(null);
    setShowWhatIfModal(true);
  }

  function closeWhatIfModal() {
    setShowWhatIfModal(false);
  }

  async function executeWhatIfSimulation() {
    if (!whatIfPrompt.trim()) return;
    setIsSimulating(true);
    try {
      const activeId = dagState()?.activeTimelineId || gameState.activeTimelineId() || 'trunk';
      const res = await loreEngine.simulateWhatIf(
        whatIfPrompt.trim(),
        activeId,
        gameState.turnCount,
        false
      );
      setSimulationResult(res.scenario);
    } catch (e: unknown) {
      console.error('Simulation error:', e);
    } finally {
      setIsSimulating(false);
    }
  }

  async function materializeWhatIfBranch() {
    const sim = simulationResult;
    if (!sim || engine.isProcessing()) return;
    try {
      const activeId = dagState()?.activeTimelineId || gameState.activeTimelineId() || 'trunk';
      const shortTitle = sim.prompt.length > 28 ? `${sim.prompt.slice(0, 28)}...` : sim.prompt;
      await loreEngine.forkTimeline(
        activeId,
        `What-If: ${shortTitle}`,
        gameState.turnCount,
        sim.projectedImpact,
        true
      );
      closeWhatIfModal();
    } catch (e: unknown) {
      console.error('Materialize What-If branch error:', e);
    }
  }

  function resolveMergeTarget(node: TimelineNode): { id: string; name: string } {
    const parentId = node.parentTimelineId || 'trunk';
    const parentNode = (dagState()?.nodes || []).find((n) => n.id === parentId && n.status !== 'pruned');
    if (parentNode) {
      return { id: parentNode.id, name: parentNode.name };
    }
    return { id: 'trunk', name: 'Realitas Utama (Trunk)' };
  }

  // Merge Handlers
  function openMergeModal(node: TimelineNode) {
    setActionError(null);
    setSelectedMergeNode(node);
    setActiveMergeReport(null);
  }

  function closeMergeModal() {
    setSelectedMergeNode(null);
    setActiveMergeReport(null);
    refreshState();
  }

  async function executeMerge(branchId: string) {
    if (engine.isProcessing()) return;
    setActionError(null);
    try {
      const node = (dagState()?.nodes || []).find((n) => n.id === branchId) ?? selectedMergeNode;
      const targetId = node ? resolveMergeTarget(node).id : 'trunk';
      const res = await loreEngine.mergeTimeline(
        branchId,
        targetId,
        0.15,
        mergeTrunkPriority
      );
      setActiveMergeReport(res.mergeResult);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      setActionError(`Gagal melakukan merge timeline: ${msg}`);
    }
  }

  // Switch & Prune
  async function switchTimeline(id: string) {
    if (engine.isProcessing()) return;
    setActionError(null);
    try {
      await loreEngine.switchActiveTimeline(id);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      setActionError(`Gagal berpindah timeline: ${msg}`);
    }
  }

  async function pruneTimeline(id: string) {
    if (engine.isProcessing()) return;
    setActionError(null);
    try {
      await loreEngine.pruneTimeline(id);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      setActionError(`Gagal menghapus cabang: ${msg}`);
    }
  }

  // Style Helpers
  function getNodeRowClass(node: TimelineNode): string {
    if (isNodeActive(node.id)) {
      return 'bg-emerald-950/15';
    }
    if (node.status === 'merged') {
      return 'bg-zinc-950/50 opacity-60';
    }
    if (node.status === 'simulating') {
      return 'bg-purple-950/10 hover:bg-zinc-900/50';
    }
    return 'hover:bg-zinc-900/40';
  }

  function getNodeIcon(node: TimelineNode): string {
    if (node.id === 'trunk') return 'flare';
    if (node.status === 'merged') return 'merge_type';
    if (node.status === 'simulating') return 'science';
    return 'call_split';
  }

  function getNodeIconColor(node: TimelineNode): string {
    if (node.id === 'trunk') return 'text-amber-400';
    if (node.status === 'merged') return 'text-zinc-500';
    if (node.status === 'simulating') return 'text-purple-400';
    return 'text-cyan-400';
  }

  function formatSuggestedAction(action: WhatIfScenarioData['suggestedAction']): string {
    switch (action) {
      case 'destructive_retcon':
        return 'Risiko Retcon Tinggi';
      case 'high_paradox_risk':
        return 'Risiko Paradoks Sedang';
      case 'safe_to_branch':
      default:
        return 'Aman Dicabangkan';
    }
  }

  function getRiskBadgeClass(action: WhatIfScenarioData['suggestedAction']): string {
    switch (action) {
      case 'destructive_retcon':
        return 'bg-red-950/60 text-red-300 border border-red-800/60';
      case 'high_paradox_risk':
        return 'bg-amber-950/60 text-amber-300 border border-amber-800/60';
      case 'safe_to_branch':
      default:
        return 'bg-emerald-950/60 text-emerald-300 border border-emerald-800/60';
    }
  }

return (<>

    <div className="bg-zinc-950 text-zinc-200 flex flex-col divide-y divide-zinc-800/80 max-w-5xl w-full mx-auto">

      <div className="pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <Icon className="text-purple-400 !w-[15px] !h-[15px] !text-[15px] shrink-0" name="account_tree" />
          <h2 className="text-xs font-semibold text-zinc-100 truncate">
            Multi-World Timeline Explorer
          </h2>
          <span aria-hidden="true" className="text-zinc-700 hidden sm:inline select-none">·</span>
          <span className="text-[11px] font-mono text-zinc-500 hidden sm:inline">
            DAG · State Snapshot · 3-Way Merge
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={processing}
            onClick={() => { openForkModal(); }}
            className="px-3 py-1.5 rounded-sm bg-purple-500/15 hover:bg-purple-500/25 disabled:opacity-40 border border-purple-500/40 text-purple-200 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            <Icon className="!w-3.5 !h-3.5 !text-[14px]" name="call_split" />
            Fork Garis Waktu
          </button>
          <button
            type="button"
            onClick={() => { openWhatIfModal(); }}
            className="px-3 py-1.5 rounded-sm bg-zinc-900 hover:bg-zinc-800 text-amber-300 border border-zinc-700/80 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Icon className="!w-3.5 !h-3.5 !text-[14px]" name="psychology" />
            What-If Sandbox
          </button>
        </div>
      </div>


      <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-zinc-800/80">
        <div className="px-4 py-3 flex flex-col gap-0.5">
          <span className="text-[11px] text-zinc-400">Realitas Aktif</span>
          <span className="text-xs font-semibold text-emerald-400 truncate">{activeNodeName()}</span>
        </div>
        <div className="px-4 py-3 flex flex-col gap-0.5">
          <span className="text-[11px] text-zinc-400">Koherensi Trunk</span>
          <span className="text-xs font-semibold text-amber-400 font-mono tabular-nums">{((dagState()?.trunkCoherence ?? 1) * 100).toFixed(1)}%</span>
        </div>
        <div className="px-4 py-3 flex flex-col gap-0.5">
          <span className="text-[11px] text-zinc-400">Slot Memori Dunia</span>
          <span className="text-xs font-semibold text-zinc-200 font-mono tabular-nums">{dagState()?.usedWorldSlots ?? 1} / {dagState()?.totalWorldSlots ?? 8}</span>
        </div>
        <div className="px-4 py-3 flex flex-col gap-0.5">
          <span className="text-[11px] text-zinc-400">Cabang Paralel Aktif</span>
          <span className="text-xs font-semibold text-cyan-400 font-mono tabular-nums">{countActiveBranches()}</span>
        </div>
      </div>

      
      <div className="flex flex-col divide-y divide-zinc-800/60">
        <div className="px-5 py-2.5 flex items-center justify-between bg-zinc-900/20">
          <span className="text-xs font-semibold text-zinc-300 flex items-center gap-1.5">
            <Icon className="!w-4 !h-4 !text-[16px] text-purple-400" name="device_hub" />
            Daftar Cabang Realitas & Snapshot State
          </span>
          <button
            type="button"
            onClick={() => { refreshState(); }}
            className="text-xs text-zinc-400 hover:text-zinc-200 flex items-center gap-1 cursor-pointer"
          >
            <Icon className="!w-3.5 !h-3.5 !text-[14px]" name="refresh" />
            Segarkan
          </button>
        </div>

        
        <div className="divide-y divide-zinc-800/60">
          {(dagState()?.nodes || []).map((node) => <Fragment key={node.id}>
            {node.status !== 'pruned' && <>
              {(() => { const snapSummary = getBranchSnapshotSummary(node.id); return <>
              <div
                className={"px-5 py-3.5 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 " + (getNodeRowClass(node))}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <Icon className={"!w-4 !h-4 !text-[16px] mt-0.5 shrink-0 " + (getNodeIconColor(node))} name={getNodeIcon(node)} />
                  <div className="flex flex-col gap-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-sm text-zinc-100">{node.name}</span>
                      {isNodeActive(node.id) && <>
                        <span aria-hidden="true" className="text-zinc-600 text-xs">·</span>
                        <span className="text-[10px] font-mono font-semibold text-emerald-400 uppercase tracking-wider">
                          AKTIF
                        </span>
                      </>}
                      <span className="text-[11px] font-mono text-zinc-400 tabular-nums">
                        Slot #{node.worldSlot} · Fork Giliran {node.forkTurn}
                      </span>
                      {node.status === 'merged' && <>
                        <span className="text-[10px] font-mono text-amber-400">
                          [Telah Di-Merge ke Trunk]
                        </span>
                      </>}
                    </div>
                    <p className="text-xs text-zinc-400 leading-relaxed">{node.notes || 'Tidak ada catatan cabang.'}</p>

                    
                    <div className="flex items-center gap-3 text-[11px] font-mono text-zinc-400 tabular-nums pt-0.5">
                      <span>Babak: <strong className="text-zinc-200">{snapSummary.turns}</strong></span>
                      <span className="text-zinc-700">·</span>
                      <span>Lokasi: <strong className="text-zinc-200">{snapSummary.location}</strong></span>
                      <span className="text-zinc-700">·</span>
                      <span>Fakta KG: <strong className="text-zinc-200">{snapSummary.kgCount}</strong></span>
                      <span className="text-zinc-700">·</span>
                      <span>NPC: <strong className="text-zinc-200">{snapSummary.npcCount}</strong></span>
                    </div>

                    {node.whatIfScenario && <>
                      <div className="mt-1 pl-2.5 border-l-2 border-purple-500/50 text-[11px] text-purple-200">
                        <span className="font-semibold text-amber-300">Hipotesis What-If:</span> "{node.whatIfScenario.prompt}"
                      </div>
                    </>}
                  </div>
                </div>

                
                <div className="flex items-center gap-4 self-end sm:self-center shrink-0">
                  <div className="text-right flex flex-col text-[11px] font-mono tabular-nums">
                    <span className="text-zinc-400">Koherensi <strong className="text-zinc-200">{(node.coherence * 100).toFixed(0)}%</strong></span>
                    <span className="text-zinc-400">Bobot <strong className="text-cyan-400">{(node.superpositionWeight * 100).toFixed(0)}%</strong></span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {!isNodeActive(node.id) && (node.status === 'active' || node.status === 'simulating') && <>
                      <button
                        type="button"
                        disabled={processing}
                        onClick={() => { switchTimeline(node.id); }}
                        className="px-2.5 py-1 rounded bg-zinc-900 hover:bg-zinc-800 disabled:opacity-40 border border-zinc-700 text-xs text-zinc-200 transition-colors flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
                        title="Muat state cerita & memori garis waktu ini"
                      >
                        <Icon className="!w-3.5 !h-3.5 !text-[14px] text-emerald-400" name="swap_horiz" />
                        Beralih
                      </button>
                    </>}

                    {node.id !== 'trunk' && (node.status === 'active' || node.status === 'simulating') && <>
                      <button
                        type="button"
                        disabled={processing}
                        onClick={() => { openMergeModal(node); }}
                        className="px-2.5 py-1 rounded bg-amber-500/10 hover:bg-amber-500/20 disabled:opacity-40 border border-amber-500/40 text-xs text-amber-300 transition-colors flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
                        title="Rekonsiliasi 3-Way Merge kembali ke Trunk"
                      >
                        <Icon className="!w-3.5 !h-3.5 !text-[14px]" name="call_merge" />
                        Merge
                      </button>

                      <button
                        type="button"
                        disabled={processing}
                        aria-label={`Hapus cabang ${node.name}`}
                        onClick={() => { pruneTimeline(node.id); }}
                        className="p-1.5 rounded hover:bg-red-950/60 disabled:opacity-40 text-zinc-400 hover:text-red-400 transition-colors cursor-pointer disabled:cursor-not-allowed"
                        title="Prune / Hapus cabang ini"
                      >
                        <Icon className="!w-4 !h-4 !text-[16px]" name="delete_outline" />
                      </button>
                    </>}
                  </div>
                </div>
              </div>
            </>; })()}</>}
          </Fragment>)}
        </div>
      </div>

      
      {showForkModal && <>
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-zinc-950 border border-zinc-800 rounded-sm max-w-md w-full p-5 flex flex-col gap-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <h3 className="text-sm font-semibold text-zinc-100 flex items-center gap-2">
                <Icon className="text-purple-400 !w-4 !h-4 !text-[16px]" name="call_split" />
                Fork Garis Waktu Baru
              </h3>
              <button type="button" onClick={() => { closeForkModal(); }} className="text-zinc-400 hover:text-zinc-200 cursor-pointer">
                <Icon className="!w-4 !h-4 !text-[16px]" name="close" />
              </button>
            </div>

            <div className="flex flex-col gap-3 text-xs">
              <div className="flex flex-col gap-1">
                <label className="text-zinc-300 font-medium">Nama Garis Waktu</label>
                <input
                  type="text"
                  value={forkName}
                  onChange={event => { setForkName(event.target.value); }}
                  placeholder="cth. Cabang Aliansi Rahasia"
                  className="bg-zinc-900 border border-zinc-800 rounded-sm px-3 py-2 text-zinc-100 focus:outline-none focus:border-purple-500"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-zinc-300 font-medium">Catatan / Alasan Divergensi</label>
                <textarea
                  value={forkNotes}
                  onChange={event => { setForkNotes(event.target.value); }}
                  rows={3}
                  placeholder="Jelaskan keputusan berbeda yang ingin diambil pada cabang ini..."
                  className="bg-zinc-900 border border-zinc-800 rounded-sm px-3 py-2 text-zinc-100 focus:outline-none focus:border-purple-500"
                ></textarea>
              </div>

              <label className="flex items-center justify-between py-2 px-3 rounded-sm bg-zinc-900/60 border border-zinc-800/80 cursor-pointer">
                <span className="text-zinc-300">Langsung beralih ke garis waktu baru ini</span>
                <input
                  type="checkbox"
                  checked={forkSwitchImmediately}
                  onChange={() => { setForkSwitchImmediately(!forkSwitchImmediately); }}
                  className="accent-purple-500 cursor-pointer"
                />
              </label>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-800">
              <button
                type="button"
                onClick={() => { closeForkModal(); }}
                className="px-3 py-1.5 rounded-sm text-xs text-zinc-400 hover:text-zinc-200 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => { executeFork(); }}
                disabled={!forkName.trim() || processing}
                className="px-4 py-1.5 rounded-sm bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Icon className="!w-3.5 !h-3.5 !text-[14px]" name="check" />
                Buat Percabangan
              </button>
            </div>
          </div>
        </div>
      </>}

      
      {showWhatIfModal && <>
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-zinc-950 border border-zinc-800 rounded-sm max-w-lg w-full p-5 flex flex-col gap-4 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <h3 className="text-sm font-semibold text-zinc-100 flex items-center gap-2">
                <Icon className="text-amber-400 !w-4 !h-4 !text-[16px]" name="psychology" />
                What-If Sandbox Simulator
              </h3>
              <button type="button" onClick={() => { closeWhatIfModal(); }} className="text-zinc-400 hover:text-zinc-200 cursor-pointer">
                <Icon className="!w-4 !h-4 !text-[16px]" name="close" />
              </button>
            </div>

            <div className="flex flex-col gap-3 text-xs">
              <p className="text-zinc-400 leading-relaxed">
                Uji hipotesis naratif terhadap memori holografik dan fakta Knowledge Graph aktif tanpa mengorbankan slot dunia sebelum Anda memutuskan untuk mencabangkannya.
              </p>

              <div className="flex flex-col gap-1">
                <label className="text-zinc-300 font-medium">Hipotesis / Aksi Skenario</label>
                <textarea
                  value={whatIfPrompt}
                  onChange={event => { setWhatIfPrompt(event.target.value); }}
                  rows={3}
                  placeholder="Misal: Bagaimana jika protagonis menolak tawaran faksi penguasa dan membuka rahasia artefak kuno?"
                  className="bg-zinc-900 border border-zinc-800 rounded-sm px-3 py-2 text-zinc-100 focus:outline-none focus:border-amber-500"
                ></textarea>
              </div>

              <button
                type="button"
                onClick={() => { executeWhatIfSimulation(); }}
                disabled={isSimulating || !whatIfPrompt.trim()}
                className="py-2 rounded-sm bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
              >
                {isSimulating ? <>
                  <Icon className="animate-spin !w-4 !h-4 !text-[16px]" name="sync" />
                  Menganalisis Interferensi Lore &amp; KG...
                </> : <>
                  <Icon className="!w-4 !h-4 !text-[16px]" name="play_arrow" />
                  Simulasikan Proyeksi Realitas
                </>}
              </button>

              
              {simulationResult && <>
                {(() => { const res = simulationResult!; return <>
                <div className="p-4 rounded-sm bg-zinc-900/60 border border-zinc-800 flex flex-col gap-3 mt-1">
                  <div className="flex items-center justify-between border-b border-zinc-800 pb-2">
                    <span className="font-semibold text-zinc-200">Hasil Proyeksi Realitas</span>
                    <span
                      className={"px-2 py-0.5 rounded-sm text-[10px] font-mono font-semibold uppercase " + (getRiskBadgeClass(res.suggestedAction))}
                    >
                      {formatSuggestedAction(res.suggestedAction)}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 divide-x divide-zinc-800 border border-zinc-800 rounded-sm bg-zinc-950">
                    <div className="p-2.5 flex flex-col">
                      <span className="text-[11px] text-zinc-400">Risiko Kontradiksi</span>
                      <span className={"font-semibold text-sm font-mono tabular-nums " + (res.contradictionRisk > 0.5 ? 'text-red-400' : 'text-emerald-400')}>
                        {(res.contradictionRisk * 100).toFixed(1)}%
                      </span>
                    </div>
                    <div className="p-2.5 flex flex-col">
                      <span className="text-[11px] text-zinc-400">Prakiraan Koherensi</span>
                      <span className="font-semibold text-sm font-mono text-amber-400 tabular-nums">
                        {(res.coherenceForecast * 100).toFixed(1)}%
                      </span>
                    </div>
                  </div>

                  <p className="text-xs text-zinc-300 leading-relaxed bg-zinc-950 p-3 rounded-sm border border-zinc-800/80">
                    {res.projectedImpact}
                  </p>

                  {res.affectedEntities.length > 0 && <>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[11px] text-zinc-400">Entitas Terdampak:</span>
                      {(res.affectedEntities).map((ent) => <Fragment key={ent}>
                        <span className="px-2 py-0.5 rounded-sm bg-purple-950/60 text-purple-300 border border-purple-800/50 text-[10px] font-mono">
                          {ent}
                        </span>
                      </Fragment>)}
                    </div>
                  </>}

                  <div className="pt-2 border-t border-zinc-800 flex items-center justify-end">
                    <button
                      type="button"
                      disabled={processing}
                      onClick={() => { materializeWhatIfBranch(); }}
                      className="px-3 py-1.5 rounded-sm bg-purple-600 hover:bg-purple-500 disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Icon className="!w-3.5 !h-3.5 !text-[14px]" name="call_split" />
                      Wujudkan sebagai Cabang Baru &amp; Beralih
                    </button>
                  </div>
                </div>
              </>; })()}</>}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-800">
              <button
                type="button"
                onClick={() => { closeWhatIfModal(); }}
                className="px-3 py-1.5 rounded-sm text-xs text-zinc-400 hover:text-zinc-200 cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      </>}

      
      {actionError && (
        <div role="alert" className="mx-4 mt-2 px-3 py-2 rounded-sm bg-rose-950/70 border border-rose-700/60 text-rose-200 text-xs flex items-center justify-between gap-2">
          <span>{actionError}</span>
          <button type="button" onClick={() => setActionError(null)} className="text-rose-300 hover:text-white text-[11px] font-medium cursor-pointer">
            Tutup
          </button>
        </div>
      )}

      {selectedMergeNode && <>
        {(() => { const node = selectedMergeNode!; const mergeTarget = resolveMergeTarget(node); return <>
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-zinc-950 border border-zinc-800 rounded-sm max-w-xl w-full p-5 flex flex-col gap-4 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <div className="flex items-center gap-2">
                <Icon className="text-amber-400 !w-4 !h-4 !text-[16px]" name="call_merge" />
                <h3 className="text-sm font-semibold text-zinc-100">
                  3-Way Merge: {node.name} → {mergeTarget.name}
                </h3>
              </div>
              <button type="button" onClick={() => { closeMergeModal(); }} className="text-zinc-400 hover:text-zinc-200 cursor-pointer">
                <Icon className="!w-4 !h-4 !text-[16px]" name="close" />
              </button>
            </div>

            <div className="flex flex-col gap-3 text-xs">
              <p className="text-zinc-400 leading-relaxed">
                Menyatukan tensor memori holografik serta merekonsiliasi babak cerita baru, fakta Knowledge Graph, progres Quest, dan perubahan relasi NPC/Faksi dari cabang ini ke {mergeTarget.name}.
              </p>

              <label className="bg-zinc-900/60 p-3 rounded-sm border border-zinc-800 flex items-center justify-between cursor-pointer">
                <span className="text-zinc-300 font-medium">Prioritaskan target ({mergeTarget.name}) jika terjadi konflik langsung</span>
                <input
                  type="checkbox"
                  checked={mergeTrunkPriority}
                  onChange={() => { setMergeTrunkPriority(!mergeTrunkPriority); }}
                  className="accent-amber-500 cursor-pointer"
                />
              </label>

              
              {activeMergeReport && <>
                <div className="p-3.5 rounded-sm bg-zinc-900 border border-zinc-800 flex flex-col gap-2 text-xs">
                  <div className="flex items-center justify-between font-semibold text-emerald-400">
                    <span>Rekonsiliasi 3-Way Merge Selesai</span>
                    <span className="text-zinc-300 font-mono tabular-nums">Koherensi Akhir: {(activeMergeReport!.finalCoherence * 100).toFixed(1)}%</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[11px] text-zinc-300 font-mono tabular-nums">
                    <span>Otomatis Direkonsiliasi: <strong>{activeMergeReport!.autoResolved}</strong></span>
                    <span>Ditandai Konflik: <strong>{activeMergeReport!.flaggedForLLM}</strong></span>
                  </div>

                  {activeMergeReport!.conflicts.length > 0 && <>
                    <div className="flex flex-col gap-1.5 mt-2">
                      <span className="font-semibold text-amber-300">Rincian Konflik Dokumen Lore:</span>
                      {(activeMergeReport!.conflicts).map((c) => <Fragment key={c.docId}>
                        <div className="p-2 rounded-sm bg-zinc-950 border border-zinc-800 text-[11px] flex flex-col gap-0.5">
                          <span className="font-semibold text-zinc-200 font-mono">[{c.type}] Doc #{c.docId}</span>
                          <span className="text-zinc-400">{c.explanation}</span>
                          <span className="text-emerald-400 font-mono">→ Resolusi: {c.resolution}</span>
                        </div>
                      </Fragment>)}
                    </div>
                  </>}
                </div>
              </>}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-800">
              <button
                type="button"
                onClick={() => { closeMergeModal(); }}
                className="px-3 py-1.5 rounded-sm text-xs text-zinc-400 hover:text-zinc-200 cursor-pointer"
              >
                {activeMergeReport ? 'Selesai' : 'Batal'}
              </button>
              {!activeMergeReport && <>
                <button
                  type="button"
                  disabled={processing}
                  onClick={() => { executeMerge(node.id); }}
                  className="px-4 py-1.5 rounded-sm bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-zinc-950 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Icon className="!w-3.5 !h-3.5 !text-[14px]" name="call_merge" />
                  Jalankan 3-Way Merge
                </button>
              </>}
            </div>
          </div>
        </div>
      </>; })()}</>}
    </div>
  
</>);
}
