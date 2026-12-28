export type GraphicsQuality = 'low' | 'medium' | 'high';
export type FpsCap = 'unlimited' | 60 | 30;
/**
 * The game in two hands. The rules, the stages and the cards are the same in both.
 * - `'gritty'`, 完整版 / Full: the back room of old iron and brick, worn props, grain and dithering over everything.
 * - `'clean'`, 简洁版 / Simple: the vault of a bank, clean metal, sharp edges and no grain.
 */
export type VisualStyle = 'clean' | 'gritty';

export interface GraphicsSettings {
  quality: GraphicsQuality;
  fpsCap: FpsCap;
  visualStyle: VisualStyle;
}

export interface QualityPresetConfig {
  quality: GraphicsQuality;
  dpr: [number, number];
  shadows: false | 'percentage' | 'soft';
  shadowMapSize: number;
  antialias: boolean;
  /** Maximum decoded texture edge passed to createImageBitmap when supported (keeps original files untouched on disk) */
  maxPropTexturePx: number;
  /** Ring-buffer size of the shared GPU particle system */
  particleCap: number;
  /** Per-emission particle count multiplier, matched to the cap so low tiers never overwrite live bursts */
  particleDensity: number;
  labelZh: string;
  labelEn: string;
  summaryZh: string;
  summaryEn: string;
}

export interface VisualStyleMeta {
  style: VisualStyle;
  labelZh: string;
  labelEn: string;
  summaryZh: string;
  summaryEn: string;
}

export const GRAPHICS_SETTINGS_STORAGE_KEY = 'ekon_graphics_settings_v1';

/**
 * Default graphics settings:
 * - `fpsCap: 'unlimited'` (never forces an artificial frame-rate cap by default)
 * - `quality: 'medium'` (balanced preset; all tiers tuned for smooth 8GB M1/laptop play)
 * - `visualStyle: 'gritty'` (the full version; the simple one is a key in the settings)
 */
export const DEFAULT_GRAPHICS_SETTINGS: GraphicsSettings = {
  quality: 'medium',
  fpsCap: 'unlimited',
  visualStyle: 'gritty',
};

const QUALITY_PRESETS: Record<GraphicsQuality, QualityPresetConfig> = {
  low: {
    quality: 'low',
    dpr: [1, 1],
    shadows: false,
    shadowMapSize: 512,
    antialias: false,
    maxPropTexturePx: 512,
    particleCap: 260,
    particleDensity: 0.42,
    labelZh: '低画质',
    labelEn: 'Low',
    summaryZh: '关闭阴影与抗锯齿，极低显存与 GPU 负载',
    summaryEn: 'Shadows and anti-aliasing off for minimal GPU & memory load',
  },
  medium: {
    quality: 'medium',
    dpr: [1, 1.2],
    shadows: 'percentage',
    shadowMapSize: 512,
    antialias: true,
    maxPropTexturePx: 1024,
    particleCap: 540,
    particleDensity: 0.72,
    labelZh: '中画质',
    labelEn: 'Medium',
    summaryZh: '按需阴影与抗锯齿，兼顾清晰度与流畅度（默认推荐）',
    summaryEn: 'On-demand shadows and anti-aliasing, balanced clarity and speed (default)',
  },
  high: {
    quality: 'high',
    dpr: [1, 1.35],
    shadows: 'soft',
    shadowMapSize: 1024,
    antialias: true,
    maxPropTexturePx: 1024,
    particleCap: 880,
    particleDensity: 0.95,
    labelZh: '高画质',
    labelEn: 'High',
    summaryZh: '高分辨率、柔和阴影与完整特效，针对 8GB 内存轻量化调优',
    summaryEn: 'Crisp resolution, soft shadows and full effects, memory-tuned for 8GB machines',
  },
};

const VISUAL_STYLES: Record<VisualStyle, VisualStyleMeta> = {
  clean: {
    style: 'clean',
    labelZh: '简洁版',
    labelEn: 'Simple',
    summaryZh: '地下金库、干净的金属和清晰的画面，没有颗粒。规则和关卡相同，随时可以换。',
    summaryEn: 'A bank vault, clean metal and a sharp picture without grain. Same rules and stages; change it at any time.',
  },
  gritty: {
    style: 'gritty',
    labelZh: '完整版',
    labelEn: 'Full',
    summaryZh: '旧铁和砖墙的后室、磨旧的道具、胶片颗粒（默认）。规则和关卡相同，随时可以换。',
    summaryEn: 'The back room of old iron and brick, worn props and film grain (default). Same rules and stages.',
  },
};

export function getQualityConfig(quality: GraphicsQuality): QualityPresetConfig {
  return QUALITY_PRESETS[quality] ?? QUALITY_PRESETS.medium;
}

export function getVisualStyleMeta(style: VisualStyle): VisualStyleMeta {
  return VISUAL_STYLES[style] ?? VISUAL_STYLES[DEFAULT_GRAPHICS_SETTINGS.visualStyle];
}

const tellThePage = (style: VisualStyle) => {
  if (typeof document !== 'undefined') document.documentElement.dataset.visualStyle = style;
};
/** The style that was chosen last time, from the very first picture on */
let activeVisualStyle: VisualStyle = loadGraphicsSettings().visualStyle;
tellThePage(activeVisualStyle);
const visualStyleListeners = new Set<() => void>();

export function getActiveVisualStyle(): VisualStyle {
  return activeVisualStyle;
}

export function setActiveVisualStyle(style: VisualStyle): void {
  if (activeVisualStyle === style) return;
  activeVisualStyle = style;
  tellThePage(style);
  for (const fn of visualStyleListeners) fn();
}

export function subscribeVisualStyle(listener: () => void): () => void {
  visualStyleListeners.add(listener);
  return () => {
    visualStyleListeners.delete(listener);
  };
}

function isValidQuality(val: unknown): val is GraphicsQuality {
  return val === 'low' || val === 'medium' || val === 'high';
}

function isValidFpsCap(val: unknown): val is FpsCap {
  return val === 'unlimited' || val === 60 || val === 30;
}

function isValidVisualStyle(val: unknown): val is VisualStyle {
  return val === 'clean' || val === 'gritty';
}

export function loadGraphicsSettings(): GraphicsSettings {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(GRAPHICS_SETTINGS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<GraphicsSettings> | null;
        if (parsed && typeof parsed === 'object') {
          return {
            quality: isValidQuality(parsed.quality)
              ? parsed.quality
              : DEFAULT_GRAPHICS_SETTINGS.quality,
            fpsCap: isValidFpsCap(parsed.fpsCap)
              ? parsed.fpsCap
              : DEFAULT_GRAPHICS_SETTINGS.fpsCap,
            visualStyle: isValidVisualStyle(parsed.visualStyle)
              ? parsed.visualStyle
              : DEFAULT_GRAPHICS_SETTINGS.visualStyle,
          };
        }
      }
    }
  } catch {
    // Safe fallback in headless, sandboxed, or private browsing environments
  }
  return { ...DEFAULT_GRAPHICS_SETTINGS };
}

export function saveGraphicsSettings(settings: GraphicsSettings): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const sanitized: GraphicsSettings = {
        quality: isValidQuality(settings.quality)
          ? settings.quality
          : DEFAULT_GRAPHICS_SETTINGS.quality,
        fpsCap: isValidFpsCap(settings.fpsCap)
          ? settings.fpsCap
          : DEFAULT_GRAPHICS_SETTINGS.fpsCap,
        visualStyle: isValidVisualStyle(settings.visualStyle)
          ? settings.visualStyle
          : DEFAULT_GRAPHICS_SETTINGS.visualStyle,
      };
      window.localStorage.setItem(GRAPHICS_SETTINGS_STORAGE_KEY, JSON.stringify(sanitized));
    }
  } catch {
    // Ignore storage quota or private-mode errors
  }
}
