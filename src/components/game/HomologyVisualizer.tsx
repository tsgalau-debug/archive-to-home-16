import { Fragment, useState } from "react";
import { useGameState } from "@/game/react";
import { Icon } from "./Icon";
import type { Simplex0, TopologicalFormation } from "@/game/topology/simplicial-complex";

export function HomologyVisualizer() {

  const gameState = useGameState();

  const homology = gameState.homologyState;
  const [filtrationEpsilon, setFiltrationEpsilon] = useState<number>(0.55);
  const [selectedNpc, setSelectedNpc] = useState<Simplex0 | null>(null);

  function onEpsilonChange(event: React.ChangeEvent<HTMLInputElement>) {
    const val = parseFloat((event.target as HTMLInputElement).value);
    setFiltrationEpsilon(val);
    gameState.recomputeHomology(val);
  }

  function getNodePos(id: string): { x: number; y: number } {
    const list = homology()?.simplices0 || [];
    const idx = list.findIndex(s => s.id === id);
    if (idx === -1) return { x: 200, y: 140 };

    const total = Math.max(1, list.length);
    const angle = (idx / total) * 2 * Math.PI - Math.PI / 2;
    const radiusX = 140;
    const radiusY = 90;
    return {
      x: 200 + radiusX * Math.cos(angle),
      y: 135 + radiusY * Math.sin(angle)
    };
  }

  function getNodePosByName(name: string): { x: number; y: number } {
    const list = homology()?.simplices0 || [];
    const target = list.find(s => s.name === name || s.id === name);
    return target ? getNodePos(target.id) : { x: 200, y: 140 };
  }

  function getFormationClass(severity: TopologicalFormation['severity']): string {
    switch (severity) {
      case 'critical':
        return 'bg-red-950/40 border-red-800 text-red-200';
      case 'warning':
        return 'bg-amber-950/40 border-amber-800 text-amber-200';
      case 'info':
      default:
        return 'bg-emerald-950/40 border-emerald-800 text-emerald-200';
    }
  }

return (<>

    <div className="bg-zinc-950 text-zinc-200 flex flex-col divide-y divide-zinc-800/80 max-w-5xl w-full mx-auto">

      <div className="pb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <Icon className="text-amber-400 text-[15px] w-[15px] h-[15px] shrink-0" name="hub" />
          <h3 className="text-xs font-semibold text-zinc-100 truncate">Topological State Sync &amp; Homology Tracking</h3>
          <span aria-hidden="true" className="text-zinc-700 hidden sm:inline select-none">·</span>
          <span className="text-[11px] text-zinc-500 font-mono hidden sm:inline">Vietoris-Rips Complex · Betti β₀/β₁</span>
        </div>
        <div className="flex items-center gap-3 text-[11px] font-mono tabular-nums">
          <span className="text-amber-300 font-semibold">
            β₀: {homology()?.betti0 ?? 0} <span className="text-zinc-500 font-normal">(Klaster)</span>
          </span>
          <span aria-hidden="true" className="text-zinc-700">·</span>
          <span className="text-cyan-300 font-semibold">
            β₁: {homology()?.betti1 ?? 0} <span className="text-zinc-500 font-normal">(Cavity/Loop)</span>
          </span>
        </div>
      </div>


      <div className="py-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 w-full sm:w-auto">
          <span className="text-xs text-zinc-400 whitespace-nowrap">Filtration Epsilon (ε):</span>
          <input
            type="range"
            min="0.1"
            max="1.0"
            step="0.05"
            value={filtrationEpsilon}
            onChange={event => { onEpsilonChange(event); }}
            className="w-36 accent-amber-500 cursor-pointer"
          />
          <span className="font-mono text-xs text-amber-400 font-bold">{filtrationEpsilon.toFixed(2)}</span>
        </div>

        <div className="flex items-center gap-4 text-xs text-zinc-400">
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block"></span>
            0-Simplex ({homology()?.totalVertices ?? 0})
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-sm bg-cyan-500 inline-block"></span>
            1-Simplex ({homology()?.totalEdges ?? 0})
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 bg-amber-500/40 border border-amber-400 inline-block transform rotate-45"></span>
            2-Simplex ({homology()?.totalTriangles ?? 0})
          </span>
        </div>
      </div>

      
      <div className="py-4 grid grid-cols-1 lg:grid-cols-12 gap-4">
        
        <div className="lg:col-span-7 bg-zinc-950 rounded-sm border border-zinc-800 p-2 relative flex flex-col items-center justify-center min-h-[300px] overflow-hidden">
          {!homology() || homology()!.simplices0.length === 0 ? <>
            <div className="flex flex-col items-center justify-center text-zinc-500 gap-2 py-12">
              <Icon className="text-3xl text-zinc-600" name="bubble_chart" />
              <p className="text-xs">Belum ada NPC aktif dalam turn ini untuk dipetakan.</p>
            </div>
          </> : <>
            <svg className="w-full h-[300px]" viewBox="0 0 400 280">
              <defs>
                
                <filter id="glow-loop" x="-20%" y="-20%" width="140%" height="140%">
                  <feGaussianBlur stdDeviation="3" result="blur" />
                  <feComposite in="SourceGraphic" in2="blur" operator="over" />
                </filter>
              </defs>

              
              {(homology()!.simplices2).map((tri) => <Fragment key={tri.id}>
                {(() => { const pA = getNodePos(tri.vertices[0]); return <>
                {(() => { const pB = getNodePos(tri.vertices[1]); return <>
                {(() => { const pC = getNodePos(tri.vertices[2]); return <>
                <polygon
                  points={pA.x + ',' + pA.y + ' ' + pB.x + ',' + pB.y + ' ' + pC.x + ',' + pC.y}
                  className="fill-amber-500/20 stroke-amber-400/40 hover:fill-amber-500/35 transition-colors"
                  strokeWidth="1"
                />
              </>; })()}</>; })()}</>; })()}</Fragment>)}

              
              {(homology()!.simplices1).map((edge) => <Fragment key={edge.id}>
                {(() => { const pU = getNodePos(edge.u); return <>
                {(() => { const pV = getNodePos(edge.v); return <>
                <line
                  x1={pU.x}
                  y1={pU.y}
                  x2={pV.x}
                  y2={pV.y}
                  className="stroke-cyan-500/60 transition-all duration-300"
                  strokeWidth="2"
                  strokeDasharray={edge.distance > 0.4 ? "4,3" : "none"}
                />
              </>; })()}</>; })()}</Fragment>)}

              
              {(homology()!.cavities).map((cav) => <Fragment key={cav.description}>
                {(cav.loop).map((member, idx) => <Fragment key={member}>
                  {(() => { const nextMember = cav.loop[(idx + 1) % cav.loop.length]; return <>
                  {(() => { const p1 = getNodePosByName(member); return <>
                  {(() => { const p2 = getNodePosByName(nextMember); return <>
                  <line
                    x1={p1.x}
                    y1={p1.y}
                    x2={p2.x}
                    y2={p2.y}
                    className="stroke-pink-500 animate-pulse"
                    strokeWidth="3"
                    filter="url(#glow-loop)"
                  />
                </>; })()}</>; })()}</>; })()}</Fragment>)}
              </Fragment>)}

              
              {(homology()!.simplices0).map((vertex) => <Fragment key={vertex.id}>
                {(() => { const pos = getNodePos(vertex.id); const labelAbove = pos.y < 110; return <>
                <g className="cursor-pointer group" onClick={() => { setSelectedNpc(vertex); }}>
                  
                  {selectedNpc?.id === vertex.id && <>
                    <circle
                      cx={pos.x}
                      cy={pos.y}
                      r="16"
                      className="fill-amber-500/20 stroke-amber-400 animate-ping"
                    />
                  </>}

                  
                  <circle
                    cx={pos.x}
                    cy={pos.y}
                    r="10"
                    className="fill-zinc-900 stroke-emerald-400 group-hover:stroke-amber-300 transition-colors"
                    strokeWidth="2.5"
                  />
                  
                  
                  <text
                    x={pos.x}
                    y={labelAbove ? pos.y - 17 : pos.y + 21}
                    textAnchor="middle"
                    style={{
                      paintOrder: "stroke",
                      stroke: "#242424",
                      strokeWidth: "3px",
                      strokeLinejoin: "round",
                    }}
                    className="fill-zinc-200 text-[10px] font-medium pointer-events-none"
                  >
                    {vertex.name}
                  </text>
                </g>
              </>; })()}</Fragment>)}
            </svg>
          </>}
        </div>

        
        <div className="lg:col-span-5 flex flex-col gap-3">
          
          <div className="bg-zinc-950 rounded-sm border border-zinc-800 p-3 flex flex-col gap-2">
            <span className="text-xs font-bold text-zinc-300 flex items-center gap-1.5">
              <Icon className="text-xs text-amber-400" name="group_work" />
              Formasi Topologis Aktif ({homology()?.formations?.length ?? 0})
            </span>

            <div className="flex flex-col gap-1.5 max-h-[140px] overflow-y-auto pr-1">
              {!homology()?.formations?.length ? <>
                <p className="text-xs text-zinc-500 italic">Tidak ada formasi khusus (keadaan netral).</p>
              </> : <>
                {(homology()!.formations).map((form) => <Fragment key={form.title}>
                  <div
                    className={"p-2.5 rounded-sm border text-xs flex flex-col gap-0.5 " + (getFormationClass(form.severity))}
                  >
                    <div className="flex items-center justify-between font-semibold gap-2">
                      <span>{form.title}</span>
                      <span className="text-[10px] font-mono uppercase tracking-wider opacity-80 shrink-0">
                        Dim {form.dimension}
                      </span>
                    </div>
                    <p className="text-[11px] opacity-90 leading-relaxed">{form.description}</p>
                  </div>
                </Fragment>)}
              </>}
            </div>
          </div>

          
          <div className="bg-zinc-950 rounded-sm border border-zinc-800 p-3 flex flex-col gap-2">
            <span className="text-xs font-bold text-zinc-300 flex items-center gap-1.5">
              <Icon className="text-xs text-cyan-400" name="bar_chart" />
              Persistent Homology Lifetime (ε Filtration)
            </span>

            <div className="flex flex-col gap-2 max-h-[140px] overflow-y-auto pr-1">
              {!homology()?.persistenceDiagram?.length ? <>
                <p className="text-xs text-zinc-500 italic">Belum ada fitur persisten.</p>
              </> : <>
                {(homology()!.persistenceDiagram).map((bar) => <Fragment key={bar.featureName}>
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-2 text-[10px] text-zinc-400">
                      <span className="truncate min-w-0 flex-1">{bar.featureName}</span>
                      <span className="font-mono text-zinc-300 shrink-0 tabular-nums">
                        [{bar.birth.toFixed(2)} → {bar.death >= 1.0 ? '∞' : bar.death.toFixed(2)}]
                      </span>
                    </div>
                    <div className="w-full bg-zinc-900 h-1 overflow-hidden relative">
                      <div
                        className={"h-full transition-all " + (bar.dimension === 0 ? 'bg-amber-500' : 'bg-cyan-400')}
                        style={{ marginLeft: (bar.birth * 100) + "%", width: ((bar.death - bar.birth) * 100) + "%" }}
                      ></div>
                    </div>
                  </div>
                </Fragment>)}
              </>}
            </div>
          </div>
        </div>
      </div>
    </div>
  
</>);
}
