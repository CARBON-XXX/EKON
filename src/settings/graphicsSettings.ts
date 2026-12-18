export type GraphicsQuality = 'low' | 'medium' | 'high';
export type FpsCap = 'unlimited' | 60 | 30;

export interface GraphicsSettings {
  quality: GraphicsQuality;
  fpsCap: FpsCap;
}

export interface QualityPresetConfig {
  quality: GraphicsQuality;
  dpr: [number, number];
  shadows: false | 'percentage' | 'soft';
  antialias: boolean;
  labelZh: string;
  labelEn: string;
  summaryZh: string;
  summaryEn: string;
}

export const GRAPHICS_SETTINGS_STORAGE_KEY = 'ekon_graphics_settings_v1';

/**
 * Default graphics settings:
 * - `fpsCap: 'unlimited'` (never forces an artificial frame-rate cap by default)
 * - `quality: 'medium'` (balanced preset; all tiers tuned for smooth 8GB M1 MacBook play)
 */
export const DEFAULT_GRAPHICS_SETTINGS: GraphicsSettings = {
  quality: 'medium',
  fpsCap: 'unlimited',
};

const QUALITY_PRESETS: Record<GraphicsQuality, QualityPresetConfig> = {
  low: {
    quality: 'low',
    dpr: [1, 1],
    shadows: false,
    antialias: false,
    labelZh: '省电流畅',
    labelEn: 'Low',
    summaryZh: '1.0x 分辨率 · 关闭动态阴影与抗锯齿 · 双层轻量化黑雾，最低功耗发热',
    summaryEn: '1.0x DPR · Shadows & AA off · 2-layer mist for lowest GPU/battery load',
  },
  medium: {
    quality: 'medium',
    dpr: [1, 1.25],
    shadows: 'percentage',
    antialias: true,
    labelZh: '标准均衡',
    labelEn: 'Medium',
    summaryZh: '最高 1.25x 分辨率 · 标准 PCF 阴影 · 开启抗锯齿 · 三层黑雾（推荐默认）',
    summaryEn: 'Up to 1.25x DPR · PCF shadows · AA on · 3-layer mist (recommended default)',
  },
  high: {
    quality: 'high',
    dpr: [1, 1.5],
    shadows: 'soft',
    antialias: true,
    labelZh: '最佳画质',
    labelEn: 'High',
    summaryZh: '最高 1.5x 分辨率 · 柔和 PCFSoft 阴影 · 开启抗锯齿 · 完整尘埃与三层黑雾',
    summaryEn: 'Up to 1.5x DPR · Soft PCF shadows · AA on · Full dust motes & 3-layer mist',
  },
};

export function getQualityConfig(quality: GraphicsQuality): QualityPresetConfig {
  return QUALITY_PRESETS[quality] ?? QUALITY_PRESETS.medium;
}

function isValidQuality(val: unknown): val is GraphicsQuality {
  return val === 'low' || val === 'medium' || val === 'high';
}

function isValidFpsCap(val: unknown): val is FpsCap {
  return val === 'unlimited' || val === 60 || val === 30;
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
      };
      window.localStorage.setItem(GRAPHICS_SETTINGS_STORAGE_KEY, JSON.stringify(sanitized));
    }
  } catch {
    // Ignore storage quota or private-mode errors
  }
}
