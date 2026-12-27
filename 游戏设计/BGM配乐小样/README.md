# EKON 游戏原声 BGM 配乐档案与工程说明

本目录存放 EKON（暗黑桌面宏观经济危机卡牌游戏）正式定稿的无损母带配乐小样（16-bit / 44.1 kHz Stereo PCM WAV），共 4 套主题、10 个 WAV 文件（含主界面独立曲目，以及阿根廷、德国、津巴布韦三国的「普通 / 高潮 / 普通转高潮衔接试听」完整套件），全部已通过独立多模态听审与 EBU R128 客观质检。

> **风格基准**：*Buckshot Roulette*（紧致地下工业脉冲、深沉低频压迫感、明确推进律动）× *Brigador / Brigador Killers*（宽幅 Oberheim 模拟铜管墙、咆哮 24 dB/oct Moog 贝斯线、80 年代暗黑门控混凝土军鼓、冷冽 FM/模拟史诗主音与哥特管风琴/大提琴厚重尺度）。全部曲目严格统一于暗黑电子史诗语境，且在首拍即具备清晰的国家与场景辨识度。

---

## 1. 无损试听小样总览（10 个定稿 WAV）

所有循环母带（`00`、`01`、`02`、`04`、`05`、`07`、`08`）均为**精确 24 小节零接缝裸循环（无首尾垫片）**；所有衔接试听版（`03`、`06`、`09`）均按「8 小节普通 -> Bar 7 末 2 拍暗黑爬升 + Bar 8 精确下拍重低音落点切入 -> 10 小节相锁高潮 -> 4 小节平滑释放回普通」合成，直观还原游戏内危机越线时的动态切换听感。

| 序号 | 文件名 | 场景 / 阶段 | 拍速 (BPM) | 调性 | 长度 / 精确采样数 | 体积 | EBU R128 响度 | True Peak | 动态峰值比 (Crest) |
| :---: | --- | --- | :---: | --- | :---: | :---: | :---: | :---: | :---: |
| 00 | `00_主界面开始_Menu_Start.wav` | 主界面 / 开场 / 选国 | 105.00 | D Minor / D Phrygian | 54.857s (`2,419,200`) | 9.23 MB | `-14.6 LUFS` | `-1.8 dBTP` | `15.1 dB` |
| 01 | `01_阿根廷_普通_Argentina_Normal.wav` | 阿根廷 · 普通（危机 <= 75%） | 110.25 | C Minor / C Harmonic Minor | 52.245s (`2,304,000`) | 8.79 MB | `-15.4 LUFS` | `-1.7 dBTP` | `15.9 dB` |
| 02 | `02_阿根廷_高潮_Argentina_Climax.wav` | 阿根廷 · 高潮（危机 > 75%） | 110.25 | C Minor / C Harmonic Minor | 52.245s (`2,304,000`) | 8.79 MB | `-11.9 LUFS` | `-1.4 dBTP` | `12.8 dB` |
| 03 | `03_阿根廷_普通转高潮衔接试听_Argentina_Transition.wav` | 阿根廷 · 衔接试听（0:17.4 切入） | 110.25 | C Minor / C Harmonic Minor | 47.891s (`2,112,000`) | 8.06 MB | `-13.4 LUFS` | `-1.0 dBTP` | `15.1 dB` |
| 04 | `04_德国_普通_Germany_Normal.wav` | 德国 · 普通（危机 <= 75%） | 112.50 | D Minor / D Phrygian | 51.200s (`2,257,920`) | 8.61 MB | `-15.4 LUFS` | `-1.7 dBTP` | `15.9 dB` |
| 05 | `05_德国_高潮_Germany_Climax.wav` | 德国 · 高潮（危机 > 75%） | 112.50 | D Minor / D Phrygian | 51.200s (`2,257,920`) | 8.61 MB | `-11.9 LUFS` | `-1.4 dBTP` | `12.7 dB` |
| 06 | `06_德国_普通转高潮衔接试听_Germany_Transition.wav` | 德国 · 衔接试听（0:17.07 切入） | 112.50 | D Minor / D Phrygian | 46.933s (`2,069,760`) | 7.90 MB | `-13.4 LUFS` | `-1.0 dBTP` | `14.8 dB` |
| 07 | `07_津巴布韦_普通_Zimbabwe_Normal.wav` | 津巴布韦 · 普通（危机 <= 75%） | 117.60 | E Phrygian / E Minor | 48.980s (`2,160,000`) | 8.24 MB | `-15.6 LUFS` | `-1.2 dBTP` | `16.2 dB` |
| 08 | `08_津巴布韦_高潮_Zimbabwe_Climax.wav` | 津巴布韦 · 高潮（危机 > 75%） | 117.60 | E Phrygian / E Minor | 48.980s (`2,160,000`) | 8.24 MB | `-12.1 LUFS` | `-1.1 dBTP` | `12.9 dB` |
| 09 | `09_津巴布韦_普通转高潮衔接试听_Zimbabwe_Transition.wav` | 津巴布韦 · 衔接试听（0:16.33 切入） | 117.60 | E Phrygian / E Minor | 44.898s (`1,980,000`) | 7.55 MB | `-13.6 LUFS` | `-1.0 dBTP` | `14.5 dB` |

### 四套曲目核心辨识度与独立听审评分

| 套件 | 音乐性格与标志性织体 | 高潮响度差 (Delta) | 激昂 | 节奏 | 宏大 | 对比/衔接 | 辨识度 | 混音相性 | 综合评分 |
| --- | --- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **主界面 (Menu)** | 地下金库 105 BPM 钟表/铁门工业脉冲、哥特大教堂管风琴、7 声部 Oberheim 铜管与定音鼓三幕推进 | — *(独立开场)* | 9.0 | 9.1 | 9.3 | 9.0 | 9.4 | 9.2 | **9.2 / 10** |
| **阿根廷 (Argentina)** | 暗黑赛博探戈 3-3-2 切分脉冲（步进 0,3,6,8,11,14）、班多钮风簧铜管咬合、C 和声小调悲壮铜管/高潮主音 | **+3.50 LU** | 9.3 | 9.3 | 9.2 | 9.5 | 9.5 | 9.1 | **9.3 / 10** |
| **德国 (Germany)** | 冷峻钢铁 16 分 EBM 机械行军、魏玛印钞机/铁砧真实采样打击乐、瓦格纳式管风琴与巨幅铜管墙、危机警报号角 | **+3.50 LU** | 9.5 | 9.4 | 9.6 | 9.4 | 9.5 | 9.2 | **9.4 / 10** |
| **津巴布韦 (Zimbabwe)** | 117.6 BPM 3 对 4 工业战鼓/钢板复节奏、冰冷 FM 金属卡林巴/马林巴切分拨弦、炙热失控通胀酸贝斯与 E 弗里吉亚狂飙主音 | **+3.50 LU** | 9.2 | 9.4 | 8.9 | 9.3 | 9.3 | 9.0 | **9.2 / 10** |

---

## 2. 游戏运行时 MP3 资产清单（7 个文件）

运行目录：`游戏设计/game/public/assets/audio/music/tracks/`（构建产物同步打包至 `游戏设计/game/dist/assets/audio/music/tracks/`）。
全部 MP3 均以 `160 kbps CBR` 编码，并在首尾各拼接 **1 拍循环环绕垫片**（`[audio[-pad:], audio, audio[:pad]]`），配合 Web Audio `loopStart = pad`、`loopEnd = pad + bars * barSec` 彻底消除 MP3 编码帧边界静音与爆音。

| 运行时 MP3 文件 | 对应轨道 | BPM / 小节数 | 单侧垫片 (1 beat) | 编码后总时长 | 体积 | EBU R128 / TP |
| --- | --- | :---: | :---: | :---: | :---: | :---: |
| `menu.mp3` | `menu` | 105.00 / 24 bars | `25,200` smp (`0.5714s`) | 56.000s | 1094.9 KB | `-15.0 LUFS` / `-1.7 dBTP` |
| `argentina_normal.mp3` | `argentina` (normal) | 110.25 / 24 bars | `24,000` smp (`0.5442s`) | 53.333s | 1042.9 KB | `-15.8 LUFS` / `-1.7 dBTP` |
| `argentina_climax.mp3` | `argentina` (climax) | 110.25 / 24 bars | `24,000` smp (`0.5442s`) | 53.333s | 1042.9 KB | `-12.2 LUFS` / `-1.2 dBTP` |
| `germany_normal.mp3` | `germany` (normal) | 112.50 / 24 bars | `23,520` smp (`0.5333s`) | 52.267s | 1022.0 KB | `-15.8 LUFS` / `-1.8 dBTP` |
| `germany_climax.mp3` | `germany` (climax) | 112.50 / 24 bars | `23,520` smp (`0.5333s`) | 52.267s | 1022.0 KB | `-12.3 LUFS` / `-1.4 dBTP` |
| `zimbabwe_normal.mp3` | `zimbabwe` (normal) | 117.60 / 24 bars | `22,500` smp (`0.5102s`) | 50.000s | 978.1 KB | `-16.0 LUFS` / `-1.0 dBTP` |
| `zimbabwe_climax.mp3` | `zimbabwe` (climax) | 117.60 / 24 bars | `22,500` smp (`0.5102s`) | 50.000s | 978.1 KB | `-12.5 LUFS` / `-1.2 dBTP` |

---

## 3. 游戏内动态路由与 >75% 危机切换规则

配乐引擎实现位于 `游戏设计/game/src/audio/BgmEngine.ts` 与 `AudioDirector.ts`，并在 `App.tsx` 与 `TrainingGround.tsx` 中完成全路径接线：

1. **场景与国家曲目路由**
   - **主界面 / 开场 / 选国页**（`view` 为 `'start' | 'home' | 'country_select'`）：独立播放全频段开放的 `menu.mp3`（不再使用低通闷音替代）。
   - **历史战役模式**（阿根廷 / 德国 / 津巴布韦）：自动锁定并加载对应国家的 `normal` + `climax` 双轨对。
   - **随机模式（Random Mode）与训练关**：在进入新关卡、重置关卡或切换随机阶段时，从 `['argentina', 'germany', 'zimbabwe']` 中执行**不连重随机抽签**（`pickRandomCountryTrack`），并在该阶段内锁定所选国家的双轨对，确保普通与高潮切换始终保持同一国家主题。
2. **严格 >75% 危机高潮阈值（`CRISIS_CLIMAX_THRESHOLD = 75`）**
   - 统一由 `computeCrisisPercent(bossPower, stats)` 计算当前危机度：`max(clamp(bossPower, 0, 100), clamp(100 - min(CT, FS, RO), 0, 100))`。
   - **危机度 <= 75%**（含恰好 75%）：保持播放 `normal` 轨（思考阶段增益 `0.86`，拉杆结算阶段 `0.95`），`climax` 轨静音。
   - **危机度 > 75%**（如危机势力 >= 76 或任一宏观指标 <= 24）：切换至 `climax` 轨（增益 `1.12`，配合母带自带 +3.5 LU 差值形成极具冲击力的情绪爆发）。
3. **相锁同步与节拍对齐转场**
   - 同一国家的 `normal` 与 `climax` 共享完全相同的 BPM、24 小节网格与逐小节和声进行，在 Web Audio 中以同一 `zeroAt` 时钟相锁并行。
   - **普通 -> 高潮**：量化对齐至下一个 **2 拍（半小节）边界**，并触发引擎内置的调性匹配暗黑爬升扫频（Riser）与下拍重低音撞击（Sub-Impact Drop），无缝轰入高潮。
   - **高潮 -> 普通**：量化对齐至下一个完整小节边界，以 `1.4s` 平滑交叉淡出释放回普通段。

---

## 4. 源码复现脚本

所有配乐均由 `游戏设计/game/scripts/` 下的纯 Python（NumPy + FFmpeg）合成脚本离线静默生成：
- 共享硬件建模 DSP 引擎：`scripts/synth_lib.py`（复用 `scripts/sound_kit.py` 及项目真实金属/金库录音）
- 四套编曲脚本：`scripts/compose_menu.py`、`scripts/compose_argentina.py`、`scripts/compose_germany.py`、`scripts/compose_zimbabwe.py`
