import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Compass,
  Focus,
  Link2,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { initCursedWorld, type CameraPresetId, type WorldController } from './scene/world';
import {
  createSpatialAudioEngine,
  IDLE_QURAN_METRICS,
  type AudioChannelLevels,
  type SpatialAudioEngine,
  type SurahSlot,
} from './audio/audioEngine';
import type { SpeciesType } from './scene/models';

const CAMERA_TABS: { id: CameraPresetId; label: string }[] = [
  { id: 'farm', label: 'Farm' },
  { id: 'ritual', label: 'Ritual Sigil' },
  { id: 'tree', label: 'Dead Tree' },
  { id: 'herd', label: 'Goat Herd' },
  { id: 'barn', label: 'Barn' },
  { id: 'sigil', label: 'Sky Sigil' },
];

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<WorldController | null>(null);
  const audioRef = useRef<SpatialAudioEngine | null>(null);

  const [introDone, setIntroDone] = useState(false);
  const [audioUnlocked, setAudioUnlocked] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [dockOpen, setDockOpen] = useState(false);
  const [showLinksDrawer, setShowLinksDrawer] = useState(false);
  const [activePreset, setActivePreset] = useState<CameraPresetId>('farm');
  const [autoDrift, setAutoDrift] = useState(true);
  const [autoRitualZoom, setAutoRitualZoom] = useState(true);
  const [contextLost, setContextLost] = useState(false);
  const [activeSurah, setActiveSurah] = useState<string>('Al-Qari’ah (101)');
  const [audioLinks, setAudioLinks] = useState<Record<SurahSlot, string>>({
    qariAh: '',
    jinn: '',
    nas: '',
  });
  const [linkNote, setLinkNote] = useState<string | null>(null);
  const [levels, setLevels] = useState<AudioChannelLevels>({
    master: 0.8,
    ambience: 0.72,
    leftQuran: 0.88,
    rightCantillation: 0.78,
  });

  useEffect(() => {
    const timer = window.setTimeout(() => setIntroDone(true), 3300);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    let cancelled = false;

    initCursedWorld(el, setContextLost, () => {
      audioRef.current?.triggerThunder();
    }).then(({ controller, surahUrls }) => {
      if (cancelled) {
        controller.dispose();
        return;
      }
      worldRef.current = controller;
      setAudioLinks({
        qariAh: surahUrls.qariAh ?? '',
        jinn: surahUrls.jinn ?? '',
        nas: surahUrls.nas ?? '',
      });
      audioRef.current = createSpatialAudioEngine(surahUrls, (label) => {
        setActiveSurah(label);
      });
      controller.setAudioTelemetryProvider(
        (delta) => audioRef.current?.getQuranMetrics(delta) ?? IDLE_QURAN_METRICS
      );
    });

    return () => {
      cancelled = true;
      worldRef.current?.dispose();
      worldRef.current = null;
      audioRef.current?.dispose();
      audioRef.current = null;
    };
  }, []);

  useEffect(() => {
    const handleFirstGesture = () => {
      if (audioRef.current && !audioRef.current.isStarted) {
        audioRef.current.start().then(() => {
          setAudioUnlocked(true);
        });
      }
    };
    window.addEventListener('pointerdown', handleFirstGesture);
    window.addEventListener('keydown', handleFirstGesture);
    return () => {
      window.removeEventListener('pointerdown', handleFirstGesture);
      window.removeEventListener('keydown', handleFirstGesture);
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        document.activeElement &&
        ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)
      ) {
        return;
      }
      if (e.key.toLowerCase() === 'h') {
        setDockOpen((prev) => !prev);
      } else if (e.code === 'Space') {
        e.preventDefault();
        worldRef.current?.triggerLightningOmen();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleSelectPreset = (id: CameraPresetId) => {
    setActivePreset(id);
    worldRef.current?.setCameraPreset(id);
  };

  const handleToggleDrift = () => {
    const next = !autoDrift;
    setAutoDrift(next);
    worldRef.current?.setAutoDrift(next);
  };

  const handleToggleRitualZoom = () => {
    const next = !autoRitualZoom;
    setAutoRitualZoom(next);
    worldRef.current?.setAutoRitualZoom(next);
  };

  const handleTriggerLightning = async () => {
    if (audioRef.current && !audioRef.current.isStarted) {
      await audioRef.current.start();
      setAudioUnlocked(true);
    }
    worldRef.current?.triggerLightningOmen();
  };

  const handleToggleMute = async () => {
    if (!audioRef.current) return;
    if (!audioRef.current.isStarted) {
      await audioRef.current.start();
      setAudioUnlocked(true);
    }
    const next = !isMuted;
    setIsMuted(next);
    audioRef.current.setMuted(next);
  };

  const handleLevelChange = (key: keyof AudioChannelLevels, val: number) => {
    const next = { ...levels, [key]: val };
    setLevels(next);
    audioRef.current?.setLevels({ [key]: val });
  };

  const handleApplyAudioLink = async (slot: SurahSlot) => {
    const url = audioLinks[slot];
    try {
      await audioRef.current?.setSurahUrl(slot, url);
      setAudioUnlocked(true);
      setLinkNote(`Linked ${slot} URL`);
    } catch {
      setLinkNote(`Could not fetch ${slot} URL`);
    }
  };

  const handleUploadModel = async (kind: SpeciesType | 'hdri', file: File | undefined) => {
    if (!file) return;
    try {
      if (kind === 'hdri') {
        await worldRef.current?.loadCustomHdri(file);
        setLinkNote(`Loaded HDRI: ${file.name}`);
      } else {
        await worldRef.current?.loadCustomModel(kind, file);
        setLinkNote(`Loaded ${kind}: ${file.name}`);
      }
    } catch {
      setLinkNote(`Could not parse ${file.name}`);
    }
  };

  return (
    <div className="relative w-full h-full bg-[#040102] overflow-hidden">
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {contextLost && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-[#060103]/95 text-red-500">
          <p className="font-cinzel text-sm tracking-widest">
            Graphics context interrupted — restoring scene
          </p>
        </div>
      )}

      <div className="pointer-events-none absolute inset-0 z-10 film-grain opacity-75" />
      <div className="pointer-events-none absolute inset-0 z-10 scanlines opacity-35" />

      {!introDone && (
        <div
          onClick={() => setIntroDone(true)}
          className="absolute inset-0 z-30 flex items-center justify-center bg-black/92 cursor-pointer"
        >
          <span
            dir="rtl"
            className="font-amiri text-[9rem] md:text-[12rem] leading-none text-[#c91010] intro-flicker select-none"
          >
            ۱۳
          </span>
        </div>
      )}

      <div
        className={`pointer-events-none absolute top-5 left-1/2 -translate-x-1/2 z-20 transition-opacity duration-700 ${
          audioUnlocked ? 'opacity-0' : 'opacity-85'
        }`}
      >
        <div className="flex items-center gap-2 text-xs tracking-[0.18em] text-zinc-300/80 font-cinzel whitespace-nowrap">
          <Volume2 className="w-3.5 h-3.5 text-red-500" />
          <span>click anywhere for sound</span>
        </div>
      </div>

      <div
        className={`pointer-events-none absolute left-1/2 -translate-x-1/2 z-20 flex flex-col items-center transition-all duration-300 ${
          dockOpen ? 'bottom-40 opacity-45' : 'bottom-12 opacity-90'
        }`}
      >
        <h1 className="font-gothic text-5xl md:text-6xl leading-none text-[#cf1515] drop-shadow-[0_0_18px_rgba(180,10,10,0.65)]">
          13
        </h1>
        <span className="font-cinzel text-[11px] tracking-[0.34em] text-zinc-400/85 mt-1">
          kanashi13
        </span>
      </div>

      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center max-w-[95vw]">
        <button
          type="button"
          onClick={() => setDockOpen((prev) => !prev)}
          aria-expanded={dockOpen}
          className="flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-medium tracking-wider text-zinc-300 bg-[#120709]/92 border border-red-950/70 rounded-md hover:text-white hover:border-red-800/80 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {dockOpen ? (
            <>
              <ChevronDown className="w-3.5 h-3.5 text-red-500" />
              <span>Hide Controls</span>
            </>
          ) : (
            <>
              <ChevronUp className="w-3.5 h-3.5 text-red-500" />
              <span>Controls</span>
            </>
          )}
        </button>

        {dockOpen && (
          <div className="mt-2 w-full bg-[#0c0406]/95 border border-red-950/70 rounded-lg px-4 py-3 shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1 flex-wrap">
                {CAMERA_TABS.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => handleSelectPreset(tab.id)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      activePreset === tab.id
                        ? 'bg-red-900/75 text-white border border-red-600/70'
                        : 'text-zinc-300 hover:text-white hover:bg-white/5 border border-transparent'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 shrink-0 flex-wrap">
                <button
                  type="button"
                  onClick={handleTriggerLightning}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded border border-red-900/80 bg-red-950/50 text-red-200 hover:bg-red-900/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Zap className="w-3.5 h-3.5 text-red-400" />
                  <span>Lightning</span>
                </button>

                <button
                  type="button"
                  onClick={handleToggleDrift}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    autoDrift
                      ? 'bg-red-950/70 border-red-800/80 text-red-200'
                      : 'bg-transparent border-zinc-800 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Compass className="w-3.5 h-3.5" />
                  <span>Auto Drift</span>
                </button>

                <button
                  type="button"
                  onClick={handleToggleRitualZoom}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    autoRitualZoom
                      ? 'bg-red-950/70 border-red-800/80 text-red-200'
                      : 'bg-transparent border-zinc-800 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Focus className="w-3.5 h-3.5" />
                  <span>Ritual Zoom</span>
                </button>

                <button
                  type="button"
                  onClick={handleToggleMute}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded border border-zinc-800 text-zinc-200 hover:border-red-800/80 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isMuted ? (
                    <VolumeX className="w-3.5 h-3.5 text-red-500" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5 text-red-500" />
                  )}
                  <span>{isMuted ? 'Unmute' : 'Sound'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowLinksDrawer((prev) => !prev)}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    showLinksDrawer
                      ? 'bg-red-950/70 border-red-800/80 text-red-200'
                      : 'border-zinc-800 text-zinc-300 hover:border-red-800/80'
                  }`}
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Audio Links & Models</span>
                </button>
              </div>
            </div>

            <div className="mt-2.5 pt-2.5 border-t border-red-950/50 grid grid-cols-1 sm:grid-cols-3 gap-3 text-[11px] text-zinc-400">
              <label className="flex items-center justify-between gap-2">
                <span className="whitespace-nowrap">Center Ambience</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={levels.ambience}
                  onChange={(e) => handleLevelChange('ambience', parseFloat(e.target.value))}
                  className="w-24 accent-red-600 cursor-pointer"
                />
              </label>
              <label className="flex items-center justify-between gap-2">
                <span className="whitespace-nowrap truncate">
                  Left: {audioUnlocked ? activeSurah : 'Quran Cycle'}
                </span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={levels.leftQuran}
                  onChange={(e) => handleLevelChange('leftQuran', parseFloat(e.target.value))}
                  className="w-24 accent-red-600 cursor-pointer"
                />
              </label>
              <label className="flex items-center justify-between gap-2">
                <span className="whitespace-nowrap">Right Cantillation</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={levels.rightCantillation}
                  onChange={(e) =>
                    handleLevelChange('rightCantillation', parseFloat(e.target.value))
                  }
                  className="w-24 accent-red-600 cursor-pointer"
                />
              </label>
            </div>

            {showLinksDrawer && (
              <div className="mt-2.5 pt-2.5 border-t border-red-950/50 text-[11px] text-zinc-300 space-y-2">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                  {(
                    [
                      ['qariAh', 'Al-Qari’ah URL'],
                      ['jinn', 'Al-Jinn URL'],
                      ['nas', 'An-Nas URL'],
                    ] as const
                  ).map(([slot, label]) => (
                    <div key={slot} className="flex items-center gap-1.5">
                      <input
                        type="url"
                        value={audioLinks[slot]}
                        onChange={(e) =>
                          setAudioLinks((prev) => ({ ...prev, [slot]: e.target.value }))
                        }
                        placeholder={label}
                        className="flex-1 min-w-0 bg-black/60 border border-zinc-800 rounded px-2 py-1 text-[11px] text-zinc-200 focus:outline-none focus:border-red-700"
                      />
                      <button
                        type="button"
                        onClick={() => handleApplyAudioLink(slot)}
                        className="px-2 py-1 rounded border border-red-900/70 text-red-200 hover:bg-red-900/50 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Set
                      </button>
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-zinc-500">Optional 3D GLB/HDRI:</span>
                  {(
                    [
                      ['crow', 'crow.glb', '.glb,.gltf'],
                      ['goat', 'goat.glb', '.glb,.gltf'],
                      ['bat', 'bat.glb', '.glb,.gltf'],
                      ['spider', 'spider.glb', '.glb,.gltf'],
                      ['hdri', 'night.hdr', '.hdr'],
                    ] as const
                  ).map(([key, label, accept]) => (
                    <label
                      key={key}
                      className="px-2 py-1 rounded border border-zinc-800 hover:border-red-800/80 text-zinc-300 hover:text-white cursor-pointer transition-colors whitespace-nowrap"
                    >
                      <span>{label}</span>
                      <input
                        type="file"
                        accept={accept}
                        className="hidden"
                        onChange={(e) => handleUploadModel(key, e.target.files?.[0])}
                      />
                    </label>
                  ))}
                </div>
                {linkNote && <p className="text-[11px] text-red-400">{linkNote}</p>}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
