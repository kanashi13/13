export interface AudioChannelLevels {
  master: number;
  ambience: number;
  leftQuran: number;
  rightCantillation: number;
}

export type SurahSlot = 'qariAh' | 'jinn' | 'nas';

export interface QuranAudioMetrics {
  active: boolean;
  ritualMix: number;
  level: number;
  bass: number;
  presence: number;
}

export const IDLE_QURAN_METRICS: QuranAudioMetrics = {
  active: false,
  ritualMix: 0,
  level: 0,
  bass: 0,
  presence: 0,
};

export interface SpatialAudioEngine {
  isStarted: boolean;
  isMuted: boolean;
  start: () => Promise<void>;
  setMuted: (muted: boolean) => void;
  setLevels: (levels: Partial<AudioChannelLevels>) => void;
  triggerThunder: () => void;
  setSurahUrl: (slot: SurahSlot, url: string) => Promise<void>;
  getQuranMetrics: (delta: number) => QuranAudioMetrics;
  onActiveSurahChange?: (label: string) => void;
  dispose: () => void;
}

const HIJAZ_SCALE = [146.83, 155.56, 185.0, 196.0, 220.0, 233.08, 261.63, 293.66];
const CANTILLATION_SCALE = [110.0, 116.54, 138.59, 146.83, 164.81, 174.61, 196.0];

const SURAH_LABELS: Record<SurahSlot, string> = {
  qariAh: 'Al-Qari’ah (101)',
  jinn: 'Al-Jinn (72)',
  nas: 'An-Nas (114)',
};

function createCavernReverbImpulse(ctx: AudioContext, seconds = 2.6, decay = 2.8): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * seconds);
  const impulse = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
  }
  return impulse;
}

export function createSpatialAudioEngine(
  initialUrls: Record<SurahSlot, string | null>,
  onActiveSurahChange?: (label: string) => void
): SpatialAudioEngine {
  let ctx: AudioContext | null = null;
  let masterGain: GainNode | null = null;
  let ambienceGain: GainNode | null = null;
  let leftGain: GainNode | null = null;
  let rightGain: GainNode | null = null;
  let quranAnalyser: AnalyserNode | null = null;
  let freqBins: Uint8Array<ArrayBuffer> | null = null;
  let thunderNoiseBuffer: AudioBuffer | null = null;

  let isStarted = false;
  let isMuted = false;
  let disposed = false;
  let isHijazChantActive = false;

  // Smoothed audio telemetry state
  let smoothLevel = 0;
  let smoothBass = 0;
  let smoothPresence = 0;
  let ritualMix = 0;
  let holdTimer = 0;

  const surahUrls: Record<SurahSlot, string | null> = { ...initialUrls };

  const levels: AudioChannelLevels = {
    master: 0.8,
    ambience: 0.72,
    leftQuran: 0.88,
    rightCantillation: 0.78,
  };

  const decodedSurahs: Record<SurahSlot, AudioBuffer | null> = {
    qariAh: null,
    jinn: null,
    nas: null,
  };

  const timers: number[] = [];
  const stoppableNodes: AudioNode[] = [];
  let activeBufferSource: AudioBufferSourceNode | null = null;

  const applyGainValues = () => {
    if (!ctx || !masterGain || !ambienceGain || !leftGain || !rightGain) return;
    const now = ctx.currentTime;
    masterGain.gain.setTargetAtTime(isMuted ? 0 : levels.master, now, 0.08);
    ambienceGain.gain.setTargetAtTime(levels.ambience, now, 0.08);
    leftGain.gain.setTargetAtTime(levels.leftQuran, now, 0.08);
    rightGain.gain.setTargetAtTime(levels.rightCantillation, now, 0.08);
  };

  const createNoiseBuffer = (audioCtx: AudioContext, seconds = 5): AudioBuffer => {
    const length = audioCtx.sampleRate * seconds;
    const buf = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
    const data = buf.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.028 * white) / 1.028;
      data[i] = lastOut * 3.4;
    }
    return buf;
  };

  const startCenterHellAmbience = (audioCtx: AudioContext, dest: AudioNode) => {
    const panner = audioCtx.createStereoPanner();
    panner.pan.value = 0;
    panner.connect(dest);

    thunderNoiseBuffer = createNoiseBuffer(audioCtx, 4);

    const rumbleSrc = audioCtx.createBufferSource();
    rumbleSrc.buffer = thunderNoiseBuffer;
    rumbleSrc.loop = true;

    const rumbleFilter = audioCtx.createBiquadFilter();
    rumbleFilter.type = 'lowpass';
    rumbleFilter.frequency.value = 120;
    rumbleFilter.Q.value = 1.8;

    const rumbleGain = audioCtx.createGain();
    rumbleGain.gain.value = 0.56;
    rumbleSrc.connect(rumbleFilter);
    rumbleFilter.connect(rumbleGain);
    rumbleGain.connect(panner);
    rumbleSrc.start();
    stoppableNodes.push(rumbleSrc);

    const windSrc = audioCtx.createBufferSource();
    windSrc.buffer = thunderNoiseBuffer;
    windSrc.loop = true;
    const windBp = audioCtx.createBiquadFilter();
    windBp.type = 'bandpass';
    windBp.frequency.value = 340;
    windBp.Q.value = 4.5;
    const windLfo = audioCtx.createOscillator();
    windLfo.frequency.value = 0.11;
    const windLfoGain = audioCtx.createGain();
    windLfoGain.gain.value = 160;
    windLfo.connect(windLfoGain);
    windLfoGain.connect(windBp.frequency);
    const windGain = audioCtx.createGain();
    windGain.gain.value = 0.14;
    windSrc.connect(windBp);
    windBp.connect(windGain);
    windGain.connect(panner);
    windSrc.start();
    windLfo.start();
    stoppableNodes.push(windSrc, windLfo);

    [41.2, 61.8, 58.27].forEach((freq, idx) => {
      const osc = audioCtx.createOscillator();
      osc.type = idx === 1 ? 'sawtooth' : 'triangle';
      osc.frequency.value = freq;

      const filter = audioCtx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 195;

      const g = audioCtx.createGain();
      g.gain.value = idx === 2 ? 0.065 : 0.11;

      osc.connect(filter);
      filter.connect(g);
      g.connect(panner);
      osc.start();
      stoppableNodes.push(osc);
    });

    const crackleBuf = audioCtx.createBuffer(
      1,
      Math.floor(audioCtx.sampleRate * 0.035),
      audioCtx.sampleRate
    );
    const cd = crackleBuf.getChannelData(0);
    for (let i = 0; i < cd.length; i++) {
      cd[i] = (Math.random() * 2 - 1) * Math.exp(-i / (cd.length * 0.25));
    }

    const scheduleCrackle = () => {
      if (disposed || !ctx) return;
      if (!isMuted) {
        const src = ctx.createBufferSource();
        src.buffer = crackleBuf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1400 + Math.random() * 2600;
        bp.Q.value = 2.2;
        const g = ctx.createGain();
        g.gain.value = 0.03 + Math.random() * 0.06;
        src.connect(bp);
        bp.connect(g);
        g.connect(panner);
        src.start();
      }
      timers.push(window.setTimeout(scheduleCrackle, 90 + Math.random() * 480));
    };
    scheduleCrackle();
  };

  // LEFT CHANNEL: Linked Quran Surah MP3 cycle (or Hijaz vocal synthesis fallback)
  const startLeftQuranLayer = (audioCtx: AudioContext, dest: AudioNode, reverb: ConvolverNode) => {
    const panner = audioCtx.createStereoPanner();
    panner.pan.value = -0.88;
    panner.connect(dest);

    const wetSend = audioCtx.createGain();
    wetSend.gain.value = 0.35;
    panner.connect(wetSend);
    wetSend.connect(reverb);

    const surahOrder: SurahSlot[] = ['qariAh', 'jinn', 'nas'];
    let surahIdx = 0;
    let phraseStep = 0;

    const playNextLeftSegment = () => {
      if (disposed || !ctx) return;
      const key = surahOrder[surahIdx];
      const buffer = decodedSurahs[key];

      if (buffer) {
        isHijazChantActive = false;
        onActiveSurahChange?.(SURAH_LABELS[key]);
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.connect(panner);
        activeBufferSource = src;
        src.onended = () => {
          if (activeBufferSource === src) activeBufferSource = null;
          surahIdx = (surahIdx + 1) % surahOrder.length;
          // Distinct pause between surahs
          timers.push(window.setTimeout(playNextLeftSegment, 3200));
        };
        src.start();
        return;
      }

      // Check if any OTHER surah has already finished decoding
      const readyIdx = surahOrder.findIndex((s) => decodedSurahs[s] !== null);
      if (readyIdx !== -1) {
        surahIdx = readyIdx;
        playNextLeftSegment();
        return;
      }

      // Temporary/offline Hijaz vocal-formant cadence while/if MP3s aren't decoded
      isHijazChantActive = true;
      onActiveSurahChange?.('Hijaz Chant (loading links...)');
      const now = ctx.currentTime;
      const noteIdx = [0, 1, 2, 3, 2, 1, 0, 4, 3, 2, 1, 0][phraseStep % 12];
      const freq = HIJAZ_SCALE[noteIdx];
      const dur = phraseStep % 4 === 3 ? 1.55 : 0.72;

      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);

      const lfo = ctx.createOscillator();
      lfo.frequency.value = 5.1;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 2.6;
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);

      const formant = ctx.createBiquadFilter();
      formant.type = 'bandpass';
      formant.frequency.setValueAtTime(680, now);
      formant.frequency.linearRampToValueAtTime(520, now + dur);
      formant.Q.value = 4.2;

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.22, now + 0.12);
      env.gain.setValueAtTime(0.18, now + dur * 0.72);
      env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      osc.connect(formant);
      formant.connect(env);
      env.connect(panner);

      osc.start(now);
      lfo.start(now);
      osc.stop(now + dur + 0.05);
      lfo.stop(now + dur + 0.05);

      phraseStep++;
      const gapMs = phraseStep % 4 === 0 ? 1850 : 120;
      if (phraseStep % 12 === 0) {
        surahIdx = (surahIdx + 1) % surahOrder.length;
      }
      timers.push(window.setTimeout(playNextLeftSegment, dur * 1000 + gapMs));
    };

    playNextLeftSegment();
  };

  // RIGHT CHANNEL: Synthesized Hebrew Cantillation
  const startRightCantillationLayer = (
    audioCtx: AudioContext,
    dest: AudioNode,
    reverb: ConvolverNode
  ) => {
    const panner = audioCtx.createStereoPanner();
    panner.pan.value = 0.88;
    panner.connect(dest);

    const wetSend = audioCtx.createGain();
    wetSend.gain.value = 0.35;
    panner.connect(wetSend);
    wetSend.connect(reverb);

    const tropePattern = [0, 3, 2, 1, 0, 4, 3, 1, 0];
    let step = 0;

    const playNextTrope = () => {
      if (disposed || !ctx) return;
      const now = ctx.currentTime;
      const baseFreq = CANTILLATION_SCALE[tropePattern[step % tropePattern.length]];
      const dur = step % 3 === 2 ? 2.3 : 1.35;

      const osc1 = audioCtx.createOscillator();
      osc1.type = 'sawtooth';
      osc1.frequency.setValueAtTime(baseFreq, now);
      if (step % 3 === 2) {
        osc1.frequency.setValueAtTime(baseFreq, now + dur * 0.55);
        osc1.frequency.linearRampToValueAtTime(baseFreq * 0.89, now + dur * 0.9);
      }

      const osc2 = audioCtx.createOscillator();
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(baseFreq * 0.5, now);

      const darkFilter = audioCtx.createBiquadFilter();
      darkFilter.type = 'lowpass';
      darkFilter.frequency.value = 460;
      darkFilter.Q.value = 2.8;

      const env = audioCtx.createGain();
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.22, now + 0.24);
      env.gain.setValueAtTime(0.18, now + dur * 0.7);
      env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      osc1.connect(darkFilter);
      osc2.connect(darkFilter);
      darkFilter.connect(env);
      env.connect(panner);

      osc1.start(now);
      osc2.start(now);
      osc1.stop(now + dur + 0.08);
      osc2.stop(now + dur + 0.08);

      step++;
      const pauseMs = step % 3 === 0 ? 1500 : 280;
      timers.push(window.setTimeout(playNextTrope, dur * 1000 + pauseMs));
    };

    timers.push(window.setTimeout(playNextTrope, 650));
  };

  const tryDecodeUrl = async (audioCtx: AudioContext, key: SurahSlot, url: string | null) => {
    if (!url) {
      console.warn(
        `[13] Audio link for "${key}" not set in assets.json — using synthesized Left-channel Hijaz chant.`
      );
      return;
    }
    try {
      const res = await fetch(url, { mode: 'cors' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const arr = await res.arrayBuffer();
      decodedSurahs[key] = await audioCtx.decodeAudioData(arr);
    } catch (err) {
      console.warn(`[13] Failed to decode "${url}", falling back to synthesized chant.`, err);
    }
  };

  return {
    get isStarted() {
      return isStarted;
    },
    get isMuted() {
      return isMuted;
    },
    onActiveSurahChange,
    async start() {
      if (isStarted) {
        if (ctx && ctx.state === 'suspended') {
          await ctx.resume();
        }
        return;
      }
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }

      masterGain = ctx.createGain();
      ambienceGain = ctx.createGain();
      leftGain = ctx.createGain();
      rightGain = ctx.createGain();

      quranAnalyser = ctx.createAnalyser();
      quranAnalyser.fftSize = 256;
      quranAnalyser.smoothingTimeConstant = 0.7;
      freqBins = new Uint8Array(new ArrayBuffer(quranAnalyser.frequencyBinCount));

      const reverb = ctx.createConvolver();
      reverb.buffer = createCavernReverbImpulse(ctx, 2.8, 3.0);
      const reverbOut = ctx.createGain();
      reverbOut.gain.value = 0.5;
      reverb.connect(reverbOut);
      reverbOut.connect(masterGain);

      ambienceGain.connect(masterGain);
      leftGain.connect(quranAnalyser);
      quranAnalyser.connect(masterGain);
      rightGain.connect(masterGain);
      masterGain.connect(ctx.destination);

      isStarted = true;
      applyGainValues();

      // Fetch first surah immediately so real recitation starts fast, then decode the others in background
      await tryDecodeUrl(ctx, 'qariAh', surahUrls.qariAh);
      if (disposed || !ctx) return;

      startCenterHellAmbience(ctx, ambienceGain);
      startLeftQuranLayer(ctx, leftGain, reverb);
      startRightCantillationLayer(ctx, rightGain, reverb);

      // Decode remaining surahs concurrently in background
      Promise.all([
        tryDecodeUrl(ctx, 'jinn', surahUrls.jinn),
        tryDecodeUrl(ctx, 'nas', surahUrls.nas),
      ]).catch(() => {});
    },
    triggerThunder() {
      if (!ctx || !ambienceGain || !thunderNoiseBuffer || isMuted) return;
      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = thunderNoiseBuffer;

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(380, now);
      lp.frequency.exponentialRampToValueAtTime(65, now + 2.6);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.001, now);
      env.gain.linearRampToValueAtTime(0.85, now + 0.08);
      env.gain.exponentialRampToValueAtTime(0.001, now + 3.2);

      src.connect(lp);
      lp.connect(env);
      env.connect(ambienceGain);
      src.start(now);
      src.stop(now + 3.3);
    },
    setMuted(muted: boolean) {
      isMuted = muted;
      applyGainValues();
    },
    setLevels(partial: Partial<AudioChannelLevels>) {
      Object.assign(levels, partial);
      applyGainValues();
    },
    async setSurahUrl(slot: SurahSlot, url: string) {
      surahUrls[slot] = url.trim() || null;
      decodedSurahs[slot] = null;
      if (!ctx) await this.start();
      if (ctx) {
        await tryDecodeUrl(ctx, slot, surahUrls[slot]);
      }
    },
    getQuranMetrics(delta: number): QuranAudioMetrics {
      const safeDelta = Math.min(Math.max(delta, 0.001), 0.1);
      const audible =
        isStarted &&
        !isMuted &&
        ctx !== null &&
        ctx.state === 'running' &&
        levels.master > 0.02 &&
        levels.leftQuran > 0.02;

      let rawBass = 0;
      let rawPresence = 0;
      let rawLevel = 0;

      if (audible && quranAnalyser && freqBins) {
        quranAnalyser.getByteFrequencyData(freqBins);
        const bassAvg = (freqBins[0] + freqBins[1] + freqBins[2]) / (3 * 255);
        let presSum = 0;
        const presEnd = Math.min(16, freqBins.length);
        for (let i = 2; i < presEnd; i++) {
          presSum += freqBins[i];
        }
        const presAvg = presSum / ((presEnd - 2) * 255);

        rawBass = Math.min(1, bassAvg * 1.65);
        rawPresence = Math.min(1, presAvg * 2.1);
        rawLevel = Math.min(1, rawBass * 0.42 + rawPresence * 0.68);
      }

      const sounding = audible && (activeBufferSource !== null || isHijazChantActive || rawLevel > 0.03);
      if (sounding) {
        holdTimer = 1.85;
      } else {
        holdTimer = Math.max(0, holdTimer - safeDelta);
      }

      const active = audible && holdTimer > 0;
      const mixAlpha = 1 - Math.exp(-safeDelta * (active ? 1.7 : 1.1));
      ritualMix += ((active ? 1 : 0) - ritualMix) * mixAlpha;

      const lvlAttack = 1 - Math.exp(-safeDelta * (rawLevel > smoothLevel ? 18 : 6.5));
      smoothLevel += (rawLevel - smoothLevel) * lvlAttack;

      const bassAttack = 1 - Math.exp(-safeDelta * (rawBass > smoothBass ? 16 : 6.0));
      smoothBass += (rawBass - smoothBass) * bassAttack;

      const presAttack = 1 - Math.exp(-safeDelta * (rawPresence > smoothPresence ? 20 : 7.5));
      smoothPresence += (rawPresence - smoothPresence) * presAttack;

      return {
        active,
        ritualMix,
        level: smoothLevel,
        bass: smoothBass,
        presence: smoothPresence,
      };
    },
    dispose() {
      disposed = true;
      timers.forEach((t) => window.clearTimeout(t));
      timers.length = 0;
      if (activeBufferSource) {
        try {
          activeBufferSource.stop();
        } catch {
          // ignore
        }
      }
      stoppableNodes.forEach((n) => {
        try {
          if ('stop' in n && typeof (n as OscillatorNode).stop === 'function') {
            (n as OscillatorNode).stop();
          }
        } catch {
          // ignore
        }
      });
      if (ctx) {
        ctx.close().catch(() => {});
        ctx = null;
      }
    },
  };
}
