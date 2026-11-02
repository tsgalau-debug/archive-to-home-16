import { Fragment, useEffect, useRef, useState } from 'react';
import { useGameState, useLoreEngine } from '@/game/react';
import { Icon } from './Icon';

// React-backed local controls; service signals remain owned by the engine.
function useLocalSignal<T>(initial: T) {
  const [value, set] = useState(initial);
  return Object.assign(() => value, { set });
}
function useControl<T>(initial: T) {
  const [value, setValue] = useState(initial);
  return { value, setValue };
}
import * as d3 from 'd3';
export function KnowledgeGraph() {
 const gameState = useGameState();
 const loreEngine = useLoreEngine();
 const container = useRef<HTMLDivElement>(null);
 const viewMode = useLocalSignal<'split' | 'catalog'>('split');
 const selectedEntityKey = useLocalSignal<string | null>(null);
 const isFormOpen = useLocalSignal(false);
 const editingOriginalFact = useLocalSignal<string | null>(null);
 const feedbackMessage = useLocalSignal<string | null>(null);
 const searchControl = useControl('');
 const highlightRef = useRef<(id: string | null) => void>(() => {});
 function highlightNodes(id: string | null) { highlightRef.current(id); }
 const [formValue, setFormValue] = useState({ entity: '', fact: '', weight: 1.5 });
 const loreForm = {
 controls: Object.fromEntries(Object.entries(formValue).map(([key, value]) => [key, { value, setValue: (next: any) => setFormValue(previous => ({ ...previous, [key]: next })) }])) as { [K in keyof typeof formValue]: { value: typeof formValue[K]; setValue: (value: any) => void } },
 reset: setFormValue, setValue: setFormValue, getRawValue: () => formValue,
 invalid: !formValue.entity || !formValue.fact
 };
 const version = gameState.stateVersion();
 const graphMode = viewMode();
 const selectedKey = selectedEntityKey();
 useEffect(() => {
 let svg: d3.Selection<SVGSVGElement, unknown, null, undefined> | null = null;
 let simulation: d3.Simulation<d3.SimulationNodeDatum, undefined> | null = null;
 let width = 600, height = 400;
  function onResize() {
    const el = container.current;
    if (!el) return;
    width = el.clientWidth || 600;
    height = el.clientHeight || 400;
    if (svg) {
      svg.attr('width', width).attr('height', height);
      if (simulation) {
        simulation.force('center', d3.forceCenter(width / 2, height / 2));
        simulation.alpha(0.3).restart();
      }
    }
  }

  function initGraph() {
    const el = container.current;
    if (!el) return;
    width = el.clientWidth || 600;
    height = el.clientHeight || 400;

    svg = d3.select(el)
      .append('svg')
      .attr('width', width)
      .attr('height', height)
      .call(d3.zoom<SVGSVGElement, unknown>()
        .scaleExtent([0.1, 4])
        .on('zoom', (event) => {
          if (svg) {
            svg.select('g').attr('transform', event.transform);
          }
        })
      )
      .on('click', () => {
        
        highlightNodes(null);
      });

    svg.append('g');
  }

  function renderGraph(kg: Record<string, string[]>) {
    if (!svg) return;

    if (simulation) {
      simulation.stop();
    }

    const nodes: any[] = [];
    const links: any[] = [];
    const entitySet = new Set<string>();

    const mcLabel = gameState.mcState.name || 'MC';
    nodes.push({ id: 'MC', label: mcLabel, type: 'core', group: 0, radius: 19 });
    entitySet.add('MC');

    for (const [entity, facts] of Object.entries(kg)) {
      if (!Array.isArray(facts)) continue;
      if (!entitySet.has(entity)) {
        nodes.push({ id: entity, label: entity, type: 'entity', group: 1, radius: 14 });
        entitySet.add(entity);
      }

      links.push({ source: 'MC', target: entity, value: 3, type: 'observes' });

      for (const fact of facts) {
        const factId = `${entity}::${fact.slice(0, 36)}${fact.length > 36 ? '...' : ''}`;
        const w = getFactWeight(entity, fact);
        if (!entitySet.has(factId)) {
          nodes.push({
            id: factId,
            label: '',
            parentEntity: entity,
            fullText: fact,
            weight: w,
            type: 'fact',
            group: 2,
            radius: w >= 1.8 ? 9 : 7
          });
          entitySet.add(factId);
        }
        links.push({ source: entity, target: factId, value: w, type: 'binds' });
      }
    }

    
    

    const g = svg.select('g');
    g.selectAll('*').remove();

    simulation = d3.forceSimulation(nodes as d3.SimulationNodeDatum[])
      .force('link', d3.forceLink(links).id((d: any) => d.id).distance((d: any) => d.type === 'observes' ? 110 : 52))
      .force('charge', d3.forceManyBody().strength(-190))
      .force('center', d3.forceCenter(width / 2, height / 2))
      .force('collide', d3.forceCollide().radius((d: any) => d.radius + 9).iterations(2));

    const link = g.append('g')
      .selectAll('line')
      .data(links)
      .join('line')
      .attr('stroke-width', (d: any) => Math.sqrt(d.value || 1))
      .attr('stroke', (d: any) => d.type === 'observes' ? '#8e44ad' : '#7f8c8d')
      .attr('stroke-opacity', 0.65);

    const node = g.append('g')
      .selectAll('g')
      .data(nodes)
      .join('g')
      .attr('class', 'node-group cursor-pointer')
      .call(drag(simulation) as any)
      .on('click', (event, d: any) => {
        event.stopPropagation();
        
        if (d.type === 'entity') {
          selectedEntityKey.set(d.id);
        } else if (d.type === 'fact' && d.parentEntity) {
          selectedEntityKey.set(d.parentEntity);
        }
        highlightNodes(d.id);
        
      });

    node.append('circle')
      .attr('r', (d: any) => d.radius)
      .attr('fill', (d: any) => {
        if (d.type === 'core') return '#9b59b6';
        if (d.type === 'entity') return '#3498db';
        if (d.weight >= 1.8) return '#e74c3c';
        if (d.weight >= 1.3) return '#f1c40f';
        return '#2ecc71';
      })
      .attr('fill-opacity', (d: any) => d.type === 'fact' ? 0.55 : 1)
      .attr('stroke', (d: any) => {
        if (d.type === 'core') return '#ecf0f1';
        if (d.type === 'entity') return '#ecf0f1';
        if (d.weight >= 1.8) return '#f5b7b1';
        if (d.weight >= 1.3) return '#f39c12';
        return '#1abc9c';
      })
      .attr('stroke-width', (d: any) => d.type === 'fact' ? 1.2 : 2);

    node.append('text')
      .text((d: any) => d.type === 'fact' ? '' : (d.label || d.id))
      .attr('x', (d: any) => d.radius + 6)
      .attr('y', 4)
      .attr('font-size', '10px')
      .attr('fill', '#ecf0f1')
      .attr('font-family', 'ui-monospace, monospace')
      .style('pointer-events', 'none')
      .style('text-shadow', '0 2px 4px rgba(0,0,0,0.85)');

    simulation.on('tick', () => {
      link
        .attr('x1', (d: any) => d.source.x)
        .attr('y1', (d: any) => d.source.y)
        .attr('x2', (d: any) => d.target.x)
        .attr('y2', (d: any) => d.target.y);

      node
        .attr('transform', (d: any) => 'translate(' + d.x + ',' + d.y + ')');
    });
  }

  function drag(simulation: any) {
    return d3.drag()
      .on('start', (event) => {
        if (!event.active) simulation.alphaTarget(0.3).restart();
        event.subject.fx = event.subject.x;
        event.subject.fy = event.subject.y;
      })
      .on('drag', (event) => {
        event.subject.fx = event.x;
        event.subject.fy = event.y;
      })
      .on('end', (event) => {
        if (!event.active) simulation.alphaTarget(0);
        event.subject.fx = null;
        event.subject.fy = null;
      });
  }

  function highlightNodes(focusId: string | null) {
    if (!svg) return;
    const g = svg.select('g');

    if (!focusId) {
      g.selectAll('circle').attr('opacity', 1);
      g.selectAll('line').attr('opacity', 0.65);
      g.selectAll('text').attr('opacity', 1);
      return;
    }

    const connectedIds = new Set<string>([focusId]);
    g.selectAll('line').each((d: any) => {
      const srcId = String(d?.source?.id ?? d?.source ?? '');
      const tgtId = String(d?.target?.id ?? d?.target ?? '');
      if (srcId === focusId && tgtId.length > 0) connectedIds.add(tgtId);
      if (tgtId === focusId && srcId.length > 0) connectedIds.add(srcId);
    });

    g.selectAll('circle').attr('opacity', (d: any) => {
      const id = String(d?.id ?? '');
      return connectedIds.has(id) ? 1 : 0.2;
    });
    g.selectAll('line').attr('opacity', (d: any) => {
      const srcId = String(d?.source?.id ?? d?.source ?? '');
      const tgtId = String(d?.target?.id ?? d?.target ?? '');
      return (srcId === focusId || tgtId === focusId) ? 0.9 : 0.08;
    });
    g.selectAll('text').attr('opacity', (d: any) => {
      const id = String(d?.id ?? '');
      return connectedIds.has(id) ? 1 : 0.2;
    });
  }

 initGraph();
 renderGraph(gameState.knowledgeGraph || {});
 highlightRef.current = highlightNodes;
 const keys = Object.keys(gameState.knowledgeGraph || {});
 if (!selectedKey || !keys.includes(selectedKey)) selectedEntityKey.set(keys[0] ?? null);
 highlightNodes(selectedKey);
 window.addEventListener('resize', onResize);
 const observer = new ResizeObserver(onResize);
 if (container.current) observer.observe(container.current);
 return () => { simulation?.stop(); svg?.remove(); observer.disconnect(); window.removeEventListener('resize', onResize); highlightRef.current = () => {}; };
 }, [gameState, version, graphMode, selectedKey]);
  function setViewMode(mode: 'split' | 'catalog') {
    viewMode.set(mode);

  }

  function clearSearch() {
    searchControl.setValue('');
    
  }

  function getEntityKeys(): string[] {
    return Object.keys(gameState.knowledgeGraph || {});
  }

  function getTotalFactsCount(): number {
    const kg = gameState.knowledgeGraph || {};
    return Object.values(kg).reduce((sum, arr) => sum + (Array.isArray(arr) ? arr.length : 0), 0);
  }

  function getFilteredEntityKeys(): string[] {
    const kg = gameState.knowledgeGraph || {};
    const q = (searchControl.value || '').trim().toLowerCase();
    const keys = Object.keys(kg);
    if (!q) return keys;
    return keys.filter(k => {
      if (k.toLowerCase().includes(q)) return true;
      const facts = kg[k] || [];
      return facts.some(f => f.toLowerCase().includes(q));
    });
  }

  function getDisplayedInspectorEntities(): string[] {
    const filtered = getFilteredEntityKeys();
    const q = (searchControl.value || '').trim();
    if (viewMode() === 'catalog' || q.length > 0) {
      return filtered;
    }
    const sel = selectedEntityKey();
    if (sel && filtered.includes(sel)) {
      return [sel];
    }
    return filtered.slice(0, 2);
  }

  function selectEntityByName(entityKey: string) {
    selectedEntityKey.set(entityKey);
    highlightNodes(entityKey);
  }

  function getQuickEntitySuggestions(): { label: string; value: string }[] {
    const suggestions: { label: string; value: string }[] = [];
    const mcName = gameState.mcState.name;
    if (mcName) suggestions.push({ label: `MC (${mcName})`, value: mcName });
    const world = gameState.activeStory()?.worldSetting;
    if (world) suggestions.push({ label: 'Dunia', value: world });
    const loc = gameState.mcState.locationName || gameState.mcState.location;
    if (loc) suggestions.push({ label: 'Lokasi', value: loc });
    const firstNpc = Object.values(gameState.npcStates || {})[0]?.nama;
    if (firstNpc) suggestions.push({ label: firstNpc, value: firstNpc });
    return suggestions;
  }

  function fillEntityPreset(entityName: string) {
    loreForm.controls.entity.setValue(entityName);
  }

  function setFormWeight(w: number) {
    loreForm.controls.weight.setValue(w);
  }

  function openCreateFactForm(prefillEntity?: string) {
    const targetEntity =
      prefillEntity ||
      selectedEntityKey() ||
      gameState.mcState.name ||
      gameState.activeStory()?.worldSetting ||
      'Lore Dunia';
    editingOriginalFact.set(null);
    loreForm.setValue({
      entity: targetEntity,
      fact: '',
      weight: 1.5
    });
    isFormOpen.set(true);
  }

  function openEditFactForm(entityKey: string, fact: string) {
    const currentWeight = getFactWeight(entityKey, fact);
    selectedEntityKey.set(entityKey);
    editingOriginalFact.set(fact);
    loreForm.setValue({
      entity: entityKey,
      fact,
      weight: currentWeight >= 1.8 ? 2.0 : currentWeight >= 1.3 ? 1.5 : 1.0
    });
    isFormOpen.set(true);
  }

  function closeLoreForm() {
    isFormOpen.set(false);
    editingOriginalFact.set(null);
  }

  function submitLoreForm() {
    if (loreForm.invalid) return;
    const entity = loreForm.controls.entity.value.trim();
    const fact = loreForm.controls.fact.value.trim();
    const weight = loreForm.controls.weight.value;
    if (!entity || !fact) return;

    const prevFact = editingOriginalFact() || undefined;
    gameState.updateKnowledgeGraph([
      {
        action: 'bind',
        entity,
        fact,
        weight,
        previousFact: prevFact
      }
    ]);
    void loreEngine.refreshDynamicContext();

    selectedEntityKey.set(entity);
    isFormOpen.set(false);
    editingOriginalFact.set(null);
    showFeedback(
      prevFact
        ? `Fakta pada "${entity}" diperbarui & diindeks ulang ke memori AI.`
        : `Lore baru pada "${entity}" berhasil diikat ke Graf Pengetahuan AI.`
    );
  }

  function toggleCanonWeight(entityKey: string, fact: string) {
    const current = getFactWeight(entityKey, fact);
    const nextWeight = current >= 1.8 ? 1.0 : 2.0;
    gameState.updateKnowledgeGraph([
      {
        action: 'reweight',
        entity: entityKey,
        fact,
        weight: nextWeight
      }
    ]);
    void loreEngine.refreshDynamicContext();
    showFeedback(
      nextWeight >= 1.8
        ? `Fakta "${entityKey}" disematkan sebagai Hukum Kanon Utama (2.0x).`
        : `Prioritas fakta "${entityKey}" dikembalikan ke Standar (1.0x).`
    );
  }

  function deleteFact(entityKey: string, fact: string) {
    gameState.updateKnowledgeGraph([
      {
        action: 'unbind',
        entity: entityKey,
        fact
      }
    ]);
    void loreEngine.refreshDynamicContext();
    showFeedback(`Fakta dihapus dari memori entitas "${entityKey}".`);
  }

  function deleteEntireEntity(entityKey: string) {
    gameState.updateKnowledgeGraph([
      {
        action: 'unbind',
        entity: entityKey,
        fact: '*'
      }
    ]);
    void loreEngine.refreshDynamicContext();
    showFeedback(`Simpul entitas "${entityKey}" beserta seluruh faktanya dihapus.`);
  }

  function getFactWeight(entity: string, fact: string): number {
    return gameState.knowledgeWeights?.[`${entity}::${fact}`] ?? 1.0;
  }

  function getWeightLabel(weight: number): string {
    if (weight >= 1.8) return 'Kanon Utama';
    if (weight >= 1.3) return 'Prioritas Tinggi';
    return 'Memori Standar';
  }

  function showFeedback(msg: string) {
    feedbackMessage.set(msg);
    setTimeout(() => {
      if (feedbackMessage() === msg) {
        feedbackMessage.set(null);
        
      }
    }, 3500);
  }

  function getFacts(entityId: string): string[] {
    const kg = gameState.knowledgeGraph || {};
    const raw = kg[entityId];
    if (!Array.isArray(raw)) return [];
    const q = (searchControl.value || '').trim().toLowerCase();
    if (!q || entityId.toLowerCase().includes(q)) return raw;
    return raw.filter(f => f.toLowerCase().includes(q));
  }


 return (

    <div  className={['flex flex-col h-full bg-zinc-950 text-zinc-200 relative overflow-hidden'].join(" ")}>
      
      <div  className={['px-4 py-2.5 border-b border-zinc-800/80 z-20 flex flex-wrap items-center justify-between gap-3 bg-zinc-950 shrink-0 text-xs'].join(" ")}>
        <div  className={['flex items-center gap-2 min-w-0'].join(" ")}>
          <Icon name="hub" className="text-fuchsia-400 text-[16px] w-[16px] h-[16px] shrink-0" />
          <span  className={['font-semibold text-zinc-100 tracking-tight truncate'].join(" ")}>Jejaring Memori & Studio Lore Custom</span>
          <span  aria-hidden="true" className={['text-zinc-600 hidden sm:inline'].join(" ")}>·</span>
          <span  className={['text-[11px] text-zinc-400 font-mono hidden sm:inline tabular-nums'].join(" ")}>
            {getEntityKeys().length} Entitas · {getTotalFactsCount()} Fakta Aktif
          </span>
        </div>

        <div  className={['flex flex-wrap items-center gap-2'].join(" ")}>
          
          <div  className={['relative flex items-center'].join(" ")}>
            <Icon name="search" className="text-zinc-500 text-[14px] w-[14px] h-[14px] absolute left-2.5 pointer-events-none" />
            <input
              type="text"
              value={searchControl.value} onChange={(event) => searchControl.setValue(event.target.value)}
              placeholder="Cari entitas atau lore..."
              
             className={['bg-zinc-900 border border-zinc-800 rounded-lg pl-7 pr-6 py-1 text-[11px] text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-fuchsia-500/60 w-40 sm:w-48'].join(" ")} />
            {searchControl.value ? <>
              <button
                type="button"
                onClick={() => { clearSearch(); }}
                
                title="Bersihkan pencarian"
               className={['absolute right-1.5 text-zinc-500 hover:text-zinc-300 flex items-center'].join(" ")}>
                <Icon name="close" className="text-[13px] w-[13px] h-[13px]" />
              </button>
            </> : null}
          </div>

          
          <div  className={['flex items-center gap-0.5 p-0.5 bg-zinc-900 border border-zinc-800 rounded-lg'].join(" ")}>
            <button
              type="button"
              onClick={() => { setViewMode('split'); }}
              
              
              
              
             className={['px-2.5 py-1 rounded-md text-[11px] font-medium flex items-center gap-1 transition-colors', (viewMode() === 'split' ? 'bg-zinc-800' : ''), (viewMode() === 'split' ? 'text-zinc-100' : ''), (viewMode() !== 'split' ? 'text-zinc-400' : '')].join(" ")}>
              <Icon name="bubble_chart" className="text-[13px] w-[13px] h-[13px]" />
              <span>Graf + Editor</span>
            </button>
            <button
              type="button"
              onClick={() => { setViewMode('catalog'); }}
              
              
              
              
             className={['px-2.5 py-1 rounded-md text-[11px] font-medium flex items-center gap-1 transition-colors', (viewMode() === 'catalog' ? 'bg-zinc-800' : ''), (viewMode() === 'catalog' ? 'text-zinc-100' : ''), (viewMode() !== 'catalog' ? 'text-zinc-400' : '')].join(" ")}>
              <Icon name="menu_book" className="text-[13px] w-[13px] h-[13px]" />
              <span>Katalog Lore</span>
            </button>
          </div>

          
          <button
            type="button"
            onClick={() => { openCreateFactForm(); }}
            
           className={['px-2.5 py-1 rounded-lg bg-fuchsia-600/20 hover:bg-fuchsia-600/30 border border-fuchsia-500/40 text-fuchsia-200 text-[11px] font-medium flex items-center gap-1 transition-colors cursor-pointer'].join(" ")}>
            <Icon name="add_circle" className="text-[14px] w-[14px] h-[14px]" />
            <span>Tambah Lore</span>
          </button>
        </div>
      </div>

      
      {feedbackMessage() ? <>
        <div  className={['px-4 py-1.5 bg-emerald-950/80 border-b border-emerald-500/30 text-emerald-300 text-[11px] flex items-center justify-between z-20 shrink-0'].join(" ")}>
          <div  className={['flex items-center gap-1.5'].join(" ")}>
            <Icon name="check_circle" className="text-[14px] w-[14px] h-[14px] text-emerald-400" />
            <span>{feedbackMessage()}</span>
          </div>
          <span  className={['text-[10px] font-mono text-emerald-400/80'].join(" ")}>Tersinkron ke Prompt AI & Vektor RAG</span>
        </div>
      </> : null}

      
      <div  className={['px-4 py-1.5 bg-zinc-950/90 border-b border-zinc-900 flex items-center gap-1.5 overflow-x-auto custom-scrollbar shrink-0 z-10 text-[11px]'].join(" ")}>
        <span  className={['text-zinc-500 font-mono text-[10px] uppercase tracking-wider shrink-0 mr-1'].join(" ")}>Entitas:</span>
        {getFilteredEntityKeys().map((entityKey) => {  return <Fragment key={entityKey}>
          <button
            type="button"
            onClick={() => { selectEntityByName(entityKey); }}
            
            
            
            
            
            
            
           className={['px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors shrink-0 flex items-center gap-1 cursor-pointer border', (selectedEntityKey() === entityKey ? 'bg-indigo-600/25' : ''), (selectedEntityKey() === entityKey ? 'border-indigo-500/50' : ''), (selectedEntityKey() === entityKey ? 'text-indigo-200' : ''), (selectedEntityKey() !== entityKey ? 'bg-zinc-900/80' : ''), (selectedEntityKey() !== entityKey ? 'border-zinc-800' : ''), (selectedEntityKey() !== entityKey ? 'text-zinc-400' : '')].join(" ")}>
            <span>{entityKey}</span>
            <span  className={['text-[10px] font-mono text-zinc-500'].join(" ")}>({getFacts(entityKey).length})</span>
          </button>
        </Fragment>; })}
      </div>

      
      <div  className={['flex-1 flex flex-col lg:flex-row min-h-0 relative overflow-hidden'].join(" ")}>
        
        <div
          
          
         className={['relative flex-1 min-h-[240px] h-full overflow-hidden bg-zinc-950', (viewMode() === 'catalog' ? 'hidden' : '')].join(" ")}>
          <div ref={container}   className={['w-full h-full relative overflow-hidden'].join(" ")}></div>
          <div  className={['absolute top-2.5 left-3 pointer-events-none text-[10px] text-zinc-500 font-mono flex items-center gap-2'].join(" ")}>
            <span>Klik simpul untuk inspeksi/edit</span>
            <span aria-hidden="true">·</span>
            <span>Scroll untuk zoom</span>
          </div>
        </div>

        
        <div
          
          
          
          
          
          
         className={['bg-zinc-900/95 border-t lg:border-t-0 lg:border-l border-zinc-800 flex flex-col min-h-0 overflow-y-auto custom-scrollbar', (viewMode() === 'split' ? 'lg:w-[410px]' : ''), (viewMode() === 'split' ? 'max-h-[48%]' : ''), (viewMode() === 'split' ? 'lg:max-h-full' : ''), (viewMode() === 'catalog' ? 'w-full' : ''), (viewMode() === 'catalog' ? 'h-full' : '')].join(" ")}>
          
          {isFormOpen() ? <>
            <form
              
              onSubmit={(event) => { event.preventDefault(); submitLoreForm(); }}
              
             className={['p-4 bg-zinc-950/90 border-b border-zinc-800 space-y-3 shrink-0'].join(" ")}>
              <div  className={['flex items-center justify-between'].join(" ")}>
                <div  className={['flex items-center gap-1.5'].join(" ")}>
                  <Icon name="edit_note" className="text-fuchsia-400 text-[15px] w-[15px] h-[15px]" />
                  <span  className={['text-xs font-bold text-zinc-100'].join(" ")}>
                    {editingOriginalFact() ? 'Edit Fakta Memori AI' : 'Suntikkan Fakta / Lore Baru ke AI'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => { closeLoreForm(); }}
                  
                 className={['text-zinc-500 hover:text-zinc-300 flex items-center cursor-pointer'].join(" ")}>
                  <Icon name="close" className="text-[15px] w-[15px] h-[15px]" />
                </button>
              </div>

              
              <div  className={['space-y-1'].join(" ")}>
                <div  className={['flex items-center justify-between'].join(" ")}>
                  <label  className={['text-[10px] uppercase tracking-wider font-bold text-zinc-400'].join(" ")}>
                    Nama Entitas / Subjek Lore
                  </label>
                  <div  className={['flex flex-wrap items-center gap-1 text-[10px]'].join(" ")}>
                    {getQuickEntitySuggestions().map((preset) => {  return <Fragment key={preset.label}>
                      <button
                        type="button"
                        onClick={() => { fillEntityPreset(preset.value); }}
                        
                       className={['text-fuchsia-400 hover:text-fuchsia-300 hover:underline cursor-pointer font-mono'].join(" ")}>
                        +{preset.label}
                      </button>
                    </Fragment>; })}
                  </div>
                </div>
                <input
                  type="text"
                  value={loreForm.controls.entity.value} onChange={(event) => loreForm.controls.entity.setValue(event.target.value)}
                  placeholder="Misal: Takeshi, Aiko, Hukum Lembah Sakura..."
                  
                 className={['w-full bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-fuchsia-500'].join(" ")} />
              </div>

              
              <div  className={['space-y-1'].join(" ")}>
                <label  className={['text-[10px] uppercase tracking-wider font-bold text-zinc-400 block'].join(" ")}>
                  Isi Fakta / Aturan Dunia / Ingatan Persisten
                </label>
                <textarea
                  rows="3"
                  value={loreForm.controls.fact.value} onChange={(event) => loreForm.controls.fact.setValue(event.target.value)}
                  placeholder="Tulis fakta kanon atau memori yang wajib diingat AI di setiap giliran..."
                  
                 className={['w-full bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-fuchsia-500 resize-none leading-relaxed'].join(" ")}></textarea>
              </div>

              
              <div  className={['space-y-1'].join(" ")}>
                <label  className={['text-[10px] uppercase tracking-wider font-bold text-zinc-400 block'].join(" ")}>
                  Prioritas Injeksi Prompt AI & Bobot Vektor RAG
                </label>
                <div  className={['grid grid-cols-3 gap-1.5'].join(" ")}>
                  <button
                    type="button"
                    onClick={() => { setFormWeight(1.0); }}
                    
                    
                    
                    
                    
                    
                    
                   className={['px-2 py-1.5 rounded-lg border text-[10px] font-medium flex items-center justify-center gap-1 transition-colors cursor-pointer', (loreForm.controls.weight.value === 1.0 ? 'bg-zinc-800' : ''), (loreForm.controls.weight.value === 1.0 ? 'border-zinc-600' : ''), (loreForm.controls.weight.value === 1.0 ? 'text-zinc-100' : ''), (loreForm.controls.weight.value !== 1.0 ? 'bg-zinc-900' : ''), (loreForm.controls.weight.value !== 1.0 ? 'border-zinc-800' : ''), (loreForm.controls.weight.value !== 1.0 ? 'text-zinc-400' : '')].join(" ")}>
                    <Icon name="memory" className="text-[12px] w-[12px] h-[12px]" />
                    <span>Standar (1.0x)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { setFormWeight(1.5); }}
                    
                    
                    
                    
                    
                    
                    
                   className={['px-2 py-1.5 rounded-lg border text-[10px] font-medium flex items-center justify-center gap-1 transition-colors cursor-pointer', (loreForm.controls.weight.value === 1.5 ? 'bg-indigo-950/60' : ''), (loreForm.controls.weight.value === 1.5 ? 'border-indigo-500/60' : ''), (loreForm.controls.weight.value === 1.5 ? 'text-indigo-200' : ''), (loreForm.controls.weight.value !== 1.5 ? 'bg-zinc-900' : ''), (loreForm.controls.weight.value !== 1.5 ? 'border-zinc-800' : ''), (loreForm.controls.weight.value !== 1.5 ? 'text-zinc-400' : '')].join(" ")}>
                    <Icon name="priority_high" className="text-[12px] w-[12px] h-[12px]" />
                    <span>Penting (1.5x)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { setFormWeight(2.0); }}
                    
                    
                    
                    
                    
                    
                    
                   className={['px-2 py-1.5 rounded-lg border text-[10px] font-medium flex items-center justify-center gap-1 transition-colors cursor-pointer', (loreForm.controls.weight.value === 2.0 ? 'bg-fuchsia-950/60' : ''), (loreForm.controls.weight.value === 2.0 ? 'border-fuchsia-500/60' : ''), (loreForm.controls.weight.value === 2.0 ? 'text-fuchsia-200' : ''), (loreForm.controls.weight.value !== 2.0 ? 'bg-zinc-900' : ''), (loreForm.controls.weight.value !== 2.0 ? 'border-zinc-800' : ''), (loreForm.controls.weight.value !== 2.0 ? 'text-zinc-400' : '')].join(" ")}>
                    <Icon name="star" className="text-[12px] w-[12px] h-[12px]" />
                    <span>Kanon (2.0x)</span>
                  </button>
                </div>
              </div>

              <div  className={['flex justify-end gap-2 pt-1'].join(" ")}>
                <button
                  type="button"
                  onClick={() => { closeLoreForm(); }}
                  
                 className={['px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-[11px] font-medium flex items-center gap-1 cursor-pointer'].join(" ")}>
                  <Icon name="close" className="text-[13px] w-[13px] h-[13px]" />
                  <span>Batal</span>
                </button>
                <button
                  type="submit"
                  disabled={loreForm.invalid}
                  
                 className={['px-3 py-1.5 rounded-lg bg-fuchsia-600 hover:bg-fuchsia-500 disabled:opacity-40 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer'].join(" ")}>
                  <Icon name="save" className="text-[13px] w-[13px] h-[13px]" />
                  <span>{editingOriginalFact() ? 'Simpan Perubahan' : 'Ikat ke Memori AI'}</span>
                </button>
              </div>
            </form>
          </> : null}

          
          <div  className={['p-4 space-y-4 flex-1'].join(" ")}>
            {getDisplayedInspectorEntities().map((entityKey) => {  return <Fragment key={entityKey}>
              <div  className={['bg-zinc-950/90 border border-zinc-800/90 rounded-xl p-3.5 space-y-2.5'].join(" ")}>
                <div  className={['flex items-start justify-between gap-2 border-b border-zinc-900 pb-2'].join(" ")}>
                  <div>
                    <h4  className={['text-xs font-bold text-zinc-100 flex items-center gap-1.5'].join(" ")}>
                      <Icon name="account_tree" className="text-[14px] w-[14px] h-[14px] text-indigo-400" />
                      <span>{entityKey}</span>
                    </h4>
                    <p  className={['text-[10px] text-zinc-500 font-mono mt-0.5'].join(" ")}>
                      {getFacts(entityKey).length} fakta terikat · Aktif di memori AI
                    </p>
                  </div>

                  <div  className={['flex items-center gap-1'].join(" ")}>
                    <button
                      type="button"
                      onClick={() => { openCreateFactForm(entityKey); }}
                      
                      title="Tambah fakta pada entitas ini"
                     className={['px-2 py-1 rounded-md bg-zinc-900 hover:bg-zinc-800 text-fuchsia-300 border border-zinc-800 text-[10px] font-medium flex items-center gap-1 cursor-pointer'].join(" ")}>
                      <Icon name="add" className="text-[12px] w-[12px] h-[12px]" />
                      <span>Tambah</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => { deleteEntireEntity(entityKey); }}
                      
                      title="Hapus seluruh simpul entitas ini"
                     className={['p-1 rounded-md bg-zinc-900 hover:bg-red-950/60 text-zinc-500 hover:text-red-400 border border-zinc-800 text-[10px] flex items-center cursor-pointer'].join(" ")}>
                      <Icon name="delete_sweep" className="text-[13px] w-[13px] h-[13px]" />
                    </button>
                  </div>
                </div>

                <ul  className={['space-y-2'].join(" ")}>
                  {getFacts(entityKey).map((fact) => { const weight = getFactWeight(entityKey, fact); return <Fragment key={fact}>
                    
                    <li  className={['group bg-zinc-900/60 hover:bg-zinc-900 border border-zinc-800/70 rounded-lg p-2.5 flex flex-col gap-1.5 transition-colors'].join(" ")}>
                      <p  className={['text-[11px] text-zinc-200 leading-relaxed break-words'].join(" ")}>
                        {fact}
                      </p>
                      <div  className={['flex items-center justify-between gap-2 pt-1 border-t border-zinc-800/50 text-[10px]'].join(" ")}>
                        <div  className={['flex items-center gap-1.5 text-zinc-400 font-mono'].join(" ")}>
                          <span
                            
                            
                            
                           className={[(weight >= 1.8 ? 'text-fuchsia-400' : ''), (weight >= 1.8 ? 'font-bold' : ''), (weight >= 1.3 && weight < 1.8 ? 'text-indigo-300' : '')].join(" ")}>
                            {getWeightLabel(weight)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>Bobot {weight.toFixed(1)}x</span>
                        </div>

                        <div  className={['flex items-center gap-1'].join(" ")}>
                          <button
                            type="button"
                            onClick={() => { toggleCanonWeight(entityKey, fact); }}
                            
                            
                            
                            title="Sematkan sebagai Hukum Kanon Utama (2.0x) agar selalu masuk prompt AI"
                           className={['px-1.5 py-0.5 rounded bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 flex items-center gap-0.5 cursor-pointer', (weight >= 1.8 ? 'text-fuchsia-400' : ''), (weight < 1.8 ? 'text-zinc-400' : '')].join(" ")}>
                            <Icon name="star" className="text-[12px] w-[12px] h-[12px]" />
                            <span>Kanon</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => { openEditFactForm(entityKey, fact); }}
                            
                            title="Edit isi fakta ini"
                           className={['px-1.5 py-0.5 rounded bg-zinc-950 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 flex items-center gap-0.5 cursor-pointer'].join(" ")}>
                            <Icon name="edit" className="text-[12px] w-[12px] h-[12px]" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => { deleteFact(entityKey, fact); }}
                            
                            title="Hapus fakta ini dari ingatan AI"
                           className={['px-1.5 py-0.5 rounded bg-zinc-950 hover:bg-red-950/60 text-zinc-400 hover:text-red-400 border border-zinc-800 flex items-center gap-0.5 cursor-pointer'].join(" ")}>
                            <Icon name="delete" className="text-[12px] w-[12px] h-[12px]" />
                          </button>
                        </div>
                      </div>
                    </li>
                  </Fragment>; })}
                </ul>
              </div>
            </Fragment>; })} {getDisplayedInspectorEntities().length === 0 ? <>
              <div  className={['text-center py-8 px-4 border border-dashed border-zinc-800 rounded-xl bg-zinc-950/40 space-y-2'].join(" ")}>
                <Icon name="psychology" className="text-zinc-600 text-2xl" />
                <p  className={['text-xs text-zinc-300 font-medium'].join(" ")}>Belum ada fakta memori yang cocok.</p>
                <p  className={['text-[11px] text-zinc-500'].join(" ")}>
                  Klik tombol <strong>Tambah Lore</strong> di atas untuk menyuntikkan aturan dunia, latar belakang, atau rahasia karakter ke dalam ingatan jangka panjang AI.
                </p>
              </div>
            </> : null}
          </div>
        </div>
      </div>
    </div>
  
 );
}
