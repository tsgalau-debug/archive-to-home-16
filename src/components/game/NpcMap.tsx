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
import type { NpcDailySchedule, NpcScheduleArchetype, NpcState } from '@/game/game-state.types';
import { KnowledgeGraph } from './KnowledgeGraph';
export interface NpcMapProps { onCloseMap?: () => void }
export function NpcMap(_props: NpcMapProps) {
 const gameState = useGameState();
 const activeSection = useLocalSignal<'directory' | 'graph'>('directory');
 const [viewMode, setViewMode] = useState<'all' | 'local' | 'rolling'>('all');
 const expandedScheduleKey = useLocalSignal<string | null>(null);
 const editingNpcKey = useLocalSignal<string | null>(null);
 const searchControl = useControl('');
 const [formValue, setFormValue] = useState({ nama: '', peran: '', scheduleArchetype: 'resident' as NpcScheduleArchetype, lokasi: '', faksi: '', trust: 60, kepribadian: '', tujuan: '', aktivitas: '', gaya_bicara: '' });
 const npcForm = {
 controls: Object.fromEntries(Object.entries(formValue).map(([key, value]) => [key, { value, setValue: (next: any) => setFormValue(previous => ({ ...previous, [key]: next })) }])) as { [K in keyof typeof formValue]: { value: typeof formValue[K]; setValue: (value: any) => void } },
 reset: setFormValue, setValue: setFormValue, getRawValue: () => formValue,
 invalid: !formValue.nama
 };
  function getNpcs() {
    gameState.stateVersion();
    const allKeys = Object.keys(gameState.npcStates);
    let keys: string[] = [];

    if (viewMode === 'rolling') {
      keys = (gameState.rollingNpcKeys && gameState.rollingNpcKeys.length > 0)
        ? allKeys.filter(k => gameState.rollingNpcKeys.includes(k))
        : allKeys;
    } else if (viewMode === 'local') {
      const loc = (gameState.mcState.locationName ?? gameState.mcState.location ?? '').toLowerCase();
      keys = allKeys.filter(k => {
        const npc = gameState.npcStates[k];
        const npcLoc = (npc?.lokasi ?? npc?.location ?? '').toLowerCase();
        return loc.length > 0 && npcLoc.length > 0 && (npcLoc.includes(loc) || loc.includes(npcLoc));
      });
    } else {
      keys = allKeys;
    }

    const q = (searchControl.value || '').trim().toLowerCase();

    return keys
      .filter(key => Boolean(gameState.npcStates[key]))
      .map(key => ({
        key,
        value: gameState.npcStates[key]!
      }))
      .filter(item => {
        if (!q) return true;
        const name = (item.value.nama || item.key).toLowerCase();
        const role = (item.value.peran || item.value.role || '').toLowerCase();
        const loc = (item.value.lokasi || item.value.location || '').toLowerCase();
        const fac = (item.value.faksi || '').toLowerCase();
        return name.includes(q) || role.includes(q) || loc.includes(q) || fac.includes(q);
      });
  }

  function getNpcSchedule(npcKey: string): NpcDailySchedule | undefined {
    gameState.stateVersion();
    return gameState.npcSchedules?.[npcKey];
  }

  function getArchetypeLabel(npcKey: string, npc: NpcState): string {
    const arch = npc.scheduleArchetype || gameState.npcSchedules?.[npcKey]?.archetype || 'resident';
    switch (arch) {
      case 'resident':
        return 'Penghuni Kediaman';
      case 'companion':
        return 'Rekan Seperjalanan';
      case 'guard':
        return 'Penjaga & Patroli';
      case 'merchant':
        return 'Niaga & Kerajinan';
      case 'scholar':
        return 'Cendekiawan & Riset';
      case 'shadow':
        return 'Operatif Bayangan';
      default:
        return 'Pengelana';
    }
  }

  function toggleScheduleView(npcKey: string) {
    if (expandedScheduleKey() === npcKey) {
      expandedScheduleKey.set(null);
    } else {
      const npc = gameState.npcStates[npcKey];
      if (npc) {
        gameState.ensureNpcSchedule(npcKey, npc);
      }
      expandedScheduleKey.set(npcKey);
    }
  }

  function formatSlotRange(startHour: number, endHour: number): string {
    const pad = (n: number) => String(n).padStart(2, '0') + ':00';
    return `${pad(startHour)}–${pad(endHour)}`;
  }

  function isSlotActiveNow(startHour: number, endHour: number): boolean {
    const rawTime = gameState.mcState.time || '08:00';
    const hour = Number.parseInt(rawTime.split(':')[0] || '8', 10);
    const normalizedHour = Number.isNaN(hour) ? 8 : ((hour % 24) + 24) % 24;
    if (startHour <= endHour) {
      return normalizedHour >= startHour && normalizedHour <= endHour;
    }
    return normalizedHour >= startHour || normalizedHour <= endHour;
  }

  function openCreateNpcForm() {
    const currentLoc = gameState.mcState.locationName || gameState.mcState.location || 'Lokasi Saat Ini';
    const firstFaction = Object.keys(gameState.factions || {})[0] || 'Independen';
    npcForm.reset({
      nama: '',
      peran: `Penghuni & Kerabat ${currentLoc}`,
      scheduleArchetype: 'resident',
      lokasi: currentLoc,
      faksi: firstFaction,
      trust: 65,
      kepribadian: 'Hangat, perhatian, dan mudah diajak bekerja sama',
      tujuan: `Menjaga keharmonisan dan mendukung aktivitas di ${currentLoc}`,
      aktivitas: `Beraktivitas bersama di ${currentLoc}.`,
      gaya_bicara: 'Akrab, sopan, dan tenang'
    });
    editingNpcKey.set('__NEW__');
  }

  function openEditNpcForm(npcKey: string, npc: NpcState) {
    const displayName = npc.nama || npcKey.replaceAll('_', ' ');
    const arch = npc.scheduleArchetype || gameState.npcSchedules?.[npcKey]?.archetype || 'resident';
    npcForm.reset({
      nama: displayName,
      peran: npc.peran || npc.role || '',
      scheduleArchetype: arch,
      lokasi: npc.lokasi || npc.location || '',
      faksi: npc.faksi || npc.faction || 'Independen',
      trust: getNpcTrust(displayName),
      kepribadian: npc.kepribadian || npc.personality || '',
      tujuan: npc.tujuan || npc.goal || '',
      aktivitas: npc.aktivitas || npc.activity || '',
      gaya_bicara: npc.gaya_bicara || npc.voiceStyle || ''
    });
    editingNpcKey.set(npcKey);
  }

  function cancelEditNpc() {
    editingNpcKey.set(null);
  }

  function saveCustomNpc() {
    if (npcForm.invalid) return;
    const val = npcForm.getRawValue();
    const editingKey = editingNpcKey();
    gameState.upsertCustomNpc({
      key: editingKey && editingKey !== '__NEW__' ? editingKey : undefined,
      nama: val.nama,
      peran: val.peran,
      scheduleArchetype: val.scheduleArchetype,
      lokasi: val.lokasi,
      faksi: val.faksi,
      trust: Number(val.trust),
      kepribadian: val.kepribadian,
      tujuan: val.tujuan,
      aktivitas: val.aktivitas,
      gaya_bicara: val.gaya_bicara
    });
    editingNpcKey.set(null);
  }

  function getNpcTrust(displayName: string): number {
    return gameState.getNpcTrust(displayName);
  }

  function interactWithNpc(displayName: string) {
    const actionPrompt = `Aku menemui ${displayName} dan memulai percakapan.`;
    gameState.queueStoryAction(actionPrompt);
  }

  function getFactions(): { id: string; name: string; description: string; reputation: number; leader?: string | undefined }[] {
    gameState.stateVersion();
    const factions = gameState.factions || {};
    return Object.entries(factions).map(([id, val]) => {
      if (val && typeof val === 'object') {
        return {
          id,
          name: val.name || id.replace(/^FAC_/, '').replaceAll('_', ' '),
          description: val.description || '',
          reputation: typeof val.reputation === 'number' ? val.reputation : 0,
          leader: val.leader
        };
      }
      return {
        id,
        name: id.replace(/^FAC_/, '').replaceAll('_', ' '),
        description: String(val || ''),
        reputation: 0
      };
    });
  }

  function getKnowledgeEntityCount(): number {
    return Object.keys(gameState.knowledgeGraph || {}).length;
  }

  function getMoodColor(mood?: string): string {
    if (!mood) return 'text-zinc-500';
    const m = mood.toLowerCase();
    if (m.includes('marah') || m.includes('kesal') || m.includes('hostile')) return 'text-red-500';
    if (m.includes('waspada') || m.includes('curiga')) return 'text-amber-500';
    if (m.includes('sedih') || m.includes('murung')) return 'text-blue-500';
    if (m.includes('senang') || m.includes('ramah') || m.includes('hangat')) return 'text-emerald-500';
    return 'text-zinc-400';
  }
  
  function getMoodColorText(mood?: string): string {
    if (!mood) return 'text-zinc-500';
    const m = mood.toLowerCase();
    if (m.includes('marah') || m.includes('kesal') || m.includes('hostile')) return 'text-red-400';
    if (m.includes('waspada') || m.includes('curiga')) return 'text-amber-400';
    if (m.includes('sedih') || m.includes('murung')) return 'text-blue-400';
    if (m.includes('senang') || m.includes('ramah') || m.includes('hangat')) return 'text-emerald-400';
    return 'text-zinc-300';
  }

 return (

    <div  className={['flex flex-col h-full bg-zinc-950 text-zinc-200 font-sans overflow-hidden'].join(" ")}>
      
      
      <div  className={['h-9 border-b border-zinc-800/80 px-4 sm:px-6 flex items-center justify-between gap-4 bg-zinc-950 shrink-0 text-xs'].join(" ")}>
        
        <div  className={['flex items-center h-full gap-5 shrink-0'].join(" ")}>
          <button
            type="button"
            onClick={() => { activeSection.set('directory'); }}
            
            
            
            
             className={['h-full border-b-2 font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap', (activeSection() === 'directory' ? 'border-emerald-500' : ''), (activeSection() === 'directory' ? 'text-zinc-100' : ''), (activeSection() !== 'directory' ? 'border-transparent' : ''), (activeSection() !== 'directory' ? 'text-zinc-500' : '')].join(" ")}>
            <Icon name="groups" className="text-[14px] w-[14px] h-[14px]" />
            <span>Direktori NPC & Faksi ({getNpcs().length})</span>
          </button>
          <button
            type="button"
            onClick={() => { activeSection.set('graph'); }}
            
            
            
            
             className={['h-full border-b-2 font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap', (activeSection() === 'graph' ? 'border-emerald-500' : ''), (activeSection() === 'graph' ? 'text-zinc-100' : ''), (activeSection() !== 'graph' ? 'border-transparent' : ''), (activeSection() !== 'graph' ? 'text-zinc-500' : '')].join(" ")}>
            <Icon name="hub" className="text-[14px] w-[14px] h-[14px]" />
            <span>Graf Pengetahuan</span>
          </button>
        </div>

        
        {activeSection() === 'directory' ? <>
          <div  className={['flex items-center gap-3 min-w-0'].join(" ")}>
            <div  className={['hidden sm:flex items-center gap-1.5 border-b border-zinc-800 focus-within:border-emerald-500 py-0.5 px-1'].join(" ")}>
              <Icon name="search" className="text-[13px] w-[13px] h-[13px] text-zinc-500" />
              <input
                value={searchControl.value} onChange={(event) => searchControl.setValue(event.target.value)}
                type="text"
                placeholder="Cari karakter, peran, lokasi..."
                
               className={['bg-transparent text-xs text-zinc-200 placeholder:text-zinc-600 focus:outline-none w-40 lg:w-56'].join(" ")} />
            </div>

            <div  className={['flex items-center gap-2 font-mono text-[11px] shrink-0'].join(" ")}>
              <button
                type="button"
                onClick={() => { setViewMode('all'); }}
                
                
                 className={['hover:text-zinc-200 transition-colors whitespace-nowrap', (viewMode === 'all' ? 'text-emerald-400' : ''), (viewMode !== 'all' ? 'text-zinc-500' : '')].join(" ")}>
                Semua
              </button>
              <span  aria-hidden="true" className={['text-zinc-800'].join(" ")}>/</span>
              <button
                type="button"
                onClick={() => { setViewMode('local'); }}
                
                
                 className={['hover:text-zinc-200 transition-colors whitespace-nowrap', (viewMode === 'local' ? 'text-emerald-400' : ''), (viewMode !== 'local' ? 'text-zinc-500' : '')].join(" ")}>
                Sekitar
              </button>
              <span  aria-hidden="true" className={['text-zinc-800'].join(" ")}>/</span>
              <button
                type="button"
                onClick={() => { setViewMode('rolling'); }}
                
                
                 className={['hover:text-zinc-200 transition-colors whitespace-nowrap', (viewMode === 'rolling' ? 'text-emerald-400' : ''), (viewMode !== 'rolling' ? 'text-zinc-500' : '')].join(" ")}>
                Aktif
              </button>
            </div>
          </div>
        </> : null}
      </div>

      
      {activeSection() === 'graph' ? <>
        <div  className={['flex-1 overflow-hidden'].join(" ")}>
          <KnowledgeGraph />
        </div>
      </> : <>
        <div  className={['flex-1 overflow-y-auto'].join(" ")}>
          <div  className={['max-w-[1440px] w-full mx-auto lg:grid lg:grid-cols-12 lg:divide-x lg:divide-zinc-800/80 min-h-full'].join(" ")}>
            
            
            <div  className={['lg:col-span-8 p-4 sm:p-5'].join(" ")}>
              <div  className={['flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-zinc-800/80'].join(" ")}>
                <div  className={['flex items-center gap-3'].join(" ")}>
                  <h2  className={['text-xs font-semibold text-zinc-300 tracking-tight'].join(" ")}>Daftar Karakter, Profil & Jadwal Harian</h2>
                  <span  className={['text-[11px] font-mono text-zinc-500 tabular-nums'].join(" ")}>
                    Lokasi Anda: {gameState.mcState.locationName || gameState.mcState.location || 'Titik Awal'}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => { openCreateNpcForm(); }}
                   className={['text-[11px] font-mono text-emerald-400 hover:text-emerald-300 transition-colors flex items-center gap-1'].join(" ")}>
                  <Icon name="person_add" className="text-[13px] w-[13px] h-[13px]" />
                  <span>Tambah NPC Custom</span>
                </button>
              </div>

              
              {editingNpcKey() !== null ? <>
                <form
                  
                  onSubmit={(event) => { event.preventDefault(); saveCustomNpc(); }}
                   className={['my-3 p-3.5 border border-zinc-800 bg-zinc-900/40 space-y-3 text-xs'].join(" ")}>
                  <div  className={['flex items-center justify-between border-b border-zinc-800/80 pb-2'].join(" ")}>
                    <div  className={['flex items-center gap-1.5 font-semibold text-zinc-200'].join(" ")}>
                      <Icon name="tune" className="text-[14px] w-[14px] h-[14px] text-emerald-400" />
                      <span>{editingNpcKey() === '__NEW__' ? 'Tambah Karakter NPC Custom Baru' : 'Kustomisasi Profil & Jadwal NPC'}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => { cancelEditNpc(); }}
                       className={['text-zinc-500 hover:text-zinc-300 flex items-center gap-1 font-mono text-[11px]'].join(" ")}>
                      <Icon name="close" className="text-[13px] w-[13px] h-[13px]" />
                      <span>Tutup</span>
                    </button>
                  </div>

                  <div  className={['grid grid-cols-1 sm:grid-cols-3 gap-3'].join(" ")}>
                    <div>
                      <label  className={['block text-[11px] text-zinc-400 mb-1'].join(" ")}>Nama Karakter</label>
                      <input
                        value={npcForm.controls.nama.value} onChange={(event) => npcForm.controls.nama.setValue(event.target.value)}
                        type="text"
                        placeholder="Cth: Aiko / Hana / Riku"
                        
                       className={['w-full bg-zinc-950 border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none'].join(" ")} />
                    </div>
                    <div>
                      <label  className={['block text-[11px] text-zinc-400 mb-1'].join(" ")}>Peran & Relasi</label>
                      <input
                        value={npcForm.controls.peran.value} onChange={(event) => npcForm.controls.peran.setValue(event.target.value)}
                        type="text"
                        placeholder="Cth: Keluarga & Penghuni Kediaman"
                        
                       className={['w-full bg-zinc-950 border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none'].join(" ")} />
                    </div>
                    <div>
                      <label  className={['block text-[11px] text-zinc-400 mb-1'].join(" ")}>Pola Jadwal Harian</label>
                      <select
                        value={npcForm.controls.scheduleArchetype.value} onChange={(event) => npcForm.controls.scheduleArchetype.setValue(event.target.value)}
                         className={['w-full bg-zinc-950 border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none'].join(" ")}>
                        <option value="resident">Penghuni Kediaman / Domestik (Resident)</option>
                        <option value="companion">Rekan Seperjalanan / Pendamping (Companion)</option>
                        <option value="scholar">Cendekiawan / Penelaah (Scholar)</option>
                        <option value="merchant">Pedagang / Pengrajin (Merchant)</option>
                        <option value="guard">Penjaga / Ksatria (Guard)</option>
                        <option value="shadow">Operatif Bayangan (Shadow)</option>
                        <option value="wanderer">Pengelana Umum (Wanderer)</option>
                      </select>
                    </div>
                  </div>

                  <div  className={['grid grid-cols-1 sm:grid-cols-3 gap-3'].join(" ")}>
                    <div>
                      <label  className={['block text-[11px] text-zinc-400 mb-1'].join(" ")}>Lokasi Saat Ini / Basis</label>
                      <input
                        value={npcForm.controls.lokasi.value} onChange={(event) => npcForm.controls.lokasi.setValue(event.target.value)}
                        type="text"
                        placeholder="Cth: Ruang Tamu Kediaman Takeshi"
                        
                       className={['w-full bg-zinc-950 border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none'].join(" ")} />
                    </div>
                    <div>
                      <label  className={['block text-[11px] text-zinc-400 mb-1'].join(" ")}>Afiliasi Faksi / Lingkar</label>
                      <input
                        value={npcForm.controls.faksi.value} onChange={(event) => npcForm.controls.faksi.setValue(event.target.value)}
                        type="text"
                        placeholder="Cth: Keluarga & Penghuni Kediaman"
                        
                       className={['w-full bg-zinc-950 border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none'].join(" ")} />
                    </div>
                    <div>
                      <label  className={['block text-[11px] text-zinc-400 mb-1'].join(" ")}>Kepercayaan Awal (0–100)</label>
                      <input
                        value={npcForm.controls.trust.value} onChange={(event) => npcForm.controls.trust.setValue(Number(event.target.value))}
                        type="number"
                        min="0"
                        max="100"
                        
                       className={['w-full bg-zinc-950 border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-100 font-mono focus:border-emerald-500 focus:outline-none'].join(" ")} />
                    </div>
                  </div>

                  <div  className={['grid grid-cols-1 sm:grid-cols-2 gap-3'].join(" ")}>
                    <div>
                      <label  className={['block text-[11px] text-zinc-400 mb-1'].join(" ")}>Kepribadian & Sifat</label>
                      <input
                        value={npcForm.controls.kepribadian.value} onChange={(event) => npcForm.controls.kepribadian.setValue(event.target.value)}
                        type="text"
                        placeholder="Cth: Hangat, telaten, dan perhatian pada detail"
                        
                       className={['w-full bg-zinc-950 border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none'].join(" ")} />
                    </div>
                    <div>
                      <label  className={['block text-[11px] text-zinc-400 mb-1'].join(" ")}>Tujuan & Motivasi Pribadi</label>
                      <input
                        value={npcForm.controls.tujuan.value} onChange={(event) => npcForm.controls.tujuan.setValue(event.target.value)}
                        type="text"
                        placeholder="Cth: Menjaga keharmonisan kediaman dan mendukung protagonis"
                        
                       className={['w-full bg-zinc-950 border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none'].join(" ")} />
                    </div>
                  </div>

                  <div  className={['grid grid-cols-1 sm:grid-cols-2 gap-3'].join(" ")}>
                    <div>
                      <label  className={['block text-[11px] text-zinc-400 mb-1'].join(" ")}>Aktivitas Saat Ini</label>
                      <input
                        value={npcForm.controls.aktivitas.value} onChange={(event) => npcForm.controls.aktivitas.setValue(event.target.value)}
                        type="text"
                        placeholder="Cth: Menyeduh teh hijau di dekat meja rendah."
                        
                       className={['w-full bg-zinc-950 border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none'].join(" ")} />
                    </div>
                    <div>
                      <label  className={['block text-[11px] text-zinc-400 mb-1'].join(" ")}>Gaya Bicara & Mood</label>
                      <input
                        value={npcForm.controls.gaya_bicara.value} onChange={(event) => npcForm.controls.gaya_bicara.setValue(event.target.value)}
                        type="text"
                        placeholder="Cth: Akrab, lembut, dan santun"
                        
                       className={['w-full bg-zinc-950 border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none'].join(" ")} />
                    </div>
                  </div>

                  <div  className={['flex items-center justify-end gap-3 pt-1'].join(" ")}>
                    <button
                      type="button"
                      onClick={() => { cancelEditNpc(); }}
                       className={['px-3 py-1 text-zinc-400 hover:text-zinc-200 font-mono text-[11px]'].join(" ")}>
                      Batal
                    </button>
                    <button
                      type="submit"
                      disabled={npcForm.invalid}
                       className={['px-3.5 py-1 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-zinc-950 font-semibold text-xs flex items-center gap-1 transition-colors'].join(" ")}>
                      <Icon name="check" className="text-[14px] w-[14px] h-[14px]" />
                      <span>Simpan Profil NPC</span>
                    </button>
                  </div>
                </form>
              </> : null}

              {getNpcs().length === 0 ? <>
                <div  className={['py-10 text-center space-y-2 text-xs text-zinc-500'].join(" ")}>
                  <p>Tidak ada karakter yang cocok dengan filter saat ini.</p>
                  {viewMode !== 'all' ? <>
                    <button
                      type="button"
                      onClick={() => { setViewMode('all'); }}
                       className={['text-emerald-400 hover:text-emerald-300 font-mono underline underline-offset-4'].join(" ")}>
                      Tampilkan Semua Karakter
                    </button>
                  </> : null}
                </div>
              </> : <>
                <div  className={['divide-y divide-zinc-800/60'].join(" ")}>
                  {getNpcs().map((npc) => { const displayName = npc.value.nama || npc.key.replaceAll('_', ' ');const schedule = getNpcSchedule(npc.key); return <Fragment key={npc.key}>
                    
                    
                    <div  className={['py-3 hover:bg-zinc-900/20 px-1 transition-colors space-y-2'].join(" ")}>
                      <div  className={['flex flex-col sm:flex-row sm:items-baseline justify-between gap-2'].join(" ")}>
                        <div  className={['min-w-0 space-y-1 flex-1'].join(" ")}>
                          
                          <div  className={['flex flex-wrap items-baseline gap-2'].join(" ")}>
                            <h3  className={['text-xs font-semibold text-zinc-100'].join(" ")}>{displayName}</h3>
                            {npc.value.peran || npc.value.role ? <>
                              <span  aria-hidden="true" className={['text-zinc-700'].join(" ")}>·</span>
                              <span  className={['text-[11px] text-zinc-300'].join(" ")}>{npc.value.peran || npc.value.role}</span>
                            </> : null}
                            {npc.value.faksi ? <>
                              <span  aria-hidden="true" className={['text-zinc-700'].join(" ")}>·</span>
                              <span  className={['text-[11px] text-amber-400/90 font-mono'].join(" ")}>{npc.value.faksi}</span>
                            </> : null}
                            <span  aria-hidden="true" className={['text-zinc-700'].join(" ")}>·</span>
                            <span  className={['text-[10px] font-mono text-zinc-500'].join(" ")}>[{getArchetypeLabel(npc.key, npc.value)}]</span>
                            {npc.value.mood ? <>
                              <span  aria-hidden="true" className={['text-zinc-700'].join(" ")}>·</span>
                              <span  className={[(getMoodColorText(npc.value.mood) + ' text-[11px]')].join(" ")}>{npc.value.mood}</span>
                            </> : null}
                          </div>

                          
                          <div  className={['flex flex-wrap items-center gap-1.5 text-xs text-zinc-400'].join(" ")}>
                            {npc.value.lokasi || npc.value.location ? <>
                              <span  className={['text-emerald-400/90 font-mono text-[11px]'].join(" ")}>{npc.value.lokasi || npc.value.location}</span>
                            </> : null}
                            {(npc.value.lokasi || npc.value.location) && (npc.value.aktivitas || npc.value.activity) ? <>
                              <span  aria-hidden="true" className={['text-zinc-700'].join(" ")}>·</span>
                            </> : null}
                            {npc.value.aktivitas || npc.value.activity ? <>
                              <span>{npc.value.aktivitas || npc.value.activity}</span>
                            </> : null}
                            {(npc.value.aktivitas || npc.value.activity) === 'Berada sendirian setelah ditinggalkan.' ? <>
                              <span  className={['text-[10px] font-mono text-amber-400/90'].join(" ")}>[Terkoreksi Topologi]</span>
                            </> : <>{npc.value._fromSchedule ? <>
                              <span  className={['text-[10px] font-mono text-zinc-500'].join(" ")}>[Jadwal]</span>
                            </> : null}</>}
                          </div>

                          
                          {npc.value.deskripsiFisik ? <>
                            <div className={['text-[11px] text-zinc-500'].join(" ")}><strong className={['font-normal text-zinc-400'].join(" ")}>Fisik:</strong> {npc.value.deskripsiFisik}</div>
                          </> : null}
                          {npc.value.kepribadian || npc.value.tujuan ? <>
                            <div  className={['text-[11px] text-zinc-500 flex flex-wrap items-baseline gap-x-2 gap-y-0.5'].join(" ")}>
                              {npc.value.kepribadian ? <>
                                <span><strong  className={['font-normal text-zinc-400'].join(" ")}>Sifat:</strong> {npc.value.kepribadian}</span>
                              </> : null}
                              {npc.value.kepribadian && npc.value.tujuan ? <>
                                <span  aria-hidden="true" className={['text-zinc-700'].join(" ")}>·</span>
                              </> : null}
                              {npc.value.tujuan ? <>
                                <span><strong  className={['font-normal text-zinc-400'].join(" ")}>Tujuan:</strong> {npc.value.tujuan}</span>
                              </> : null}
                            </div>
                          </> : null}
                        </div>

                        
                        <div  className={['flex items-center gap-3 shrink-0 font-mono text-xs tabular-nums'].join(" ")}>
                          <span  className={['text-zinc-500'].join(" ")}>Trust {getNpcTrust(displayName)}/100</span>
                          <button
                            type="button"
                            onClick={() => { toggleScheduleView(npc.key); }}
                             className={['text-zinc-400 hover:text-zinc-200 transition-colors flex items-center gap-1 whitespace-nowrap'].join(" ")}>
                            <Icon name="schedule" className="text-[13px] w-[13px] h-[13px]" />
                            <span>Jadwal</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => { openEditNpcForm(npc.key, npc.value); }}
                             className={['text-zinc-400 hover:text-zinc-200 transition-colors flex items-center gap-1 whitespace-nowrap'].join(" ")}>
                            <Icon name="edit" className="text-[13px] w-[13px] h-[13px]" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => { interactWithNpc(displayName); }}
                             className={['text-emerald-400 hover:text-emerald-300 transition-colors flex items-center gap-1 whitespace-nowrap'].join(" ")}>
                            <Icon name="chat_bubble_outline" className="text-[13px] w-[13px] h-[13px]" />
                            <span>Temui</span>
                          </button>
                        </div>
                      </div>

                      
                      {expandedScheduleKey() === npc.key && schedule ? <>
                        <div  className={['pt-2 mt-2 border-t border-zinc-800/70 space-y-1.5 text-[11px]'].join(" ")}>
                          <div  className={['flex items-center justify-between text-zinc-400 font-mono'].join(" ")}>
                            <span>Siklus Harian {displayName} (Basis: {schedule.homeLocation})</span>
                            <span>Pola: {getArchetypeLabel(npc.key, npc.value)}</span>
                          </div>
                          <div  className={['grid grid-cols-1 sm:grid-cols-2 gap-1.5'].join(" ")}>
                            {schedule.slots.map((slot) => {  return <Fragment key={slot.period}>
                              <div
                                
                                
                                
                                 className={['border px-2.5 py-1.5 space-y-0.5', (isSlotActiveNow(slot.startHour, slot.endHour) ? 'border-emerald-500/60' : ''), (isSlotActiveNow(slot.startHour, slot.endHour) ? 'bg-emerald-950/20' : ''), (!isSlotActiveNow(slot.startHour, slot.endHour) ? 'border-zinc-800/70' : '')].join(" ")}>
                                <div  className={['flex items-center justify-between font-mono text-[10px]'].join(" ")}>
                                  <span  className={['text-zinc-400'].join(" ")}>{formatSlotRange(slot.startHour, slot.endHour)}</span>
                                  <span  className={['text-emerald-400/90'].join(" ")}>{slot.lokasi}</span>
                                </div>
                                <div  className={['text-zinc-300 leading-snug'].join(" ")}>{slot.aktivitas}</div>
                              </div>
                            </Fragment>; })}
                          </div>
                        </div>
                      </> : null}
                    </div>
                  </Fragment>; })}
                </div>
              </>}
            </div>

            
            <div  className={['lg:col-span-4 p-4 sm:p-5 border-t lg:border-t-0 border-zinc-800/80 divide-y divide-zinc-800/80'].join(" ")}>
              
              <section  className={['pb-5 space-y-2'].join(" ")}>
                <h3  className={['text-xs font-semibold text-zinc-300 tracking-tight'].join(" ")}>Konteks Dunia Aktif</h3>
                <div  className={['space-y-1 text-xs'].join(" ")}>
                  <div  className={['flex justify-between py-1 border-b border-zinc-800/50'].join(" ")}>
                    <span  className={['text-zinc-500'].join(" ")}>Latar Dunia</span>
                    <span  className={['text-zinc-200 font-medium text-right'].join(" ")}>{gameState.activeStory()?.worldSetting || 'Dunia Terbuka'}</span>
                  </div>
                  <div  className={['flex justify-between py-1 border-b border-zinc-800/50 font-mono tabular-nums'].join(" ")}>
                    <span  className={['text-zinc-500 font-sans'].join(" ")}>Waktu Dunia</span>
                    <span  className={['text-emerald-400'].join(" ")}>Hari {gameState.mcState.day || 1} · {gameState.mcState.time || '08:00'}</span>
                  </div>
                  <div  className={['flex justify-between py-1 font-mono tabular-nums'].join(" ")}>
                    <span  className={['text-zinc-500 font-sans'].join(" ")}>Total Memori Lore</span>
                    <span  className={['text-zinc-200'].join(" ")}>{getKnowledgeEntityCount()} Entitas</span>
                  </div>
                </div>
              </section>

              
              <section  className={['pt-5 space-y-3'].join(" ")}>
                <div  className={['flex items-center justify-between'].join(" ")}>
                  <h3  className={['text-xs font-semibold text-zinc-300 tracking-tight'].join(" ")}>Faksi & Kekuatan Sosial</h3>
                  <span  className={['text-[11px] font-mono text-zinc-500 tabular-nums'].join(" ")}>{getFactions().length}</span>
                </div>

                <div  className={['divide-y divide-zinc-800/60'].join(" ")}>
                  {getFactions().map((fac) => {  return <Fragment key={fac.id}>
                    <div  className={['py-2.5 first:pt-1 last:pb-0 space-y-1'].join(" ")}>
                      <div  className={['flex items-baseline justify-between gap-2'].join(" ")}>
                        <div  className={['text-xs font-semibold text-zinc-200'].join(" ")}>{fac.name}</div>
                        <span  className={['text-[11px] font-mono text-zinc-400 tabular-nums'].join(" ")}>Rep {fac.reputation >= 0 ? '+' : ''}{fac.reputation}</span>
                      </div>
                      <p  className={['text-[11px] text-zinc-400 leading-relaxed'].join(" ")}>{fac.description}</p>
                      {fac.leader ? <>
                        <div  className={['text-[10px] font-mono text-zinc-500'].join(" ")}>Tokoh Kunci: {fac.leader}</div>
                      </> : null}
                    </div>
                  </Fragment>; })} {getFactions().length === 0 ? <>
                    <div  className={['py-4 text-xs text-zinc-500'].join(" ")}>
                      Belum ada faksi yang terdaftar di dunia ini.
                    </div>
                  </> : null}
                </div>
              </section>
            </div>

          </div>
        </div>
      </>}
    </div>
  
 );
}
