# EKON Audio Asset Attribution & Audition Manifest (Hi-Fi 44.1 kHz Master)

All environmental, tabletop Foley SFX, and policy/thematic audio assets in `game/public/assets/audio/` (excluding the 3 original EKON-composed Baroque/Archival `bgm_*.mp3` soundtrack tracks) are mastered from genuine, publicly accessible **CC0 1.0 Universal**, **Public Domain**, or **CC BY 4.0** real-world recordings via `game/scripts/prepare-audio-assets.py`.

All **10 Tabletop Foley SFX** and all **7 non-speech Policy & Enemy Themes** are mastered at **44100 Hz, 16-bit PCM WAV** with transparent Hi-Fi signal paths (clean sub-mud HP only, zero blanket low-pass muffling, full 3–14 kHz transient clarity, and smooth raised-cosine fade-out tails to digital zero). Vintage archival radio band-limiting is applied **only** to `theme_radio_speech.wav` (restricted strictly to Argentina's 3 iconic historical broadcast cards).

---

## 1. Whisper-Quiet Ambient Room Tone (`ambientGain = 0.032` FULL / `0.05` TABLETOP)

| Output File | Format / Dur / Size | Metrics (Peak / RMS) | Usage / Bus | Source Material & License |
|---|---:|---|---|---|
| `ambient_warroom.wav` | 22050 Hz 2ch · 24.00 s · 2067.2 KB | `-9.0 / -22.9 dB` · `hi1k=0.0%` · seam `0.000000` | Ultra-quiet 680 Hz LP dark oak study room warmth (~1/15th original volume) — zero rain hiss, zero clock ticks. | **Internet Archive — USC Red Library** (CC0 1.0): `R10-03-Noisy Room Tone.mp3` (`Red_Library_Ambience_2`), `R23-33-Raining from Inside.mp3` (`Red_Library_Nature_Rain`). |

---

## 2. Hi-Fi 44.1 kHz Tabletop Foley SFX (`HP 45 Hz -> sfxGain = 0.34`, ZERO LP muffling)

| Output File | Format / Dur / Size | Metrics (Peak / `hi3k`) | Method & Gameplay Trigger | Source Material & License |
|---|---:|---|---|---|
| `sfx_hover.wav` | 44100 Hz 1ch · 0.18 s · 15.5 KB | `-4.0 dB` · `hi3k=33.0%` | `playHover()` — Crisp cardstock brush (`gain × 0.44`, 45 ms cooldown). | **Kenney.nl Casino Audio** (CC0 1.0): `card-slide-3.ogg`. |
| `sfx_card_deploy.wav` | 44100 Hz 1ch · 0.34 s · 29.3 KB | `-2.5 dB` · `hi3k=36.3%` | `playCardDeploy()` — Snappy card placement onto walnut desk (`gain × 0.72`). | **Kenney.nl Casino Audio** (CC0 1.0): `card-place-2.ogg`, `card-shove-1.ogg` + **Kenney.nl RPG Audio** (CC0 1.0): `book_place_1.ogg`. |
| `sfx_stamp_slam.wav` | 44100 Hz 1ch · 0.72 s · 62.1 KB | `-1.8 dB` · `hi3k=18.2%` | `playStampSlam()` — Crisp, authoritative walnut/rubber official desk stamp (`gain × 0.88`). | **Kenney.nl Impact Sounds** (CC0 1.0): `impact_wood_heavy_001.ogg` + **Kenney.nl RPG Audio** (CC0 1.0): `book_close.ogg`, `metal_click.ogg` + **USC Red Library** (CC0 1.0): `R28-55-Thumps on Large Hollow Wooden Surface.mp3`, `R15-04-Newspaper Being Opened.mp3`. |
| `sfx_flip_click.wav` | 44100 Hz 1ch · 0.24 s · 20.7 KB | `-3.2 dB` · `hi3k=44.4%` | `playFlipClick()` — Precision brass latch & ledger click (`gain × 0.62`). | **Kenney.nl RPG Audio** (CC0 1.0): `metal_latch.ogg`, `book_flip_1.ogg` + **Kenney.nl Interface Sounds** (CC0 1.0): `switch_002.wav`. |
| `sfx_wax_crack.wav` | 44100 Hz 1ch · 0.50 s · 43.1 KB | `-2.5 dB` · `hi3k=51.7%` | `playWaxCrack()` — Dry wax-seal snap & parchment tear (`gain × 0.72`). | **USC Red Library** (CC0 1.0): `R04-32-Wood Sticks Break.mp3`, `R20-12-Paper Rips.mp3` (`Red_Library_Foley_Props_4`). |
| `sfx_gold_clink.wav` | 44100 Hz 1ch · 0.72 s · 62.1 KB | `-2.8 dB` · `hi3k=83.5%` | `playGoldClink()` — Crystalline gold/brass coin clink (`gain × 0.66`). | **Kenney.nl RPG Audio** (CC0 1.0): `handle_coins.ogg` + **USC Red Library** (CC0 1.0): `R15-81-Metal Clanking Coins.mp3`. |
| `sfx_pen_write.wav` | 44100 Hz 1ch · 1.72 s · 148.2 KB | `-4.9 dB` / `-24.0 dB` RMS · `hi3k=20.0%` | `playPenWrite()` — Soft, silky 6-stroke cursive *"shua-shua-shua"* pen/graphite brush on cotton ledger paper (`gain × 0.22`, non-stacking `80 ms` smooth voice fade-out, `160 ms` cooldown). | **Wikimedia Commons** (Public Domain): `Writing_with_feltpen.ogg` + **USC Red Library** (CC0 1.0): `R18-36-Scrub with Stiff Brush.mp3` (`Red_Library_Foley_Props_2`), `R04-33-Wrapping Paper.mp3` (`Red_Library_Foley_Props_1`). |
| `sfx_danger_pulse.wav` | 44100 Hz 1ch · 2.15 s · 185.2 KB | `-2.2 dB` · `hi3k=13.5%` | `playDangerPulse()` — Taut, punchy bronze gong & heavy studio warning impact (`gain × 0.76`). | **Kenney.nl Impact/RPG** (CC0 1.0): `impact_bell_heavy_000.ogg`, `door_close_3.ogg` + **Wikimedia Commons** (CC0 1.0): `Bell-ring.flac` + **USC Red Library** (CC0 1.0): `R05-02-Gong Hit.mp3`. |
| `sfx_victory.wav` | 44100 Hz 1ch · 3.75 s · 323.0 KB | `-2.0 dB` · `hi3k=6.4%` | `playVictory()` — Radiant acoustic French-horn triad & crystalline 96 kHz studio bronze chimes (`gain × 0.86`, ducks BGM). | **Wikimedia Commons** (CC0 1.0): `Pararira_v1_-_Horn_1_No_Mute_(D).wav`, `Pararira_v1_-_Horn_2_No_Mute_(G).wav`, `Bell-ring.flac` + **Kenney.nl Interface** (CC0 1.0): `confirmation_002.wav` + **USC Red Library** (CC0 1.0): `R04-40-Department Store Chimes.mp3`. |
| `sfx_defeat.wav` | 44100 Hz 1ch · 4.10 s · 353.2 KB | `-2.0 dB` · `hi3k=10.7%` | `playDefeat()` — Commanding cathedral bell, solemn bronze shimmer, heavy seal & minor horns (`gain × 0.86`, ducks BGM). | **USC Red Library** (CC0 1.0): `R04-41-Clock Tower Bells.mp3` + **Kenney.nl RPG** (CC0 1.0): `door_close_3.ogg` + **Wikimedia Commons** (CC0 1.0): `Bell-ring.flac`, `Pararira_v1_-_Horn_3_No_Mute_(F-).wav`, `Pararira_v1_-_Horn_1_No_Mute_(D).wav`. |

---

## 3. Hi-Fi 44.1 kHz Non-Speech Themes (7 WAVs, `HP 55 Hz -> clean comp -> themeGain = 0.28`) + Dedicated Vintage Speech Theme (`radio_speech`)

All 8 clips are **4.70 s – 5.10 s** with smooth natural fade-out tails (`tail100ms <= -155 dB`) and `0.85 s` overlapping cross-dissolve in `AudioDirector.ts`. `radio_speech` is routed through its own dedicated warm vintage radio branch (`HP 220 Hz -> LP 3400 Hz -> gentle tape(3)`) and restricted **strictly** to Argentina's 3 iconic historical broadcast cards.

| Output File | Format / Dur / Size | Metrics (Peak / `hi3k`) | Theme Key & Mapped Cards / Events | Source Material & License |
|---|---:|---|---|---|
| `theme_policy_decree.wav` | 44100 Hz 1ch · 4.85 s · 417.8 KB | `-2.2 dB` · `hi3k=10.8%` | `policy_decree` — `gl_rate_hike`, `gl_fiscal_austerity`, `gl_price_control`, `gl_tax_bureau`, `ar1_price_commission`, `ar1_indep_charter_draft`, `intl_chile_float`, `intl_brazil_urv`, `intl_germany_rentenmark`. | **Kenney/CC0 Keyboard** (`keypress-001/003/005.wav`) + **Kenney Impact/RPG** (`impact_wood_heavy_001.ogg`, `book_close.ogg`, `door_close_3.ogg`) + **Wikimedia** (`Bell-ring.flac`, CC0) + **USC Red Library** (`R20-03`, `R15-04`, `R04-40`, CC0). |
| `theme_printing_press.wav` | 44100 Hz 1ch · 4.80 s · 413.5 KB | `-2.2 dB` · `hi3k=48.5%` | `printing_press` — `gl_deficit_print`, `ar2_patacones`, `em_fiscal_deficit`, `curse_patacon`. | **Wikimedia Commons** (CC BY 4.0): `WWS_Heidelbergplatenpress.ogg` (96 kHz studio recording, Work with Sounds / Technisches Museum Wien) + **USC Red Library** (CC0 1.0): `R17-42`, `R15-04`, `R20-03`. |
| `theme_vault_lock.wav` | 44100 Hz 1ch · 4.75 s · 409.2 KB | `-2.0 dB` · `hi3k=22.0%` | `vault_lock` — `gl_reserve_pool`, `gl_ela_window`, `ar2_currency_board`, `intl_sweden_securum`, `intl_swiss_ela`. | **Kenney RPG/Impact/CC0** (`metal_latch.ogg`, `metal_click.ogg`, `keypress-005.wav`, `draw_knife_1.ogg`, `door_close_3.ogg`, `door_close_1.ogg`, `impact_metal_heavy_001.ogg`) + **Wikimedia** (`Bell-ring.flac`, CC0) + **USC Red Library** (`R18-37`, `R09-01`, CC0). |
| `theme_atm_freeze.wav` | 44100 Hz 1ch · 4.70 s · 404.9 KB | `-2.2 dB` · `hi3k=17.7%` | `atm_freeze` — `gl_capital_control`, `ar1_plan_bonex`, `ar2_corralito`, `ar2_corralito_gate`. | **Kenney/CC0** (`keypress-001/003/005.wav`, `draw_knife_1.ogg`, `metal_latch.ogg`, `door_close_3.ogg`, `impact_metal_heavy_001.ogg`) + **Wikimedia** (`Bell-ring.flac`, CC0) + **USC Red Library** (`R18-37`, `R09-01`, CC0). |
| `theme_bell_default.wav` | 44100 Hz 1ch · 5.10 s · 439.3 KB | `-2.2 dB` · `hi3k=19.4%` | `bell_default` — `gl_fx_intervene`, `gl_debt_restructure`, `ar2_sovereign_default`, `em_sovereign_debt`, `TRINITY_CRACK_SHOCK`, `TRINITY_SHATTER`. | **Wikimedia Commons** (CC0 1.0): `Bell-ring.flac` + **USC Red Library** (CC0 1.0): `R04-35-Brass Bell.mp3`, `R04-41-Clock Tower Bells.mp3`. |
| `theme_crowd_protest.wav` | 44100 Hz 1ch · 4.90 s · 422.1 KB | `-2.6 dB` · `hi3k=11.1%` | `crowd_protest` — `ar1_rodrigazo_adjust`, `ar2_pesification_shock`, `em_wage_price_spiral`, `em_parallel_dollar`, `em_bank_run_mob`. | **USC Red Library** (CC0 1.0): `R05-16-Large Crowd Rumble.mp3`, `R07-45-Low Murmurs.mp3`, `R15-04`, `R05-02` + **Kenney RPG** (`door_close_3.ogg`, `book_close.ogg`) + **Wikimedia** (`Bell-ring.flac`, CC0). |
| `theme_mist_whisper.wav` | 44100 Hz 1ch · 4.75 s · 409.2 KB | `-2.6 dB` · `hi3k=16.0%` | `mist_whisper` — `em_speculative_attack`, `curse_black_fx`, `curse_capital_flight`, `BOSS_ATTACK`, `CURSE_INJECTED`. | **USC Red Library** (CC0 1.0): `R22-19-Burst of Whistling Wind.mp3`, `R25-12-Large Plucked Bow on Wood.mp3`, `R15-04`, `R17-42` + **Wikimedia** (`Bell-ring.flac`, `Gong_or_bell_vibrant_(short).ogg`, CC0). |
| `theme_radio_speech.wav` | 22050 Hz 1ch · 5.10 s · 219.7 KB | `-3.2 dB` · vintage radio branch | `radio_speech` (**3 ICONIC HISTORICAL BROADCAST CARDS ONLY**) — `ar1_austral_plan`, `ar2_imf_blindaje`, `ar1_bcra_nationalize`. | **USC Red Library** (CC0 1.0): `R04-40-Department Store Chimes.mp3`, `R17-47-Typewriter and Paper.mp3` + **Wikimedia Commons** (Public Domain): `1941_Roosevelt_speech_pearlharbor_p1.ogg`. |

---

## 4. Direct Source URLs & Licenses

### A. Kenney.nl Audio Packs & CC0 Mechanical Keyboard SFX (CC0 1.0 Universal, mirrored on GitHub)
License: <https://creativecommons.org/publicdomain/zero/1.0/> (Author: Kenney Vleugels, <https://kenney.nl>)
- Casino Audio:
  - `https://raw.githubusercontent.com/latent-spaces/brag/main/skills/brag/assets/sfx/casino/card-slide-3.ogg`
  - `https://raw.githubusercontent.com/latent-spaces/brag/main/skills/brag/assets/sfx/casino/card-place-2.ogg`
  - `https://raw.githubusercontent.com/latent-spaces/brag/main/skills/brag/assets/sfx/casino/card-shove-1.ogg`
- Mechanical Keyboard SFX (CC0 1.0):
  - `https://raw.githubusercontent.com/latent-spaces/brag/main/skills/brag/assets/sfx/keyboard/keypress-001.wav`
  - `https://raw.githubusercontent.com/latent-spaces/brag/main/skills/brag/assets/sfx/keyboard/keypress-003.wav`
  - `https://raw.githubusercontent.com/latent-spaces/brag/main/skills/brag/assets/sfx/keyboard/keypress-005.wav`
- RPG Audio:
  - `https://raw.githubusercontent.com/Boyquotes/kenney-rpg-audio-for-godot/main/addons/kenney%20rpg%20audio/book_place_1.ogg`
  - `https://raw.githubusercontent.com/Boyquotes/kenney-rpg-audio-for-godot/main/addons/kenney%20rpg%20audio/book_close.ogg`
  - `https://raw.githubusercontent.com/Boyquotes/kenney-rpg-audio-for-godot/main/addons/kenney%20rpg%20audio/book_flip_1.ogg`
  - `https://raw.githubusercontent.com/Boyquotes/kenney-rpg-audio-for-godot/main/addons/kenney%20rpg%20audio/handle_coins.ogg`
  - `https://raw.githubusercontent.com/Boyquotes/kenney-rpg-audio-for-godot/main/addons/kenney%20rpg%20audio/metal_latch.ogg`
  - `https://raw.githubusercontent.com/Boyquotes/kenney-rpg-audio-for-godot/main/addons/kenney%20rpg%20audio/metal_click.ogg`
  - `https://raw.githubusercontent.com/Boyquotes/kenney-rpg-audio-for-godot/main/addons/kenney%20rpg%20audio/door_close_1.ogg`
  - `https://raw.githubusercontent.com/Boyquotes/kenney-rpg-audio-for-godot/main/addons/kenney%20rpg%20audio/door_close_3.ogg`
  - `https://raw.githubusercontent.com/Boyquotes/kenney-rpg-audio-for-godot/main/addons/kenney%20rpg%20audio/draw_knife_1.ogg`
- Impact Sounds:
  - `https://raw.githubusercontent.com/Boyquotes/kenney-impact-sounds-for-godot/main/addons/kenney%20impact%20sounds/impact_wood_heavy_001.ogg`
  - `https://raw.githubusercontent.com/Boyquotes/kenney-impact-sounds-for-godot/main/addons/kenney%20impact%20sounds/impact_metal_heavy_001.ogg`
  - `https://raw.githubusercontent.com/Boyquotes/kenney-impact-sounds-for-godot/main/addons/kenney%20impact%20sounds/impact_bell_heavy_000.ogg`
- Interface Sounds:
  - `https://raw.githubusercontent.com/Calinou/kenney-interface-sounds/master/addons/kenney_interface_sounds/switch_002.wav`
  - `https://raw.githubusercontent.com/Calinou/kenney-interface-sounds/master/addons/kenney_interface_sounds/confirmation_002.wav`

### B. Wikimedia Commons (CC0 1.0 / Public Domain / CC BY 4.0)
- `https://upload.wikimedia.org/wikipedia/commons/b/b2/Bell-ring.flac` — **CC0 1.0 Universal** (96 kHz studio lossless bronze bell)
- `https://upload.wikimedia.org/wikipedia/commons/4/42/Gong_or_bell_vibrant_%28short%29.ogg` — **CC0 1.0 Universal**
- `https://upload.wikimedia.org/wikipedia/commons/c/c7/Pararira_v1_-_Horn_1_No_Mute_%28D%29.wav` — **CC0 1.0 Universal**
- `https://upload.wikimedia.org/wikipedia/commons/2/2c/Pararira_v1_-_Horn_2_No_Mute_%28G%29.wav` — **CC0 1.0 Universal**
- `https://upload.wikimedia.org/wikipedia/commons/e/ef/Pararira_v1_-_Horn_3_No_Mute_%28F-%29.wav` — **CC0 1.0 Universal**
- `https://upload.wikimedia.org/wikipedia/commons/4/46/1941_Roosevelt_speech_pearlharbor_p1.ogg` — **Public Domain** (U.S. Government / Franklin D. Roosevelt historical radio address)
- `https://upload.wikimedia.org/wikipedia/commons/a/a4/Writing_with_feltpen.ogg` — **Public Domain** (Real-world felt/fountain-pen cursive writing on paper)
- `https://upload.wikimedia.org/wikipedia/commons/5/55/WWS_Heidelbergplatenpress.ogg` — **CC BY 4.0** (96 kHz studio recording, Work with Sounds / Technisches Museum Wien, <https://creativecommons.org/licenses/by/4.0/>)

### C. Internet Archive — USC Cinema / Sunset Editorial *Red Library* (CC0 1.0 Universal)
License: <https://creativecommons.org/publicdomain/zero/1.0/>
- `https://archive.org/download/Red_Library_Ambience_2/R10-03-Noisy%20Room%20Tone.mp3`
- `https://archive.org/download/Red_Library_Nature_Rain/R23-33-Raining%20from%20Inside.mp3`
- `https://archive.org/download/Red_Library_Nature_Wind/R22-19-Burst%20of%20Whistling%20Wind.mp3`
- `https://archive.org/download/Red_Library_Impacts/R28-55-Thumps%20on%20Large%20Hollow%20Wooden%20Surface.mp3`
- `https://archive.org/download/Red_Library_Foley_Props_1/R04-33-Wrapping%20Paper.mp3`
- `https://archive.org/download/Red_Library_Foley_Props_1/R15-04-Newspaper%20Being%20Opened.mp3`
- `https://archive.org/download/Red_Library_Foley_Props_1/R15-81-Metal%20Clanking%20Coins.mp3`
- `https://archive.org/download/Red_Library_Foley_Props_2/R17-42-Paper%20Rattling.mp3`
- `https://archive.org/download/Red_Library_Foley_Props_2/R18-36-Scrub%20with%20Stiff%20Brush.mp3`
- `https://archive.org/download/Red_Library_Foley_Props_3/R25-12-Large%20Plucked%20Bow%20on%20Wood.mp3`
- `https://archive.org/download/Red_Library_Foley_Props_4/R04-32-Wood%20Sticks%20Break.mp3`
- `https://archive.org/download/Red_Library_Foley_Props_4/R20-12-Paper%20Rips.mp3`
- `https://archive.org/download/Red_Library_Music/R05-02-Gong%20Hit.mp3`
- `https://archive.org/download/Red_Library_Bells_Horns_Whistles/R04-35-Brass%20Bell.mp3`
- `https://archive.org/download/Red_Library_Bells_Horns_Whistles/R04-41-Clock%20Tower%20Bells.mp3`
- `https://archive.org/download/Red_Library_Bells_Horns_Whistles/R04-40-Department%20Store%20Chimes.mp3`
- `https://archive.org/download/Red_Library_Communications/R17-47-Typewriter%20and%20Paper.mp3`
- `https://archive.org/download/Red_Library_Communications/R20-03-Pull%20Paper%20Out%20of%20Typewriter.mp3`
- `https://archive.org/download/Red_Library_Doors/R09-01-Metal%20Door%20Slam.mp3`
- `https://archive.org/download/Red_Library_Doors/R18-37-Sliding%20Metal%20Door%20Closes.mp3`
- `https://archive.org/download/Red_Library_Crowds_Indoor_1/R05-16-Large%20Crowd%20Rumble.mp3`
- `https://archive.org/download/Red_Library_Crowds_Indoor_2/R07-45-Low%20Murmurs.mp3`
