import React, { useEffect } from 'react';
import {
  Settings,
  X,
  Monitor,
  Gauge,
  Volume2,
  Volume1,
  VolumeX,
  Languages,
  Sparkles,
} from 'lucide-react';
import type { LanguageMode } from '../engine/types';
import type { AudioMode } from '../audio/AudioDirector';
import {
  getQualityConfig,
  type FpsCap,
  type GraphicsQuality,
  type GraphicsSettings,
} from '../settings/graphicsSettings';

export interface SettingsModalProps {
  open: boolean;
  lang: LanguageMode;
  audioMode: AudioMode;
  reducedMotion: boolean;
  graphicsSettings: GraphicsSettings;
  onClose: () => void;
  onChangeQuality: (quality: GraphicsQuality) => void;
  onChangeFpsCap: (fpsCap: FpsCap) => void;
  onChangeAudioMode: (mode: AudioMode) => void;
  onChangeLang: (lang: LanguageMode) => void;
  onChangeReducedMotion: (reduced: boolean) => void;
}

const QUALITY_OPTIONS: readonly GraphicsQuality[] = ['low', 'medium', 'high'];
const FPS_OPTIONS: readonly FpsCap[] = ['unlimited', 60, 30];
const AUDIO_OPTIONS: readonly AudioMode[] = ['FULL', 'TABLETOP', 'MUTE'];

/**
 * Dignified Vault-Emerald & Antique-Brass Archival Settings Modal:
 * - Solid matte Deep Vault Emerald surfaces with crisp antique-brass hairline borders (ZERO backdrop-blur)
 * - Controls Graphics Quality, Frame Rate Cap, Audio Mode, Language, and Reduced Motion
 */
export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  lang,
  audioMode,
  reducedMotion,
  graphicsSettings,
  onClose,
  onChangeQuality,
  onChangeFpsCap,
  onChangeAudioMode,
  onChangeLang,
  onChangeReducedMotion,
}) => {
  const isEn = lang === 'en';
  const activeQualityCfg = getQualityConfig(graphicsSettings.quality);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[#060E10]/88 p-4 select-none"
      onClick={onClose}
      data-testid="settings-modal"
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'System Settings' : '系统设置'}
    >
      <div
        className="relative w-full max-w-[580px] max-h-[92vh] overflow-y-auto archival-scroll rounded-lg bg-[#101E20] border-2 border-[#9A7D52] text-[#EFE9DC] shadow-[0_28px_72px_rgba(0,0,0,0.92)] animate-panel-fade-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top subtle brass hairline inlay */}
        <div
          aria-hidden="true"
          className="pointer-events-none h-[2px] w-full bg-gradient-to-r from-transparent via-[#D8BC87]/80 to-transparent"
        />

        <div className="p-4 sm:p-5">
          {/* Header */}
          <div className="flex items-center justify-between gap-3 pb-2.5 border-b border-[#253B3F]">
            <div className="flex items-center gap-2.5">
              <div className="w-7 h-7 rounded bg-[#0B1517] border border-[#9A7D52]/75 flex items-center justify-center shrink-0">
                <Settings className="w-4 h-4 text-[#CBB286]" />
              </div>
              <div>
                <h2 className="font-songti font-bold text-lg sm:text-xl text-[#F5EFE2] leading-tight">
                  {isEn ? 'System Settings' : '系统设置'}
                </h2>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              data-testid="settings-close-btn"
              aria-label={isEn ? 'Close settings' : '关闭设置'}
              className="ekon-btn-subtle p-1.5 rounded bg-[#0C1719] hover:bg-[#8E1B16] border border-[#2D4549] text-[#EFE9DC] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="mt-3 space-y-2.5">
            {/* 1. Graphics Quality */}
            <section className="rounded bg-[#0C1719] border border-[#24393D] px-3 py-2.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Monitor className="w-4 h-4 text-[#C4A675] shrink-0" />
                  <span className="font-songti font-bold text-sm text-[#F5EFE2]">
                    {isEn ? 'Graphics Quality' : '画面品质'}
                  </span>
                </div>
                <span className="font-times text-[11px] tracking-[0.12em] uppercase text-[#9AB0AC]">
                  {isEn
                    ? `DPR ≤ ${activeQualityCfg.dpr[1]}x`
                    : `分辨率上限 ${activeQualityCfg.dpr[1]}x`}
                </span>
              </div>

              <div
                role="radiogroup"
                aria-label={isEn ? 'Graphics Quality' : '画面品质'}
                className="grid grid-cols-3 gap-1.5 p-1 rounded bg-[#081012] border border-[#203337]"
              >
                {QUALITY_OPTIONS.map((tier) => {
                  const cfg = getQualityConfig(tier);
                  const active = graphicsSettings.quality === tier;
                  return (
                    <button
                      key={tier}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => onChangeQuality(tier)}
                      data-testid={`settings-quality-${tier}`}
                      className={`ekon-btn-subtle py-1.5 px-2 rounded-sm text-center cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#EFE9DC] text-[#0E1A18] font-bold shadow-sm'
                          : 'bg-transparent text-[#B8C7C5] hover:bg-[#142528] hover:text-[#F5EFE2]'
                      }`}
                    >
                      <div className="font-songti font-bold text-xs sm:text-sm leading-tight">
                        {isEn ? cfg.labelEn : cfg.labelZh}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="text-xs font-songti text-[#C5D2CF] leading-snug">
                {isEn ? activeQualityCfg.summaryEn : activeQualityCfg.summaryZh}
              </div>
            </section>

            {/* 2. Frame Rate Cap */}
            <section className="rounded bg-[#0C1719] border border-[#24393D] px-3 py-2.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Gauge className="w-4 h-4 text-[#C4A675] shrink-0" />
                  <span className="font-songti font-bold text-sm text-[#F5EFE2]">
                    {isEn ? 'Frame Rate Cap' : '帧率上限'}
                  </span>
                </div>
                <span className="font-times text-[11px] tracking-[0.12em] uppercase text-[#9AB0AC]">
                  {graphicsSettings.fpsCap === 'unlimited'
                    ? isEn
                      ? 'NATIVE'
                      : '跟随屏幕'
                    : `${graphicsSettings.fpsCap} FPS`}
                </span>
              </div>

              <div
                role="radiogroup"
                aria-label={isEn ? 'Frame Rate Cap' : '帧率上限'}
                className="grid grid-cols-3 gap-1.5 p-1 rounded bg-[#081012] border border-[#203337]"
              >
                {FPS_OPTIONS.map((cap) => {
                  const active = graphicsSettings.fpsCap === cap;
                  const label =
                    cap === 'unlimited'
                      ? isEn
                        ? 'Unlimited'
                        : '不限'
                      : `${cap} FPS`;
                  return (
                    <button
                      key={String(cap)}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => onChangeFpsCap(cap)}
                      data-testid={`settings-fps-${cap}`}
                      className={`ekon-btn-subtle py-1.5 px-2 rounded-sm text-center cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#EFE9DC] text-[#0E1A18] font-bold shadow-sm'
                          : 'bg-transparent text-[#B8C7C5] hover:bg-[#142528] hover:text-[#F5EFE2]'
                      }`}
                    >
                      <div className="font-songti font-bold text-xs sm:text-sm leading-tight">
                        {label}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="text-[11px] font-songti text-[#8FA4A0] leading-snug">
                {isEn
                  ? 'Rendering and audio pause automatically when switching to another tab.'
                  : '切换至后台标签页时自动暂停画面与音频。'}
              </div>
            </section>

            {/* 3. Audio Mode */}
            <section className="rounded bg-[#0C1719] border border-[#24393D] px-3 py-2.5 space-y-1.5">
              <div className="flex items-center gap-2">
                {audioMode === 'MUTE' ? (
                  <VolumeX className="w-4 h-4 text-[#D6554C] shrink-0" />
                ) : audioMode === 'TABLETOP' ? (
                  <Volume1 className="w-4 h-4 text-[#C4A675] shrink-0" />
                ) : (
                  <Volume2 className="w-4 h-4 text-[#C4A675] shrink-0" />
                )}
                <span className="font-songti font-bold text-sm text-[#F5EFE2]">
                  {isEn ? 'Audio Mode' : '音效模式'}
                </span>
              </div>

              <div
                role="radiogroup"
                aria-label={isEn ? 'Audio Mode' : '音效模式'}
                className="grid grid-cols-3 gap-1.5 p-1 rounded bg-[#081012] border border-[#203337]"
              >
                {AUDIO_OPTIONS.map((mode) => {
                  const active = audioMode === mode;
                  const zhTitle =
                    mode === 'FULL' ? '完整音效' : mode === 'TABLETOP' ? '仅界面音效' : '静音';
                  const enTitle =
                    mode === 'FULL' ? 'Full' : mode === 'TABLETOP' ? 'Effects Only' : 'Mute';
                  return (
                    <button
                      key={mode}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => onChangeAudioMode(mode)}
                      data-testid={`settings-audio-${mode}`}
                      className={`ekon-btn-subtle py-1.5 px-2 rounded-sm text-center cursor-pointer transition-colors ${
                        active
                          ? mode === 'MUTE'
                            ? 'bg-[#8E1B16] text-[#F7F2E7] font-bold shadow-sm'
                            : 'bg-[#EFE9DC] text-[#0E1A18] font-bold shadow-sm'
                          : 'bg-transparent text-[#B8C7C5] hover:bg-[#142528] hover:text-[#F5EFE2]'
                      }`}
                    >
                      <div className="font-songti font-bold text-xs sm:text-sm leading-tight">
                        {isEn ? enTitle : zhTitle}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* 4. Language & 5. Reduced Motion (compact 2-row utility card) */}
            <section className="rounded bg-[#0C1719] border border-[#24393D] divide-y divide-[#1E3236]">
              {/* Language */}
              <div className="px-3 py-2.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Languages className="w-4 h-4 text-[#C4A675] shrink-0" />
                  <span className="font-songti font-bold text-sm text-[#F5EFE2]">
                    {isEn ? 'Language' : '界面语言'}
                  </span>
                </div>

                <div
                  role="radiogroup"
                  aria-label={isEn ? 'Language' : '界面语言'}
                  className="grid grid-cols-2 gap-1 p-1 rounded bg-[#081012] border border-[#203337] min-w-[200px]"
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={lang === 'bilingual'}
                    onClick={() => onChangeLang('bilingual')}
                    data-testid="settings-lang-bilingual"
                    className={`ekon-btn-subtle py-1 px-2.5 rounded-sm font-songti font-bold text-xs sm:text-sm cursor-pointer ${
                      lang === 'bilingual'
                        ? 'bg-[#EFE9DC] text-[#0E1A18]'
                        : 'text-[#B8C7C5] hover:bg-[#142528] hover:text-[#F5EFE2]'
                    }`}
                  >
                    中文
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={lang === 'en'}
                    onClick={() => onChangeLang('en')}
                    data-testid="settings-lang-en"
                    className={`ekon-btn-subtle py-1 px-2.5 rounded-sm font-times font-bold text-xs sm:text-sm cursor-pointer ${
                      lang === 'en'
                        ? 'bg-[#EFE9DC] text-[#0E1A18]'
                        : 'text-[#B8C7C5] hover:bg-[#142528] hover:text-[#F5EFE2]'
                    }`}
                  >
                    English
                  </button>
                </div>
              </div>

              {/* Reduced Motion */}
              <div className="px-3 py-2.5 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-[#C4A675] shrink-0" />
                    <span className="font-songti font-bold text-sm text-[#F5EFE2]">
                      {isEn ? 'Reduced Motion' : '减弱动态效果'}
                    </span>
                  </div>
                  <p className="text-[11px] font-songti text-[#8FA4A0] mt-0.5 pl-6 leading-snug">
                    {isEn
                      ? 'Minimize camera sway, card parallax tilt, and transition motion'
                      : '减少镜头晃动、卡牌倾斜视差与页面过渡动效'}
                  </p>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={reducedMotion}
                  aria-label={isEn ? 'Toggle Reduced Motion' : '切换减弱动态效果'}
                  onClick={() => onChangeReducedMotion(!reducedMotion)}
                  data-testid="settings-reduced-motion-toggle"
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                    reducedMotion
                      ? 'bg-[#8E1B16] border-[#DFBE8F]'
                      : 'bg-[#081012] border-[#355156]'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`inline-block h-4 w-4 rounded-full transition-transform duration-150 ${
                      reducedMotion
                        ? 'translate-x-5 bg-[#EFE9DC]'
                        : 'translate-x-1 bg-[#8CA09E]'
                    }`}
                  />
                </button>
              </div>
            </section>
          </div>

          {/* Footer Action */}
          <div className="mt-3.5 pt-2.5 border-t border-[#253B3F] flex items-center justify-end">
            <button
              type="button"
              onClick={onClose}
              data-testid="settings-done-btn"
              className="ekon-btn px-6 py-1.5 rounded bg-[#8E1B16] hover:bg-[#A8201A] border border-[#D4958A]/60 text-[#F7F2E7] font-songti font-bold text-sm sm:text-base tracking-[0.12em] cursor-pointer"
            >
              {isEn ? 'DONE' : '完成'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SettingsModal;
