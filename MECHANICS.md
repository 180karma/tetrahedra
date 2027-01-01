# Tetrahedria Chronicles — Technical Mechanics & Procedural Systems Reference

Compiled directly from `index.html` (57,984 lines, commit `e15ae3e`). Line numbers and identifiers refer to `index.html` so every constant, formula, and algorithm can be checked or tuned directly in the source.

For narrative lore and story context, see [STORY.md](STORY.md). For setup and hosted deployment details, see [README.md](README.md).

---

## Table of Contents

1. [Architecture & World Constants](#1-architecture--world-constants)
2. [RNG, Hashing & Simplex Noise](#2-rng-hashing--simplex-noise)
3. [Climate, Multi-Noise Biomes & Terrain Density Field](#3-climate-multi-noise-biomes--terrain-density-field)
4. [Marching Cubes, Chunk Storage, Meshing & Materials](#4-marching-cubes-chunk-storage-meshing--materials)
5. [Streaming, Far-View LOD Rings, Occlusion Culling & Stippled Transitions](#5-streaming-far-view-lod-rings-occlusion-culling--stippled-transitions)
6. [Water Systems: Sea, Rivers, Creeks, Waterfalls & Shallow-Water Simulation](#6-water-systems-sea-rivers-creeks-waterfalls--shallow-water-simulation)
7. [Procedural Props, Flora Atlas, Ecology & Procedural Textures](#7-procedural-props-flora-atlas-ecology--procedural-textures)
8. [Ancient Ruins Engine](#8-ancient-ruins-engine)
9. [Temple Biome (WFC, 5 Architectures, Atriums, Bridges & LODs)](#9-temple-biome-wfc-5-architectures-atriums-bridges--lods)
10. [Rendering Pipeline, Atmosphere, Shadows & Post-Processing](#10-rendering-pipeline-atmosphere-shadows--post-processing)
11. [Wildlife, Wing Rigs, Flocks, Animal LODs & Fauna Audio](#11-wildlife-wing-rigs-flocks-animal-lods--fauna-audio)
12. [Progression, Combat, Enemy Scaling, Suit Tiers, Building & Portals](#12-progression-combat-enemy-scaling-suit-tiers-building--portals)
13. [Procedural Characters: SDF Bodies, Cloth Simulation & FACELAB](#13-procedural-characters-sdf-bodies-cloth-simulation--facelab)
14. [Audio & Music Systems](#14-audio--music-systems)
15. [Crashed Spacecraft, Procedural Log Engine & Persistence](#15-crashed-spacecraft-procedural-log-engine--persistence)

---

## 1. Architecture & World Constants

The entire game ships as a single self-contained WebGL2 HTML file with **zero external runtime libraries** and **zero bundled image/mesh assets** (all textures, meshes, foliage atlases, portraits, treasure maps, and sound effects are synthesized procedurally at runtime; only music MP3s and self-hosted fonts are loaded externally).

### Core Dimensions (`L1949–1964`, `L2030–2051`)

| Constant | Value | Meaning |
|---|---|---|
| `CS` | `16` | Chunk width and depth (`16 × 16` XZ columns) |
| `CH` | `368` | Chunk height (vertical voxels) |
| `YOFF` | `200` | World Y offset (`y = 0` displays as `Y -200`) |
| `SEA` | `230` | Sea level in voxel coordinates (displays as `Y 30`) |
| `NSEC` | `23` | Vertical culling sections per chunk (`CH / 16`) |
| `DSCALE` | `24` | Density quantization scale for `Int8Array` (`DMAX = 127 / 24 ≈ 5.29167`) |
| `NBK` | `6` | Facing buckets per section (`±X, ±Y, ±Z`) for cone backface culling |
| `NBIO` | `58` | Total biome IDs (`BIO_OCEAN = 0` .. `BIO_TEMPLE = 57`) |
| `NMAT` | `78` | Terrain/material IDs (`M_BARK0 = 32`, `NBARK = 32` per-world bark tints) |
| `SPAWN_OX, SPAWN_OZ` | `1200, -480` | World-space exclusion reference for deep ocean basins & temples |

### High-Level Frame Pipeline

```mermaid
flowchart LR
    A["World Streaming & LOD Plan"] --> B["Shadow Pass (PS / PSF)"]
    B --> C["Sky Dome (PK / KFS)"]
    C --> D["Far Quadtree LOD Rings (PTS / PF / splats)"]
    D --> E["Depth Clear -> Near LOD0 Scene"]
    E --> F["Opaque Chunks (OCCL + Cone Cull)"]
    F --> G["Temples / Ruins / Props / Wildlife / Enemies / Cloth"]
    G --> H["Water & Running Water + Particles"]
    H --> I["Post-FX: Bloom, Shafts, DoF, Tone Map, Vignette"]
```

---

## 2. RNG, Hashing & Simplex Noise

All world generation is deterministic from a single seed string (`L1972–2003`):

- **`xmur3(str)` (`L1973`)**: 32-bit string hash starting at `1779033703 ^ str.length`, mixing with `Math.imul(..., 3432918353)`, rotl 13, and finalizer (`2246822507`, `3266489909`).
- **`mulberry32(a)` (`L1974`)**: Fast 32-bit PRNG (`a += 0x6D2B79F5`, normalized by `2^32`).
- **`setSeed(str)` (`L2002`)**: Truncates seed to 40 chars (default `'chronicles'`), sets `SEEDN`, shuffles `perm`/`pm12` via `seedNoise(r)`, picks global noise offsets `OFX, OFZ = floor(r()*20000) - 10000`, and resets the climate cache (`climReset()`).
- **Coordinate Hashes (`L1976–1977`)**:
  - `hash4(x, y, z, w)`: Linear mix with primes (`374761393`, `668265263`, `1440662683`, `2246822519`) + `SEEDN`, Murmur-style avalanche (`0x7feb352d`, `0x846ca68b`), normalized to `[0, 1)`.
  - `hash3(x, y, z)` = `hash4(x, y, z, 23459)`.
- **Simplex Noise (`L1978–2001`)**:
  - `grad3`: 12 3D gradient vectors in `Float32Array(36)`.
  - `noise2(x, y)`: 2D Simplex scaled by `70` (`F2 = (√3 - 1)/2`, `G2 = (3 - √3)/6`, kernel `(0.5 - r²)⁴`).
  - `noise2d(x, y)`: Analytic-gradient 2D Simplex; returns `70*n` and stores `(d/dx, d/dy)` in `ND`.
  - `noise3(x, y, z)`: 3D Simplex scaled by `32` (`F3 = 1/3`, `G3 = 1/6`, kernel `(0.6 - r²)⁴`).
  - `fbm2(x, z, octaves)`: Normalized fractional Brownian motion (`gain = 0.5`, `lacunarity = 2.03`).
  - Utilities: `smooth(a, b, x)` (cubic Hermite smoothstep), `clamp(x, a, b)`.

---

## 3. Climate, Multi-Noise Biomes & Terrain Density Field

### 3.1 Multi-Noise Climate (`L2066–2822`)

Modeled on multi-noise climate sampling with a **direct-mapped column cache**:
- `CLS = 8192` slots × `CLN = 31` floats (`CLV = Float32Array`), keyed by `(xi*73856093 ^ zi*19349663) & (CLS-1)` where `xi = x*2, zi = z*2`, invalidated by incrementing `CLGEN`.
- Quintile thresholds: `TQ = [-0.307, -0.1, 0.098, 0.307]`, `HQ = [-0.307, -0.099, 0.099, 0.307]`.
- Domain-warped coordinates (`0.0042 * 38`) feed:
  - Continentalness `c` (`0.0019`), erosion/mountain mask `m` (`0.0037`), temperature `t` (`0.0005`), humidity `hu` (`0.00065`), weirdness `w` (`0.0024` + `0.009`), ridge (`0.0105`/`0.024`), hills (`0.017`), and broad relief (`760` / `305` m waves).
- **Plateaus**: `DT = 12` m per tier, `NTIER = 2`, cliff width `CLIFFW = 0.17`.
- **Altitude cooling** inside `biomeAt(x, z, h, jit)` (`L2803–2822`):
  `t = K.t + jit - (h - SEA - K.pl * 0.55) * 0.0045`
- Special overlays resolved before the `(ti, hi, weirdness)` lookup: mushroom islands, icebergs, rivers, deep/banded oceans, ice spikes (`9` m grid), badlands (`TBAND`/`SBAND` 24-entry strata tables), regional exotic biomes, mountain peaks (`h - K.pl > SEA + 31`), and swamps.

### 3.2 Deep Ocean Basins & Structures (`L2118–2226`)

- **`deepN(x, z)`**: At most 1 basin per `DCELL = 7000` m cell (`hash3 <= 0.6`), radius `1150–1550` m, excluded within `R + 2600` m of spawn. Pulls continentalness toward `-0.6` when `dn > 0.28`.
- **`deepTerrain`**: Sea floor `SEA - 60 - 40*core` with terraces (`*9`), canyons (`-(14+12*core)`), core trenches (`-22*core`), and `400` m-cell seamounts (`30–66` m tall, clamped `<= SEA - 7`).
- **`deepStruct`**: 10 structural types (`ty = 0..9`) on `128` m cells (`hash3 <= 0.82`): spire gardens, arches/bridges, drowned marble temples, hydrothermal sulfur/obsidian vent fields, hexagonal basalt columns (`cs = 2.6`), sea stacks, boulder clusters, and knife-edged rock ribs.
- **Sky islands (`skyCell`, `skyIsleAt`)**: one candidate per `SKC = 1150` m cell, kept only where the deep ocean (`deepN > .55`) reaches past its whole shore. Radius 218–264 m, base height `SEA + 56..104`, up to seven islets at heights of their own. Each cluster shares one tiny temple (`templeCellInfo`, key from `SKYA = 4e6`) and one ruin on the main island. Both retain their original slot-zero locations and seeds. On such a column `CL.isl = 1`, `CL.h = CL.rt` is the island's top, `CL.rb` its underside and `CL.fl` the sea bed: anything that grows or is built on land uses `terrainAt`, while chunk and tile builders, water and caves use `bedAt`.
- **`deepIslandAt`**: `440` m-cell islands inside deep basins (`dp >= 0.50`, radius `22–52` m).

### 3.3 Exotic Biomes & Regional Rich Beds (`L2057–2060`, `L2227–2683`)

- `exoticReg` uses a warped `S = 640` m grid (`hash3 <= 0.82`, radius `165–270` m) selecting from `EX_ARID`, `EX_HUMID`, `EX_COOL`, and `EX_TEMP` pools.
- `biomeStruct` (`L2398–2683`) sculpts bespoke relief, arches, spires, craters, karst, hex columns, chalice plateaus, and rich mineral beds (`richBeds` for `BIO_TI = 46` .. `BIO_POTASH = 56`).

### 3.4 4-Block Noise Lattice & Density Field (`L2823–2980`)

To avoid evaluating 7 expensive 3D Simplex fields at every voxel, `fillLat` evaluates them on a **4-block coarse lattice** (`GY = CH/4 + 1 = 93`) and `triL` trilinearly interpolates them per voxel:

| Lattice Field | Purpose | Frequencies |
|---|---|---|
| `L.A` | Cheese caves | `0.041, 0.068, 0.041` (`×0.72`) + `0.06, 0.09, 0.06` (`×0.28`) |
| `L.B`, `L.C` | Spaghetti cave sheets | `0.021, 0.034, 0.021` |
| `L.D` | Mountain overhangs | `0.05, 0.065, 0.05` (`×0.7`) + `0.1, 0.12, 0.1` (`×0.3`) |
| `L.E`, `L.F` | Noodle cave sheets | `0.034, 0.05, 0.034` |
| `L.G` | Cavern pillar modulation | `0.012, 0.02, 0.012` |

**`denAt(L, lx, y, lz, h, mm, C, nearCaves)` (`L2915–2929`)**:
1. Base heightfield: `d = h - y`
2. River tunnel arch roof: if `C.rt > 0`, `d = max(d, min(y - C.rb, C.rt - y))`
3. Mountain overhangs: when `mm > 0.04 && d > -14 && d < 12`, adds `mm * triL(L, L.D) * 10 * k`
4. 3-type caves (cheese, spaghetti, noodle): carved when `y > 1 && d > 0.2 && nearCaves !== 2` and surface-tapered for `dep < 4.5`
5. Frozen sea ice (`C.icy && y === C.iceY`): `d = max(d, 0.45)`. Bedrock (`y === 0`): `d = 4`.

**Shell Chunk Generation + Lazy Deep Generation (`L2946–2980`)**:
- `genChunk(cx, cz)` initially computes only the surface shell from `yE = minH - SHELL(6) - overhangMargin` to `yTop = ceil(maxH + 12)` (filling below with solid `127 / M_STONE`).
- `deepWork()` / `deepGen()` lazily carves underground caves and ores down to `camY - 40` in slices (`20` on touch, `40` on desktop) only when the player is `underground()`.

---

## 4. Marching Cubes, Chunk Storage, Meshing & Materials

### 4.1 Procedural Marching Cubes Table (`L2004–2028`)

Rather than embedding a static 256×16 lookup table, `MC_TRI` is **generated at startup** for all 256 corner sign masks:
- For each of the 6 cube faces, 2-crossing faces link directly; 4-crossing ambiguous faces resolve consistently via `S(cs[0]) ? (3↔0, 1↔2) : (0↔1, 2↔3)` so neighboring cubes never crack.
- Edge links are walked into closed loops, oriented outward against solid corners (`n · (cen - sc) < 0` flips), and fanned into triangles.

### 4.2 Chunk Storage (`L2030–2051`, `L2962–2964`)

Chunks live in `chunks` (`Map` keyed by `(cx + 32768) * 65536 + (cz + 32768)`). Persistent world edits are stored in `mods`, `removed`, `placed`, `fallen`, `removedLeaves`, and `harvested`.

Each chunk holds typed arrays: `den` (`Int8Array`), `mat` (`Uint8Array`), `gh` (`Float32Array(256)`), `wl` (`Uint8Array(256)` water offset above `SEA`), `top` (`Int16Array(256)`), `surf`/`surf0`, and per-bucket acceleration arrays (`oFst`, `oCnt`, `oAx`, `oSin` for `NSEC * NBK = 138` buckets).

### 4.3 Meshing, Flat Shading & Normal Cone Culling (`L3430–3587`)

- **24-byte vertex layout (`vtx`)**:
  - `pos`: `3 × float32` (12 B)
  - `normal` (`3 × int8`) + `m0` (`1 × int8`) (4 B)
  - `brightnessJitter, baryU, baryV` (`3 × uint8`) + `ao` (`1 × uint8`) (4 B)
  - `sky` (`1 × uint8`) + `flags` (`1 × uint8`) + `m1, m2` (`2 × uint8`) (4 B)
- **Flat Shading + Material Blending**: Each triangle writes one geometric face normal identically to all 3 vertices (`flat out vec3 vNF`), brightness jitter (`0.92..1.08`, `×0.85` underside), and barycentrics `(255,0)`, `(0,255)`, `(0,0)`. The fragment shader triplanarly blends the 3 corner materials `(m0, m1, m2)` with parallax occlusion mapping (`pomPlane`).
- **AO & Sky**: 5-point hemisphere check computes `ao = 255 * (1 - occ * 0.13)`; column height gives `sky = max(24, (1 - (tp - cy)*0.085)*255)`.
- **Bucket Sorting & Cone Culling**: Faces are sorted into `key = section * 6 + facingBucket`. Each bucket computes a normal cone axis `oAx` and half-angle sine `oSin = sqrt(1 - md²)` (or `2` if wider than a hemisphere) for CPU cone culling in `drawOpaque`.
- **Material LUT (`matLutTex`, `L5744–5761`)**: `RGBA32F` `128 × 3` lookup texture storing top/side layer indices + POM depths (row 0), specular/shininess/metal/bump (row 1), and variant pairing + soft-ground flag (row 2).

---

## 5. Streaming, Far-View LOD Rings, Occlusion Culling & Stippled Transitions

### 5.1 Near Chunk Streaming (`L14172–14198`)

- `buildOffsets()` sorts `(dx, dz)` chunk offsets within `R = S.rd + 1` radially (`dx² + dz²`).
- `stream(t0, budget)` generates (`ensure`) and meshes (`meshChunk`) within `S.rd² + S.rd` front-to-back, ensuring all 8 neighbors exist first.
- Every 90 frames, unloads chunks beyond `S.rd + 3`, frees foliage past `(FOLD + 40)²`, and frees mid-tree LODs past `(TIMP1 + 40)²`.
- `foliageWork` builds LOD0 foliage within `FOLD + 6` and mid tree LODs within `TIMP1 + 6` (1.5 ms budget during play).

### 5.2 Far-View Quadtree LOD Rings (`L14199–14402`)

```mermaid
flowchart LR
    L0["LOD 0: Full 16×16×368 Chunks (0 .. R[0])"] --> L1["LOD 1: 32×32 tiles, sp=2"]
    L1 --> L2["LOD 2: sp=4"]
    L2 --> L3["LOD 3..n: sp doubles up to 128 (max 8192m)"]
```

- Presets: `LODR = [0, 1024, 2048, 4096, 8192]`, `TN = 32` cells/tile, `MAXSP = 128`, `LODQ = [160, 256, 384]` (`Low`/`Medium`/`High`).
- `lodLevels()`: `R[0] = S.rd * 16`; doubles spacing `sp[L]` (`2, 4, 8, ... <= 128`), `R[L] = min(Q * sp[L], S.lod)`. Transition band width `bandW(V, L) = L === 0 ? 16 : 32 * V.sp[L]`.
- `buildMCg(tx, tz, size, sp)` (time-sliced):
  - `mode = 1` (`sp <= 2`): surface caves + creeks + overhangs + player `mods`
  - `mode = 2` (`sp <= 4`): overhangs + `mods`
  - `mode = 3` (`sp > 4`): heightfield + tunnel roof + sea ice
  - Also populates giant rocks (`sp <= 8`), water/river quads, waterfalls, tree impostors (`tier 0`), tree Gaussian splats (`tier > 0`), coral splats, vine dot clouds, and bush/plant cards (`sp <= 4`).
- `tileCovered(t)` skips `L = 1` tiles completely covered by meshed LOD0 chunks via the `48 × 48` `maskTex` coverage map.

### 5.3 Hardware Occlusion Culling (`L44997–45116`)

- Uses WebGL2 conservative occlusion queries (`gl.ANY_SAMPLES_PASSED_CONSERVATIVE`), one query `c.sq[s]` per `16×16×16` chunk section.
- Sections are drawn front-to-back; previous frame's result skips occluded sections (bypassed if `dist² < 400` or `!S.occ`). Water chunks skip `sq.occl` to prevent holes behind ridges.
- After opaque rendering, padded section AABBs are tested against the depth buffer for the next frame.

### 5.4 Stippled LOD Transitions (`L5791–5808`, `L6087–6091`)

- All LOD rings, trees, temples, and creatures crossfade using **ordered 8×8 Bayer dithering** (`bayer8(gl_FragCoord.xy)` returning `(0.5..63.5)/64`).
- Complementary discard test across overlapping bands: `if (th >= outK || th < 1.0 - inK) discard;` — guarantees zero alpha-sorting artifacts and seamless coverage handoffs.
- `OCCLUDE90` dithers foliage between the 3rd-person camera and the player down to `10%` opacity.

### 5.5 Tree 4-Stage LOD & Impostor Pipeline (`L1965–1970`, `L5295–5378`, `L6804–7178`)

With `FOLD = isTouch ? 40 : GPU_LOW ? 48 : 64`:

| Stage | Range | Representation |
|---|---|---|
| Near | `0 .. TRUNK1` (`~1.44×FOLD`) | 12-sided `NEAR_TR` trunks -> 4-sided chunk trunks (`gTr`) + LOD0 foliage quads (`gF` to `TLOD1 = 0.76×FOLD`) |
| Mid | `TLOD0 .. TIMP1` (`~1.68×FOLD`) | Axial billboard trunks (`gTB`) + camera-facing leaf cards (`gTL`) |
| Impostor | `TIMP0 .. tier 0` | `bakeImpostorsGen`: `8` azimuths × `2` elevations (`0.1, 0.84` rad), `IMPC = 128` px (`96` touch/low, `64` safe), coverage-preserving mips, 4-view blending with independent crown/trunk scaling |
| Far Splat | `tier 1..3` | `fitTreeSplats`: 1–5 fitted 3D Gaussians per tree from the 8 baked views; screen-size floor `1.5 px` with area-compensated alpha fade |

Grass fades over `[26, 38]` m (`[18, 26]` on touch); vines use 24-texel quads -> 48-dot clouds out to `VLOD2 = 2.3×FOLD`.

---

## 6. Water Systems: Sea, Rivers, Creeks, Waterfalls & Shallow-Water Simulation

- **Sea & Water Bodies (`L3789`)**: `seaBody(px, pz)` casts 8 rays (`12..140` m) to distinguish open ocean (`ob = 214`, waves + shore SDF) from calm enclosed ponds/inlets (`ob = 164`).
- **Rivers & Tributaries (`L2075–2118`, `L2692–2779`)**:
  - Main rivers follow zero-crossings of `wField` (half-width `3.2..6.8` m); tributaries follow `tField` (half-width `0.5..3.1` m).
  - `centreOn` projects onto the centerline with 2 Newton steps; `rivTier` walks 16 m steps so plateau tiers stay flat across channels; `flowAt` derives downstream tangent from `wField`'s gradient.
- **Creeks (`L3065–3205`, `L3867–3938`)**:
  - Spawned on `CKC = 56` m cells (`hash3 <= 0.62`), traced downhill up to `CKL = 360` m in `CKSTEP = 3` m steps with momentum (`0.65` new + `0.35` old) + meander noise (`0.045`). Breaches hollows up to `15` m / `2.2` m rim; ends at sea, river, or a pond (`r = 2.6..5.8` m).
  - Steep drops (`dr/dl > 1.3 && dr > 1.6`) carve amphitheatre waterfall headwalls (`fallCut` / `fallFrame`).
  - Meshed on a `1/3` m subgrid (`SUB = 3`) via marching squares with bow-wave/lee/V-wake height & foam around creek rocks.
- **Waterfalls (`L3762–3866`)**:
  - Extracted along `T_ = 0.52` bilinear brink contours on a `4×4` subgrid where drops `>= 0.6` m occur. Curtains follow ballistic arc `fallX(s)` (`FALL_K = 5.67`), raymarching behind for thickness (`0.03..0.45` m), spawning mist/spray/foam particles.
- **Flooded Sea Volume (`L3588–3601`)**: `floodStep` spreads sea water into dug cavities below `SEA` via `y`-bucketed 6-neighbor BFS (deepest first).
- **Running Water Simulation (`L3602–3728`)**:
  - Virtual-pipes shallow-water solver (`W_G = 9.81`, `W_DT = 1/20` s, damping `0.985`, `W_CAP = 4`).
  - Held columns (`wHeld`: sea, river, creek, flooded pit) keep constant surface level and spill into dug/wet neighbors.
  - Evaporation/infiltration (`0.004`/s shallow, `0.0004`/s deep); quiet chunks sleep after `60` steps (`3` s).
  - `runWaterMesh` emits a continuous `0.5` m marching-squares sheet plus `drawFallsC` curtains over drops `>= 1.5` m.

---

## 7. Procedural Props, Flora Atlas, Ecology & Procedural Textures

### 7.1 Rocks & Giant Rocks (`L3003–3064`, `L3207–3334`)
- Regular rocks: `5` m jittered grid (`ROCKBIO` + slope/mountain bias) plus `14` m talus boulder clusters with `1.2` m minimum walkable gaps.
- Giant crags (`giantCell`): `44` m cells on mountain slopes (`mt > 0.28 && sl > 0.18`), radius `4..28` m scaled by local relief, ringed by `3..7` downhill boulders.
- Settled against `trueDen` via 48 Fibonacci shell points; meshed with `MC_TRI` from tilted ellipsoid + 2-octave `noise3` + bedding planes (`rockFRaw`), supporting spherical digging cutouts (`ROCKCUT`). Collision disables once `>= 65%` dug away.

### 7.2 Trees, Palms, Shrubs, Vines, Crystals & Great Corals
- **13 Tree Archetypes (`SP_OAK=0..SP_BAMBOO=12`)** on `7` m cells (`treesIn`). Includes curved palms with `17..21` folded ribbon fronds, multi-culm bamboo (`4..8` culms), cap-and-gill mushrooms, hanging lianas, and buttress roots.
- **Shrubs (`3.5` m cells)**: 3 crossed billboards (plus 2-blade `Alocasia` ear rosettes).
- **Crystals (`23` m cells)**: 3–6 hexagonal prisms (`M_CRYSTAL`) with point light emission.
- **Great Corals (`7` m cells in deep basins `dp >= 0.6`)**: 9 real 3D mesh growth forms (`arborescent`, `corymbose`, `columnar`, `digitate`, `foliose`, `freeliving`, `massive`, `tabular`, `encrusting`).

### 7.3 Procedural Foliage Atlas (`L4259–4834`, `L5113–5284`)
- `2560 × 2560` canvas (`ACOLS = 20`, `AT = 128` px/tile, 3 px gutter).
- Generates world-specific herbs (`single`, Gielis superformula `fused`, `spike`, `umbel`, `cup`, `pompom`, `bell`, `berry`, `fern`, `mushroom`, `succulent`, `ball`, `reed`, `cushion`, `horsetail`, `shoot`, `clubmoss`, `grass`).
- Pigmentation includes 8 patterns with **Turing reaction-diffusion** (`turingTex`) and **Vogel golden-angle** (`2.39996` rad) floret spirals.
- `uploadAtlas()` creates 6 mip levels using **binary-search alpha coverage preservation** + transparent-texel color bleed, plus a tangent-space normal/height/AO map (`atlasNTex`).

### 7.4 Ecology, Guilds & Mineral Nodes (`L4836–5111`)
- 11 elements `EL` (`E_H2O = 0 .. E_C = 10`). Every species has `needs`, `makes`, and an ecological `role` (`Producer`, `Nitrogen fixer`, `Decomposer`, `Litter maker`, `Reef builder`).
- `assembleGuilds()` groups habitat species into nutrient-closed communities balancing `[N, P, C]` against soil reserves (`ABIO`). `LEDGER` tracks harvesting and felling so removing a supplier starves dependants until regrowth.
- **Mineral Nodes (`NCELL = 24` m grid)**: 8 ore types (`coal`, `iron`, `copper`, `apatite`, `sulfur`, `gold`, `clay`, `marble`), depth `4..50` m, radius `2.4..5.2` m. `soilAt` mixes regional geology with upward leaching from nodes within `22` m.

### 7.5 Procedural Texture Tile Array (`L5379–5761`)
- `TEXTURE_2D_ARRAY` (`tileTex`, unit 4) with `NTX = 126` layers (`56` base tiles + `2 × 35` UV-warped mottled/coarse variants), default `128 × 128` px (`256 >> texINow`).
- Built from strictly periodic value noise (`vn`, `fb`) and periodic Worley cellular noise (`wor`). Bark tiles are luminance-normalized to mean `140` for clean `uBark` tinting.
- Companion `detTex` (unit 12) stores Sobel normal (`RG`), custom/luminance height (`B`), and multi-scale cavity AO (`A`).

---

## 8. Ancient Ruins Engine

Located at `L22068–24113`.

### 8.1 Placement & Sector Streaming
- `RSEC = 384` m sectors, `RUIN_RARITY = 1/9`. `ensureRuinSectors()` keeps 3×3 sectors around the player, registers flora suppression footprints (`footRuin`) within `900` m, and settles `r.y` from a 9×9 elevation grid (`ruinSiteY`) once chunks load within `190` m.
- `findDryRuinSpot` runs up to 60 tries rejecting `< 420` m from spawn, `< 260` m from existing ruins, explored areas, `< SEA + 2.6`, and water biomes, scoring flatness across a 5×5 grid + 8-ray rings.
- **Buried ruins**: rocky cave halls may become a `Sunken Archive` (a ruin of any style) or a `Buried Sanctum` (`HYPOGEUM`, a whole low temple built by `emitHypogeum`). `ensureRuinSectors()` registers those within three cells in both storeys (`r.under`, floor at the hall's `y`); they are built only within 96 m and 46 m up or down, and are found by coming near or with the scanner.
- `planPrecinct` / `buildPrecinct` adds an entry avenue (braziers, columns, gateway, slabs) and a perimeter ring (shrines, halls, colonnades, caches, fallen stones, walls).

### 8.2 Foundations, Stairs & 10 Architectural Styles
- Buried plinth depth `D = max(3.1, 1.3 - low)` with up to 6 downhill stepped courses (`top = -1.6 - 1.05*(k-1)`, `e = E0 + 0.62*k`), upper terrace steps, flagstones, and up to 59 front stair steps (`0.36` m run, `0.2` m drop) with cheek walls.
- **10 `RUIN_STYLES`**: `greekruin`, `romanruin`, `egyptruin`, `sumer`, `persepolis`, `angkor`, `tikal`, `inca`, `nanmadol`, `zimbabwe`.
- **3×3 Modular Plan (`CW = 5.4` m)** with 10 preset plans (50% horizontal mirror) eroded by a continuous **ruination envelope** (`makeRuinEnv`: smoothstep collapse heights minus `fbm2` erosion noise, quantized by `cfg.q`).
- **Weathered Stone Shader (`markRuinStone`, `L7686–7745`, `L8051–8118`)**: encodes style + masonry mode (`+20` weathered rock, `+40` flat irregular courses, `+60` round drum courses) per vertex, driving 3D `ruinRock`, hand-laid `ruinCourses`, rain streaks, lichen, moss, and 6-step parallax relief.

### 8.3 Inscriptions, Seal Trials, Chests & Treasure Maps
- **Monuments**: Obelisk (`pillar`) or sarcophagus (`tomb`) with glowing inlays (`[255,216,108]` unscanned -> `[146,188,255]` scanned) containing the 20 `ANCIENT_WRITINGS` (`aw_01..20`). Scanning awards `150` XP (`25` duplicate) and marks the nearest undiscovered ruin.
- **Seal Trials (`vaultTrial`, `L22391`)**: 3 front levers on the central vault; correct lever is `(r.seed >>> 0) % 3`. Wrong answer deals `ceil(VITAL.hp * 0.5)` damage (2nd wrong answer is fatal). Correct answer opens split basalt doors to reveal an artifact egg (`+5` Karma).
- **Ancient Chests (`emitAncientChest`, `L23758`)**: Gold-trimmed stone chests with recessed wood card and cubic-eased lid (`58` m active range). Drop `2–3` rare items + `30` XP.
- **Treasure Maps (`drawTreasure`, `L23868`)**: Ruin chests (`shrine` 75%, `cache` 50%) drop an `840 × 640` (1.5× supersampled) procedurally drawn parchment map pointing to the nearest unmapped temple, complete with terrain washes, coastal ripples, 24 m contours, hand-inked biome icons, red dashed route, red X, and a 5-line clue (`templeNote`).

---

## 9. Temple Biome (WFC, 5 Architectures, Atriums, Bridges & LODs)

Located at `L2232–2443` and `L24114–29186` (ported from Angkor-style WFC module architecture).

### 9.1 Site Generation (`templeCellInfo`, `L2249`)
- Grid spacing `TEMPLE_GRID_S = 1400` m (`86%` empty, `7%` **tiny**, `7%` **full**), excluded `< 360` m from spawn.

| Variant | Biome Radius `R` | Sides | Grid | Terraces `NL` | Max Stories | Tower Width |
|---|---|---|---|---|---|---|
| Tiny | `128` m | `4` | `2..4` | `2` | `1..3` | `1` |
| Full | `275–350` m | `4, 6, 8` | `12` | `4` | `3` | `4` |
| Inca override (`arch=4`) | `350` m | `8` (from `4`) | `12` | `4` | `3` | `4` (on terraced mountain `SEA + 90..101`) |

- Module scale: `CELL_M = (1.2 * 1.3) / 0.112 ≈ 13.9286` m.
- Standing-wave **cymatic energy** (`cymaticEnergy`) blended with `templeTerrainNoise` (`0.45 * es + 0.55 * land`) sets terrace levels `L` (neighbor delta clamped `|dL| <= 1`) and storey counts `st`.
- **4 Climates** (`TEMPLE_FLORA`): `0` Meadow (`BIO_TEMPLE`), `1` Snow (`BIO_SNOW`), `2` Desert (`BIO_DESERT`), `3` Rainforest (`BIO_RAINFOREST`).
- **5 Architectures** (weighted by climate): `0` Khmer, `1` Indian, `2` Aztec, `3` Maya, `4` Inca.
- **Portal Pad**: Placed east of the temple center at `polyR * cos(π/sides) * 1.045 + 50` m.

### 9.2 Three-Layer Wave Function Collapse (WFC)

```mermaid
flowchart TD
    W1["Layer 1: Room/Module WFC (runWFC)<br/>17 states: court + 4-bit door masks"] --> W2["Layer 2: Circulation & Stair Hall WFC<br/>Union-Find MST + cycles + paired stair halls"]
    W2 --> W3["Layer 3: Atrium WFC (planAtriumWFC)<br/>Multi-storey stairs + 9 half-bay ornaments"]
```

1. **Module Layout (`runWFC`, `L26587–26651`)**: `NV = 17` states (`0` = courtyard, `1..16` = 4-bit door masks). Doors cannot meet solid walls, span `|dL| >= 2`, or open off-map at `L >= 2`. Collapses minimum Shannon entropy with up to 10 retries, classifying `court`/`pool`, `library`, `gopura`, `gallery`, `pavilion`, and `prasat`.
2. **Circulation (`connectRooms` / `collapseCirculation`, `L26786–26861`)**: Builds a Union-Find MST plus degree-2 cycles, connects 4 exterior entries, and WFC-collapses stair halls (`-1` spiral/single or `0..3` paired 2-cell halls).
3. **Atrium WFC (`planAtriumWFC`, `L27119`)**: For `k >= 2` blocks, collapses alternating stair flights (`[side, mirrored]`, no consecutive same-side flights) and 9 half-bay ornament types (`figure`, `colossus`, `lamp`, `spout`, `wheel`, `arch`, `roots`, `banner`, `shelf`) with symmetry, ground-level, and adjacency constraints.

### 9.3 Architectural Styles, Components, Pools, Bridges & Sealed Vaults
- **Styles**:
  - **Khmer**: Aisled vaulted galleries, lotus-bud/Bayon face towers, stepped laterite pyramids, quincunx, hanging lotus atrium vault.
  - **Indian**: Red/ochre sandstone, stepped slab roofs + `kalasha`, `shikhara`/`amalaka`, Dravidian `gopuram`, bracket-figure atrium.
  - **Aztec**: Limestone + red clay frieze, `merlons`, flared crests, round wind-god temples, twin shrines, `serpentHead`/`greca`/`sunSkull`.
  - **Maya**: Cream limestone, pierced `roofComb`, Chaac mosaic masks, steep pyramids, observatory towers, `stela`/`ballring`.
  - **Inca**: Dark polygonal granite, thatched hip roofs (`TX.DRYGRASS`), trapezoid niches/gates, round temples, `intihuatana`, summit mountain.
- **Climate Shader Overlays (`L26436–26470`)**: Procedural moss (`[0.36, 0.18, 0.05, 0.68]`), dynamic snow with **real-time player footprints** (`uTrail` / `trailHere`, added in `add4245`), and blown sand.
- **Components**: 8+ wall art styles, 9 window styles (real openings cut by `passage()`), 8-bit greeble mask (naga spouts, antefixes, gutters, hanging lamps, cloth banners, missing stones, lanterns, urns), giant support piers + arch ribs when elevated over terrain (`> 0.65` m), banyan fig roots, and vines.
- **Pools & Atriums**: `planWater` merges up to 3 adjacent pool courts into water surfaces with fountains, lotus basins, waterfalls, and underwater flora; `planAtriums` carves corbelled vaults (`s(t) = R0*(1 - 0.9*t^1.7)`) with clerestory drums and central basins/statues.
- **Roof Terraces & Walkable Bridges (`planWalks`, `L26670–26716`, `e15ae3e`)**: Finds matching-height pairs (`gap = 1..5`, `|ha - hb| < 0.115`) and adds up to `max(2, round(list.length/14))` corbelled-arch naga bridges (`W = 0.13`), promoting endpoints to open-air parapet terraces with gate openings and corner stair headhouses.
- **Sealed Temple Vaults (`planVaults`, `L23621`)**: Up to `0..3` non-essential pavilions sealed with dropping stone slabs and 4 puzzle types (`shards`, `totems`, `fires` lights-out, `song` 5-note sequence), rewarding `1–4` chests + an artifact egg (`+80` XP).

### 9.4 Lighting, Rain Shelter, Collision & 5-Level LODs
- **Lighting (`templeLight`, `roomLight`)**: Cyan crystal (`[0.40, 0.84, 1]`, 1-in-4 lamps) vs warm flame (`[1, 0.56, 0.24]`), fading on dusk/dawn. Indoor `roomLight()` samples a `32 × 352` `RGBA32F` `roomData` texture propagating light across doorways.
- **Rain Shelter (`isCovered`, `L28803`)**: True under plinths, inside non-court modules, or under walkable bridges; gates shader rain ripples, rings, streaks, and wet specular.
- **Collision & Camera**: Smooth analytical `stairRampAt` ramps (5 stair kinds) + `closestPtTri` against spatial hash grids (`base 5m`, `pillar 3m`, `unit 1.5m`), skipping `isPassage()` openings. 3D DDA `raycast` (96 steps). Camera uses a 5-ray padded sweep + 3 push-out passes (`pad = 0.24` m).
- **5-Level Streaming LODs (`L24142`, `L28281`)**:
  - **LOD 4**: Far massing (`> 425–440` m), built immediately on load.
  - **LOD 3**: Shadow-map pass & far transition (`dMod >= 4.5`).
  - **LOD 2**: Full exterior + source of all collision triangles (`dMod < 4.5`), built incrementally within `480` m.
  - **LOD 1 / 0**: Close detail (`dMod < 1.3`), octree-displaced `DISP` quads (friezes, lotus, devatas) built 1 unit/frame.
  - **Rooms**: Built on demand (`dMod < 2.6`), toggling `uCut = 1`. Transitions stipple-crossfade over `SWAP_T = 0.45` s.

---

### Stone warriors (trial rooms)

- `planTrials(T)` picks empty single or double chambers after the sealed rooms and chests are placed. Small temples: 1-2 small warriors. Large: 1-3 small and 3 medium (each holds a portal shard), plus a gate room.
- `AR` holds the running trial. While `AR.on`, `AR_SOLID` replaces the temple for collision, rays, camera and drawing, and nothing outside the hall is drawn.
- `buildHall` / `drawHall` (temple engine) make the hall from `wallBay` modules in loose parts; `arPlace` slides them.
- `makeWarrior(tier, seed, ...)` bakes the body per bone; poses reuse the long-arm clips (`ST_CLIPS`). Moves are in `AR_MOVES`, tiers in `TRIAL_TIERS`, level scaling in `arHard()`.
- Boss: break the 2 knee crystals and it kneels (`W.kneel`), break the 2 shoulder crystals while it is down, then the heart is open for a few seconds. Three phases.
- Hand weapons only: `arBars()` / `arNoGuns()` refuse everything fired or thrown, and `arHurt` ignores damage that is not melee. The hand weapon is drawn when the fight starts and put away after.
- Small warriors keep time (`W.rh`, `makeRhythm`, `stepRhythm`): a seeded phrase of 3-6 beats, 1 = strike, 0 = block, with its own tempo. A blow out of time is parried (`rhParry`) and answered on the next beat. A faultless phrase breaks its guard. Signs: `rhWalls` (walls and over its head), `#arBar`.
- Champions block about half the blows that land while they wait (`W.blocks`, at most 3 in a row); strike while the weapon is spent.
- Speech before the fight: `AR_LINES`, `arTalk`. Battle music starts 3 s after the room is entered and fades in over 3 s (`gameMusicFight`).
- Saved in `LORE.vaults`: `site#(50000+room)` with `s` beaten, `egg` shard taken; `site#60000` with `sh` shards held, `n` shards set, `s` boss beaten.

- After a small or medium fight `arCloseFilm` draws the hall in, then `AR.phase='blend'` draws hall and temple together with complementary stipple (`TEMPLE_BIOME.stip`). `arCloseSpot` picks the clear place to stand.

### Villages, wading and rain

- `springCell` picks the land of a hot spring village: `gentle`, `slope` or `steep` (`site.land`). `L.st` holds the rise between each pair of rows, `L.bank(q)` the slope of each side of the valley.
- Pool beds use the river's gravel texture (`MAT.ROCK` with variant 9).
- `wadeTop` gives the water surface of any kind, shallow streams included. `stepWaders` lets animals and soldiers near the player stir it; rings live in `WAKE_BUF` / `WAKE_Y`.
- The head lamp goes out inside a village (`vilK` in `gatherLights`).
- Raindrop rings (`RNFN`) hash whole numbers, so they stay random far from the origin.

## 10. Rendering Pipeline, Atmosphere, Shadows & Post-Processing

Located at `L5791–8777` and `L42935–45269`.

- **Targets**: `RGBA16F` HDR (fallback `RGBA8`), `2×`/`4×` MSAA (`RT.sFB` -> resolved `RT.cFB`), 5-level bloom mip chain (`RT.b[0..4]`), quarter-res light shaft buffer (`RT.sh`).
- **Shadows**: Texel-snapped orthographic `LVP`, `polygonOffset(1.6, 3.0)`, alpha-cutout wind-swayed foliage shadow shader (`PSF`), 4-tap PCF (`b = 0.0004`) with border fade.
- **Atmosphere & Sky (`KFS`, `FOGFN`, `DUSKFN`)**:
  - 5-stage solar elevation sky blending (`wNgt`, `wTwil`, `wHor`, `wGold`, `wDay`), anti-solar Belt of Venus, 2-layer parallax curved-earth clouds (`Re = 85`) with dual-lobe Henyey-Greenstein + powder scattering, and sunset subsurface scattering through grass & snow.
  - Two-layer exponential height optical depth: broad Rayleigh air (`~80` m scale height) + low valley/water mist (`~12` m scale height) + Mie solar aureole. Underwater uses Beer-Lambert absorption.
- **Post-Processing (`postFX`, `COFS`)**:
  - 5-tap thresholded bloom downsample (`1.2` HDR / `0.88` LDR) + 8-tap additive tent upsample.
  - 32-step radial light shafts (`decay = 0.96`).
  - Final composite: underwater/dive pressure UV wobble, 32-tap golden-angle DoF, 8-tap distant temple blur, horizon blur, grapple radial blur, soft-shoulder tone mapping (knee `0.72`), saturation `1.08`, S-curve, vignette, damage flash, and `1/255` dither.

---

## 11. Wildlife, Wing Rigs, Flocks, Animal LODs & Fauna Audio

- **Floating mountains (`hangCell`, `hangAt`, `hangFalls`)**: Clusters of 4 to 13 rocks over land and sea, one candidate per `HANGC` (980 m) cell of noise space, never within 240 m of the start, over a temple or village, or where the ground is above SEA+44. In their columns `CL.isl` is 2, `CL.h`/`CL.rt` the top, `CL.rb` the underside, `CL.fl` the untouched ground. Use `bedAt`, `bedUnder` or `footY` for the ground beneath and `terrainAt` for the top. `hangOff` gives the land without them (spawn search, giant crags) and is never cached. `treesIn` marks trees that stand below with `low`; `skyUnder` keeps the ground beneath lit; `hangFalls` puts water sources in the flanks, which then follow the ordinary water rules. Dev tools: *Go to Floating Mountains*.
- **Hanging roots and vines (`hangSources`, `hangGrow`, `stepHang`, `drawHang`)**: Every floating mountain, sky island and islet within `HANG_FAR` gets one mesh of roots and leafy vines from its rim, flanks and underside, grown over many frames from `climCompute` columns. Drawn by `drawCapital` (`m.cap` 7, `m.hang`) in both depth ranges: all of it with the far land, and inside the detailed terrain (`uNearCut`) with the near. `uSwB.w` below 0 makes the hull shader swing it in the wind. The clusters also stand over open sea and the deep ocean, clear of the sky islands. Each strand is cut into segments of about 4 m (`hangSeg`), and each segment takes its own level from its distance to the player (`HANG_AT`): 3 is the plain cut (to 55 m), 2 (to 130 m) and 1 (beyond) are thinner and lose colour in the hull shader (`uHang`), 4 (within 18 m) has bark ridges, rootlets and folded leaves, 5 (within 7 m) adds toothed and veined leaves, wound shoots, tendrils, moss and fungi. Levels 1 to 3 are baked per rock; 4 and 5 are grown a few per frame into fixed pools (`HANGP`, `hangClose`) and level 3 stands in until they are ready. `hangDraw` picks and culls by 9 m cells. Dev tools, Vine Detail Levels colours the segments by level.
- **Sunken temples (`sunkCell`, `sunkSite`, `buildSunk`, `stepSunk`, `sunkLife`, `penSwim`)**: The level 128 m deep-sea cells of `deepStruct` type 2 with over 40 m of water carry a three-storey temple of fifteen 9 m rooms; its ground is `CL.sm` 9 before it is cleared. Every room has a chest (`LORE.vaults` keys from 60000), no warriors, no boss, no inscription. About three rooms in four hold one small aggressive animal with `a.pen`, which `penSwim` keeps in its room. Drawn by `drawCapital` (`m.cap` 6, stone is material 24) with the leviathans' fittings on 8, 4 and 2 m modules. Dev tools: *Go to Sunken Temple*.
- **Leviathans on the module system (`leviBody`, `LEVI_STEPS`, `leviBake`, `leviPartition`, `drawLeviathans`)**: Four times their old size (170 to 230 m). The old model is the lowest detail. Within `LV_REACH` a hull of about 120,000 triangles takes over, built over a few frames in `LEVI_STEPS` and drawn by the ships' own `drawCapital`: 16-unit hull cells in size tiers, and fittings on 32, 16, 8, 4 and 2 unit modules with a plain and a fine cut each (`emitLeviKit`). One hull unit is about half a metre. `leviPose` gives the swimming wave, fin beat, turn, jaw and death roll; `leviBend` (script) and the function of the same name in `HULLVS` must stay the same sums, because climbing, the grapple and the core all use the script's copy. Living materials are 16 to 23 in `HULLFS`. `leviSwim` moves it by `bedAt`, not by loaded terrain. Dev tools: *Leviathan Lab* and *Meet a Leviathan*.
- **Procedural Genomes & Variants (`L34813–35180`)**: Dispatches across `marineType` (12 reef templates + 4 **leviathan** castes: `Cathedral`, `Scythe`, `Stormveil`, `Crown`, `hp: 840`), `genomeType` (`640` m cell genome space), `crossType` hybrids, and regional variants. Individual scaling: `level = 1..20`, `maxHp = round(t.hp * wildTough * (1 + 0.045*(level-1)))` (`wildTough = 2` leviathan, `3.5` others).
- **Wing Plans & Rigs (`L37344–37366`, `L38710–38775`)**: 4 wing skin tiers (`0` feathered, `1` bat-skin, `2` dragon hide, `3` insect chitin) with species flap rates (`bee: 52`, `dragonfly: 46`, `moth: 14`, `large: 5.25`, `small: 6.9` rad/s). `insectRig` drives 2 wing pairs (8 span stations each, hover figure-8); `flightRig` blends flap/glide/dive/fold with 10-joint spine; `dragonSpine` uses `10` neck + `8` body + `18` tail joints.
- **Animal & Flock LODs (`L36845–36937`, `L39077–39150`)**:
  - Wildlife: `WILD_STEP = [13, 30, 58]` m (hysteresis `0.93`/`1.05`), `wildFar = clamp(S.rd*16 - 6, 84, 160)`, vertex-cell welded `mid` (`0.075*diag`) and `far` (`0.16*diag`) meshes, double-buffered `uStip` crossfade over `0.45` s. Peripheral creatures forced to `>= LOD 1`.
  - Flocks/Boids: 6 instanced meshes switching `0 <-> 4` (3-tri bird) at `27/30` m and `4 <-> 5` (2-tri splat) at `56/62` m, culled beyond `48` m.
- **Fauna Audio (`L13649–14100`)**: Synthesized via the embedded SFX Forge engine (8 wave modes, LPF/HPF, phaser, sub-osc, bitcrush, drive, echo). Spatial bus caps active voices at `6` (`9` on death) with `72`-entry LRU cache. `flapSound` matches all 4 wing materials; `glideSound` loops up to 4 pink-noise voices; `VOX` provides 12 vocal archetypes scaled by creature size/species.

---

## 12. Progression, Combat, Enemy Scaling, Suit Tiers, Building & Portals

- **Player Level & Karma (`L9438–9520`)**: 50 `RANK_TITLES`, XP curve `[0, 80, 200, 380, 620, 940, 1340, 1840, 2460, 3200]` then `+800 + 110*(i-9)`. Karma clamped `[-100, 100]` (`Saint >= 60` .. `Hunted <= -60`).
- **Enemy Scaling (`L9444`, `L10733`)**:
  - `foeStep = floor((rank - 1) / 3)`
  - HP multiplier: `1 + 0.25 * foeStep`
  - Damage multiplier: `1 + 0.15 * foeStep`
- **Enemies (`L32881–34550`, `L40160–40680`)**: Spawned in `ESEC = 144` m sectors. Base HP: `60` drone, `85` humanoid, `660` scout gunship (rear cockpit vent weakpoint takes `2.65×` laser damage vs `0.10×` hull armor). Combat supports melee, barriers, EMP mines, grenades, rockets, lasers (`1.5×/2.0×` headshots), `arc_rifle` (3 chain hops × `0.72`), `cryo` (70% slow), and automated `shield_pylon` turrets.
- **Suit Tiers (`TIER_LEVEL = [0, 1, 3, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50]`, `L46607`)**: Upgrades for `drive`, `shield` (`+50/tier`), `hp` (`+25/tier`), `en` (`+250/tier`), `grapple` (`+18m/tier`), `laser` (`+12 dmg/tier`), `scan` (`+25m/tier`), and `repair`, gated by player rank.
- **Build System (`L31990–32881`)**: `BSZ = 3.0` m × `BH = 2.8` m grid, 20+ core structures, 10 home parts, `geneBench`, `plantProcessor`, and `terrain`, with 50% demolish refund.
- **Portals (`L23052–23556`)**:
  - **Ancient Temple Portals**: Activated by `PORTAL_EGGS = 3` eggs; teleports player and `HERD` companions between temples.
  - **Player-Built Portals**: Two buildable styles (`fedGate`, `humanGate`) linking bases and allowing animals to cross through.

---

## 13. Procedural Characters: SDF Bodies, Cloth Simulation & FACELAB

- **SDF Soldier Body Baker (`L30860–31200`)**: Smooth-minimum (`sdfSmin`) capsule/ellipsoid SDFs extracted via marching cubes at `18×28×12` (`stand`), `18×28×16` (`trapped`), or `14×16×12` (`core`), with region IDs (`fabric`, `armor`, `boot`) and SDF AO, paired with 12 heads, 8 torso armors, and pauldrons.
- **Cloth Simulation (`L40788–41000`)**: Substepped Position-Based Dynamics (`iters: 6, sub: 2`) with stretch/shear/bend/long-range constraints, collider push-out, wind drag/flutter, multi-layer stacking, and Catmull-Rom surface upsampling (`clUp`) across 4 fabric types (`woven`, `satin`, `velvet`, `trim`).
- **`FACELAB` (`L47286–49450`)**: Standalone-capable procedural head generator with 20 eye/nose/lip types, **11 species** (Human + 10 alien species + hybrids), 12×14 SDF-guided edge-loop topology with quadric edge-collapse LODs, 19 expressions + 14 visemes, 6 helmet styles, 30 hairstyles, 19 beards, 10 furs, 10 feathers, procedural `2048×1536` strand maps, `1024` face atlas, Kajiya-Kay dual-lobe hair specular, and GPU hair bending.

---

## 14. Audio & Music Systems

- **Ambient & Weather Audio (`L13415–13450`)**: Dual noise buffers (`5.3` s white, `7.1` s brown) filtered for rain/wind/whistle/drops, attenuated inside sheltered temples (`0.26` / `0.35`), plus waterfall roar (`fallFx`).
- **Movement & SFX (`L14145–14170`, `L43120–43200`)**: 10-material `stepSfx`, depth-scaled wading/swimming (`swimStroke`), continuous jetpack & sliding audio (`stepMoveAudio`), and underwater-filtered procedural SFX.
- **Music (`L43364–43399`, `L55995–56058`)**:
  - **Menu Music (`MENU_MUSIC`)**: Loops *Balad for The Ark* at `vol: 0.5`, `1.2` s fade.
  - **Cutscene Music (`CINE_MUSIC_DEF`)**: Plays *Nocturnal Pulse* from `21` s at `vol: 0.5` (`fi: 0.4`, `fo: 2.5`).
  - **FSV-04 Aegis Spire (`emitAegis`, mesh key `aegis`)**: The Federation's diplomatic cruiser, 225 m, built on the capital-ship pipeline of the Arks and Tribunal: one authored hull is the lowest level, `capBake` sorts it into 16 m modules by face size, and `fleetAttach` splits it into 32, 16, 8, 4 and 2 m modules that take fittings as the camera nears. Needle prow, observation blister under the bow, council chamber with a row of windows along the back, ten open ribs (`AEGIS_RIB`) round the drive, a signal ring on four blades. `CAP_AEGIS` (8) selects its glazed plate and window tints in the hull shader. It is the fifth berth in the Fleet Lab and a studio prop; the Battle of the Arks uses only the first four.
  - **Episodes (`EPISODES`, `showEpisodes`)**: Cut Scenes on the start screen and menu lists four episodes in story order: Vein Nine, The Refusal, Battle of the Arks, The Last Seed. A film that runs out offers the next. The Last Seed is the opening played with `CINE.episode` set: it fades out before atmospheric entry (`CT.W`) and restores the player, leaving the save alone. New Game still plays the whole opening.
  - **Vein Nine (`VEIN`)**: The film of chapter three of `Story/characters/gen01_kestrel_novel.md`, 3:28 long, Episode 1 of the Cut Scenes. Everything is a function of one clock (`kestrelAt`, `adultAt`, `glowAt`, `frameAt`), so pausing and scrubbing are exact. The asteroid is `land` (height field) plus `field` (distance field with the cleft cut out), meshed once by `netMesh` (surface nets) and `farMesh`. The nest animals are a species made with `wildBody`/`wildAdapt` and posed by `emitWildAnimal`, then braced, curled or broken into shards (`beast`, `shardMesh`). Kestrel, Loom, Hollis, Marcus and Priya are studio cast; the bridge is `arkSet`. `frameAt` names the lens (mm), stop, focus mark and, where needed, its own sun for each shot. `CUTS` puts the scenes in order (`sceneAt`, `filmAt` convert between running time and scene time). Deep Water Drone streams from the opening and fades out from 75.4 to 80.4 seconds before Kestrel calls Hollis. The film waits for its effects buffer when sound is on. The fleet shot carries Hollis’s opening line. Hollow tension starts at 96.7 seconds and stops on the first shot. Only sound effects enter the renderVeinEffects buffer. The music and effects follow film time during seeking and pausing. Kestrel's walk (`WALKS`, `footfall`) plants each boot on the ground and solves the legs from it; `STRIKES` drives the dust and the sound. The sky is a star field placed by simplex noise (`starField`) with the picture in `SKY_PICTURE` laid over it, which must be served with CORS headers. `tape` is the look of the replayed recording. Draw calls must pass a fog range of 50000 or more, or the character shader treats the set (below sea level) as under water. The young ones are not shown being shot here: the camera stays on the face of the one who fires. Only the vision in The Refusal shows them burst (`burstOf`, switched on by `VEIN.guest.shoot`).
  - **The Refusal (`REFUSAL`)**: The film of chapters four and five of `Story/chapters.md`, 5:02 long, Episode 2; it ends on a button that opens Battle of the Arks. Everything is a function of one clock, and the beats that picture, light, words and sound share are in `B`. `frameAt` holds every shot; `LINES` the captions. Ships are drawn by `space` with `drawCapital(..., true)` and the battle's levels of detail; where each stands is in `ARKS`, `AEG`, `missileAt`, `ferryAt`, `arriveAt` and `pulseAt`. Rooms (`ROOM`, `room`) are studio sets from `build`: boxes in the hull shader, turned and bevelled parts in the character shader. The fleet is drawn outside the windows first, with its own near plane, then the depth is cleared for the room. GEN-07 is the player's rig, posed through `CHAR.film`; the other units are posed by `unit`.
    - **Performance**: `tools/bake-rigs.py` reads the FBX clips in `rigs/` (their names do not match what is in them) and bakes ten into `MOCAP_DATA`. An actor with `e.mocap=mocapMix([{clip,t,w,only}…])` plays them on the soldiers' and GEN-01 to 06's skeleton; `mo.ik` sends a hand to a place by two-bone IK (folded arms `FOLD`, the plug, the breaker, the wrist catch).
    - **Kestrel's torrent** (`VISIONS`, `visionShot`, `vision`): a bleached reef of the game's own corals (`emitCoral`), a drowned city with the game's own water shader (`setWaterU`), the square before the three Arks, and the nest of Vein Nine itself through `VEIN.guest`. The first three sets and the rock are built by `later` in slices while the film runs.
    - **The square** (`ruinSet`, `gateShot`, `gateScene`, `crowdKit`, `CROWDVS`): a ruined street, the three Arks climbing away on their engines, and a crowd that is one figure at three levels of detail drawn instanced, each person placed, dressed and moved in the vertex shader from its own number. Three shots at f/2.3: over the crowd, a close group of three with generated human faces (`opt.human` in `soldierModel`), and the dust that goes over everyone (`frontAt`; tinted volumes from `fires`, `uTint`). It lasts `ADD` seconds longer than the plan the rest is timed to, so the film keeps two clocks: `storyOf` turns what the slider shows into story time, `playOf` turns it back. `tools/refusal-sound.html` holds the same `ADD`.
    - **Lent to others** (`REFUSAL.fx`): the anamorphic streak, the explosion volumes with their thrown sheet, the sparks and the torn plate. Battle of the Arks uses them for every blast (`blast` in `drawArkBattle`; its last argument is the size of the sheet, for ships that come apart).
    - **Fire**: `fires` raymarches explosions (`BLASTFS`, noise from `volumeTexture`) at half size against the scene depth; `flying` draws sparks and hull shards on the GPU. `wreckage` cuts the Aegis Spire into 34 plain low-detail meshes, one call each.
    - **Lens**: `streak` is the anamorphic flare; `uBok` makes the bokeh oval; `C.reach` and `C.far` drive the f/1.5 focus pull of the lock-on.
    - **The last battle** (`SHOTB`, `battle`): each shot stages its own craft, guns (`volley`) and bursts from the clock. Tribunal never fires her main battery.
    - **Smoothness**: a room draws the fleet only if its glass is in frame (`windowSeen`); two clothed actors are rebuilt on alternate frames; `REHEARSE` draws each kind of shot once behind the loading cover.  `silos` rebuilds the launch doors while they move. Music streams from two addresses in `CUES`: battle music 1 until Meridian throws the breaker, Nocturnal Pulse from the klaxon to 00:00 and again from the six wakes; between them there is no music on purpose. Sound effects are `sounds/refusal.mp3`, made by `tools/refusal-sound.html`; change a beat in `B` and it must be rendered again.
  - **Gameplay Music (`GAME_MUSIC`)**: `vol: 0.2`, non-repeating shuffled pools:
    - **Overworld** (5 tracks) & **Temple** (4 tracks, triggered when `< 0.5 * info.R` from temple center): first song starts `600` s (10 min) into play with a `120` s (2 min) fade-in, `10` s fade-out, and `600` s quiet rest between songs.
    - **Battle** (4 tracks): triggered immediately when `THREAT.list.length > 0` (interrupting calm music over `3` s), fading in over `2.5` s, looping continuously while in combat, holding `6` s after threats clear, then fading out over `5` s with a minimum `45` s calm delay.

---

## 15. Crashed Spacecraft, Procedural Log Engine & Persistence

- **Procedural Crashed Ships (`L20200–20650`)**: 6 archetypes × 10 module axes (`genCraftDesign`), spawning the hero wreck *UNS-07 "Eos Cradle"* plus seeded wrecks per sector (`CSEC`) with AABB collision. Salvage rolls: `54%` supplies, `16%` log, `12%` blueprint plan, `18%` log + plan.
- **Procedural Log Engine (`PROC_LOG`, `L18768–19970`)**: Combines names, ranks, roles, loved ones, 8 personalities, 8 structures, 30 jobs, 28 settings, and 69 topics with uniqueness guards, pre-seeding **600 expedition logs** (`plog_001..600`) and **360 life logs** (`life_001..360`), alongside `ANCIENT_WRITINGS` and procedural alchemy recipes (`ALCH_RECIPES`).
- **Persistence (`L9392–9437`)**: Stored in `localStorage` under `tetrahedria.settings.v2` (graphics/audio/controls) and `tetrahedria.world.v2` (terrain `mods`, `removed`, `rockcut`, `rockdrop`, `placed`, `fallen`, `leaves`, `harvested`, `botany`, player position/vitals/progress, waypoints, pins, day/time, soil, crystals, up to `400` structures, visited map mask, and lore codex).
