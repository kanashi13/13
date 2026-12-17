# 13 — Audio-Reactive Ritual Convergence & Occult Spectacle

Upgrade the nocturnal horror diorama into a living, voice-reactive ritual where active Quran recitation commands every creature, ignites both Stars of David in real time, fractures the cursed meadow with molten fissures, and unleashes atmospheric storm spectacle.

### User Review & Critical Decisions

> [!IMPORTANT]
> All core behavioral, reactive, and visual spectacle directions were confirmed during clarification. One framing preference uses a sensible default that respects manual camera control.

- **Confirmed — Dual-Star Creature Convergence**: While Quran recitation is actively playing, the demonic goat herd breaks from random meadow grazing to gather in an inward-facing ritual circle around the ground Star of David beneath the dead tree; simultaneously, the crow flock and bat swarm abandon their outer farm loops to ascend and spiral tightly around the celestial Star of David in the sky. When recitation pauses or finishes, creatures smoothly disperse back to normal behavior.
- **Confirmed — Full Real-Time Audio Reactivity**: A real-time audio analyzer tracks vocal energy and bass cadence on the Quran channel to pulse both Stars of David, the ground altar braziers, rising embers, and every creature's glowing crimson eyes and horns frame by frame.
- **Confirmed — Four-Layer Horror Spectacle**: Elevate the ritual climax with levitating altar monoliths and glowing earth fissures, diagonal blood rain droplets paired with expanding crimson fog shockwaves, rising spectral shadow wisps from the ritual circle, and gentle auto camera slow-zoom toward the ritual during recitation.
- **Default — Respectful Auto Camera Framing**: Auto slow-zoom gradually eases the camera toward a dramatic low-angle composition framing both the gathered ground altar and the sky sigil whenever recitation is active, and immediately yields if the user drags, zooms, or picks a camera preset (with a toggle in the bottom dock to re-enable anytime).

---

### 1. Overview & Core Concept

- **What It Does**: Transforms the passive cursed farm diorama into an orchestrated, audio-driven supernatural event. As soon as the visitor unmutes or begins the spatial audio experience, the Quran recitation channel acts as the heartbeat of the world—summoning beasts to the twin six-pointed stars, levitating stone monoliths, cracking open glowing fissures across the soil, and driving blood rain and shockwave pulses through the crimson mist.
- **Target Audience / Persona**: Horror visual-art explorers, interactive Three.js showcase viewers, and audio-visual atmosphere enthusiasts experiencing the piece on desktop or laptop browsers.
- **Key Value**: Creates an unmistakable emotional and visual escalation between calm ominous wandering and high-intensity occult ritual convergence, making the spatial Quran audio visually felt across every corner of the 3D scene.

---

### 2. User Experience & Visual Design

- **Key User Flows**:
  1. **Zero-State Entry**: The full-bleed 3D nocturnal farm renders immediately behind the brief `۱۳` flicker intro, keeping the dead tree, ground sanctuary, barn, and celestial Star of David completely unobstructed.
  2. **Awakening the Ritual**: Clicking anywhere on the canvas or tapping the top audio prompt starts the 3-layer spatial Web Audio engine (center hell ambience, left direct-linked Quran MP3 recitation, right synthesized cantillation).
  3. **Active Recitation Climax**: Within seconds of vocal onset, goats trot smoothly inward into a disciplined circle around the ground altar facing the star; crows and bats lift off and orbit the sky sigil; monoliths levitate and tilt; glowing magma fissures pulse across the meadow; blood rain falls through sweeping crimson shockwaves; spectral shadow wisps spiral upward; and the camera slowly eases inward toward the ritual.
  4. **Manual Inspection & Control**: Dragging or scrolling immediately hands control back to damped orbit navigation. The collapsed bottom dock allows switching among the six camera presets, triggering manual lightning omens (`Space`), toggling auto camera framing, adjusting per-channel audio mix levels, or swapping audio/3D asset links without cluttering the viewport.
- **Visual Identity & Theme**:
  - *Aesthetic Direction*: Occult nocturnal cinema — decaying rural Americana fused with dark ritual geometry, 35mm film grain, subtle chromatic aberration, and volcanic crimson bloom.
  - *Color Palette & Mood*: Obsidian midnight (`#060103` background, `#0b0204` exponential fog) pierced by seared blood-crimson (`#e31919` / `#ff2414`), molten ember orange (`#ff6218`), and cold moonlight rim contrast (`#5c7fc4`). UI chrome sits in translucent smoked onyx surfaces (`#0b0507`) with muted parchment text and hairline crimson borders (`rgba(227, 25, 25, 0.25)`), with zero backdrop blur over the WebGL canvas.
  - *Typography & Hierarchy*: Gothic blackletter display (`UnifrakturMaguntia`) for the `13` mark, engraved serif (`Cinzel`) for crisp single-line dock controls, and classical Arabic (`Amiri`) for Surah labels and the Persian numeral intro.
  - *Component Styling & Layout*: Full-viewport `100vw × 100vh` spatial canvas with minimal edge-anchored HUD—top audio hint banner, lower-left corner title signature, and a collapsible single-row bottom control dock. No pill clutter, no pulsating telemetry dots, and strict single-line button labels.
- **Interactive Feedback & Motion**:
  - Smooth exponential smoothing prevents harsh jitter when vocal syllables pause briefly; creatures transition naturally between trot/flap animations and ritual hovering/standing poses.
  - Lightning strikes and recitation vocal peaks synchronize flash illumination, sky shader surges, shockwave expansion rings, and thunder audio.

---

### 3. Key Product Decisions & Trade-Offs

- **Decision 1: Smoothed Envelope + Hold Window for Gathering State**
  - *Chosen Approach*: Combine fast-attack/moderate-release amplitude tracking with a short silence-hold hysteresis window (`~1.8s`) before declaring recitation inactive.
  - *Why*: Real spoken Quran recitation has natural pauses between verses; without a brief hold window, goats would nervously start walking away and immediately turn back between every ayah.
  - *Alternatives Considered*: Instantaneous threshold switching (causes erratic creature jitter) or ignoring actual audio playback state (breaks synchronization when muted or switching Surahs).

- **Decision 2: GPU Shader & Instanced Geometry for Heavy Horror Effects**
  - *Chosen Approach*: Render blood rain via GPU-animated instanced streaks, earth fissures via custom world-space cracked magma shaders with polygon offset, fog shockwaves via additive expanding ring shaders, and shadow wisps via procedural FBM noise planes.
  - *Why*: Delivers dense, cinematic particle and terrain effects with near-zero CPU allocation per frame, preserving smooth frame rates on both hardware GPUs and software WebGL fallbacks.
  - *Alternatives Considered*: CPU-updated individual mesh arrays or high-count dynamic point lights (causes garbage-collection stutters and shader bottlenecks).

- **Decision 3: Non-Intrusive Auto Camera Slow-Zoom**
  - *Chosen Approach*: Apply slow damped radial drift and target blending only when recitation is active, auto-framing is enabled, and no manual drag or preset transition is running.
  - *Why*: Gives an atmospheric movie-like push into the ritual automatically while guaranteeing the user never fights the camera when orbiting manually.
  - *Alternatives Considered*: Locking camera rails during recitation (frustrating for users who want to inspect the barn or sky sigil freely).

---

### 4. Technical Architecture & Data Strategy *(Technical Reference)*

- **Architecture & Component Diagram**:

```
┌───────────────────────────────────────────────────────────────────────────┐
│                         Spatial Audio & Analyzer                          │
│  Center Hell Ambience ──┐                                                 │
│  Left Quran MP3s ───────┼──▶ Real-Time AnalyserNode ──▶ Audio Metrics     │
│  Right Cantillation ────┘       (active, level,         (smoothed pulse,  │
│                                  bass, presence)         hold state)      │
└───────────────────────────────────────┬───────────────────────────────────┘
                                        │ per-frame telemetry
                                        ▼
┌───────────────────────────────────────────────────────────────────────────┐
│                        World Simulation Orchestrator                      │
│   Damped Camera + Slow-Zoom  │  Lightning & Weather  │  Post-FX Composer  │
└──────┬───────────────────────┼───────────┬───────────┼──────────┬─────────┘
       │                       │           │           │          │
       ▼                       ▼           ▼           ▼          ▼
┌─────────────┐       ┌──────────────┐ ┌────────┐ ┌────────┐ ┌──────────────┐
│ Sky & Storm │       │ Ground Altar │ │ Beasts │ │ Swarm  │ │ HUD & Dock   │
│ • Sky Star  │       │ • Ground Star│ │ • Goats│ │ • Crows│ │ • Presets    │
│ • Blood Rain│       │ • Levitating │ │   Ring │ │   Sky  │ │ • Auto-Zoom  │
│ • Crimson   │       │   Monoliths  │ │   AI   │ │   Orbit│ │   Toggle     │
│   Shockwaves│       │ • Earth      │ │ • Eyes │ │ • Bats │ │ • Audio Mix  │
│ • God-Rays  │       │   Fissures   │ │   Pulse│ │   Orbit│ │   & Links    │
│             │       │ • Shadow     │ │        │ │        │ │              │
│             │       │   Wisps      │ │        │ │        │ │              │
└─────────────┘       └──────────────┘ └────────┘ └────────┘ └──────────────┘
```

- **Data Model & State**:
  - **Audio Telemetry Snapshot**: `{ active: boolean, level: number, bass: number, presence: number }` computed once per animation frame from the Left Quran channel's frequency and time-domain bins, smoothed with asymmetric attack/decay and a verse-pause hold timer.
  - **Creature Gathering Targets**: Precomputed radial slots around the ground Star of David (`radius ~6.4m`, aligned to terrain elevation and oriented toward the tree center) for goats, and multi-altitude spiral orbital anchors around the celestial Star of David (`y ~29m, z ~-25m`) for crows and bats.
  - **Spectacle Uniforms**: Shared time, lightning surge, and Quran reactivity uniforms (`uTime`, `uBoost`, `uAudioLevel`, `uRitualMix`) driving the ground fissures, levitating monolith offsets, shadow wisps, blood rain intensity, shockwave ring expansion radius/alpha, and shared creature eye/horn emissive intensity.

- **Interactive Component & State Mapping**:
  - **Audio Engine Start / Unmute / Left Volume Slider**: Initializes or adjusts the `AnalyserNode` feed; muting or sliding Left Quran volume to zero cleanly drops `active` to `false` after decay so creatures disperse naturally.
  - **Auto-Framing & OrbitControls Interaction**: User pointer drag or wheel interaction (`controls` `start` event) immediately cancels active preset transitions and pauses auto slow-zoom; clicking a camera preset smoothly transitions to that view; toggling the dock's Auto Ritual Zoom button restores gentle inward framing during recitation.
  - **Lightning Button / Spacebar & Recitation Peaks**: Triggers sky lightning flash, thunder burst, and ground crimson fog shockwaves radiating across the meadow.

- **Key Sequences & Integrations**:
  - **Direct Quran Audio Streaming**: Continues using the verified CORS-enabled direct MP3 links (`Al-Qari'ah`, `Al-Jinn`, `An-Nas`) with automatic Hijaz synthesis fallback when offline, feeding the same Left-channel bus so audio reactivity and creature gathering work reliably in every environment.
  - **Post-Processing & WebGL Safety**: All new shaders, instanced streaks, and additive wisp/shockwave meshes respect hardware/software WebGL detection and register geometries, materials, and textures for full cleanup on unmount.
