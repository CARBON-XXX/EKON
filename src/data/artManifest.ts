import type { CardFrameType, CardId } from '../engine/types';

export interface RectBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CircleBox {
  x: number;
  y: number;
  r: number;
}

export interface FrameTypographyPalette {
  titleColor: string;
  subtitleColor: string;
  bodyColor: string;
  costColor: string;
  costDangerColor: string;
  statColor: string;
  waxSealHex: string;
}

export interface FrameMetrics {
  frameType: CardFrameType;
  framePath: string;
  width: 512;
  height: 768;
  artBox: RectBox;
  costBox: RectBox;
  costSlots: [RectBox, RectBox];
  sealCenter: CircleBox;
  titleBox: RectBox;
  bodyBox: RectBox;
  leftStatBox: RectBox | null;
  rightStatBox: RectBox | null;
  palette: FrameTypographyPalette;
}

export const CARD_CANVAS_SIZE = {
  width: 512,
  height: 768,
} as const;

export const MAP_TEXTURE_PATH = './assets/art/map_argentina_parchment.webp' as const;

export const FRAME_PATHS: Record<CardFrameType, string> = {
  policy: './assets/frames/policy_blank.png',
  unit: './assets/frames/unit_blank.png',
  regime: './assets/frames/regime_blank.png',
  enemy_unit: './assets/frames/enemy_unit_blank.png',
  enemy_crisis: './assets/frames/enemy_crisis_blank.png',
  curse: './assets/frames/curse_blank.png',
};

const POLICY_GEOMETRY = {
  width: 512 as const,
  height: 768 as const,
  artBox: { x: 57, y: 143, w: 398, h: 291 },
  costBox: { x: 32, y: 54, w: 184, h: 62 },
  costSlots: [
    { x: 34, y: 56, w: 82, h: 58 },
    { x: 130, y: 56, w: 82, h: 58 },
  ] as [RectBox, RectBox],
  sealCenter: { x: 428, y: 90, r: 74 },
  titleBox: { x: 32, y: 464, w: 448, h: 50 },
  bodyBox: { x: 54, y: 540, w: 404, h: 178 },
  leftStatBox: null,
  rightStatBox: null,
};

const UNIT_GEOMETRY = {
  width: 512 as const,
  height: 768 as const,
  artBox: { x: 63, y: 134, w: 387, h: 289 },
  costBox: { x: 60, y: 44, w: 136, h: 48 },
  costSlots: [
    { x: 64, y: 46, w: 56, h: 44 },
    { x: 136, y: 46, w: 56, h: 44 },
  ] as [RectBox, RectBox],
  sealCenter: { x: 414, y: 100, r: 72 },
  titleBox: { x: 58, y: 460, w: 396, h: 46 },
  bodyBox: { x: 70, y: 536, w: 372, h: 112 },
  leftStatBox: { x: 40, y: 660, w: 68, h: 68 },
  rightStatBox: { x: 412, y: 652, w: 68, h: 76 },
};

const REGIME_GEOMETRY = {
  width: 512 as const,
  height: 768 as const,
  artBox: { x: 67, y: 152, w: 378, h: 301 },
  costBox: { x: 78, y: 76, w: 212, h: 40 },
  costSlots: [
    { x: 80, y: 78, w: 98, h: 36 },
    { x: 192, y: 78, w: 96, h: 36 },
  ] as [RectBox, RectBox],
  sealCenter: { x: 402, y: 114, r: 72 },
  titleBox: { x: 96, y: 454, w: 320, h: 48 },
  bodyBox: { x: 72, y: 540, w: 368, h: 152 },
  leftStatBox: null,
  rightStatBox: null,
};

export const FRAME_METRICS: Record<CardFrameType, FrameMetrics> = {
  policy: {
    frameType: 'policy',
    framePath: FRAME_PATHS.policy,
    ...POLICY_GEOMETRY,
    palette: {
      titleColor: '#231710',
      subtitleColor: '#634832',
      bodyColor: '#241811',
      costColor: '#241710',
      costDangerColor: '#B5211C',
      statColor: '#F3E8D2',
      waxSealHex: '#A82A22',
    },
  },
  unit: {
    frameType: 'unit',
    framePath: FRAME_PATHS.unit,
    ...UNIT_GEOMETRY,
    palette: {
      titleColor: '#F4E9D4',
      subtitleColor: '#C9B58C',
      bodyColor: '#221710',
      costColor: '#F4E5C2',
      costDangerColor: '#FF5C52',
      statColor: '#F7EAD0',
      waxSealHex: '#234670',
    },
  },
  regime: {
    frameType: 'regime',
    framePath: FRAME_PATHS.regime,
    ...REGIME_GEOMETRY,
    palette: {
      titleColor: '#261A0E',
      subtitleColor: '#5B4527',
      bodyColor: '#23180F',
      costColor: '#F5E4BC',
      costDangerColor: '#FF5E52',
      statColor: '#F5E4BC',
      waxSealHex: '#967A52',
    },
  },
  enemy_unit: {
    frameType: 'enemy_unit',
    framePath: FRAME_PATHS.enemy_unit,
    ...UNIT_GEOMETRY,
    palette: {
      titleColor: '#F7E7D0',
      subtitleColor: '#DCA899',
      bodyColor: '#261410',
      costColor: '#F7DEC8',
      costDangerColor: '#FF6B5B',
      statColor: '#F8E7CE',
      waxSealHex: '#8E1716',
    },
  },
  enemy_crisis: {
    frameType: 'enemy_crisis',
    framePath: FRAME_PATHS.enemy_crisis,
    ...POLICY_GEOMETRY,
    palette: {
      titleColor: '#310F0D',
      subtitleColor: '#6E2620',
      bodyColor: '#291210',
      costColor: '#3B100D',
      costDangerColor: '#C41C16',
      statColor: '#F6E6D4',
      waxSealHex: '#7A1212',
    },
  },
  curse: {
    frameType: 'curse',
    framePath: FRAME_PATHS.curse,
    ...POLICY_GEOMETRY,
    palette: {
      titleColor: '#F0DEC8',
      subtitleColor: '#C9988A',
      bodyColor: '#EAE0D2',
      costColor: '#F2C9A0',
      costDangerColor: '#FF5E52',
      statColor: '#F2DFC6',
      waxSealHex: '#1C1A1B',
    },
  },
};

/**
 * 37 unique verified offline archival oil-painting WebP paths (zero reuse across all 36 catalog cards + 1 token).
 */
export const ART_ASSET_PATHS = {
  // Global (10)
  fiscal_monetization: './assets/art/art_fiscal_monetization.webp',
  rate_hike: './assets/art/art_rate_hike.webp',
  fiscal_austerity: './assets/art/art_fiscal_austerity.webp',
  fx_intervene: './assets/art/art_fx_intervene.webp',
  price_control: './assets/art/art_price_control.webp',
  reserve_vault: './assets/art/art_reserve_vault.webp',
  gl_ela_window: './assets/art/art_gl_ela_window.webp',
  gl_tax_bureau: './assets/art/art_gl_tax_bureau.webp',
  gl_capital_control: './assets/art/art_gl_capital_control.webp',
  gl_debt_restructure: './assets/art/art_gl_debt_restructure.webp',

  // Argentina Stage 1 (6)
  bcra_nationalize: './assets/art/art_bcra_nationalize.webp',
  ar1_rodrigazo_adjust: './assets/art/art_ar1_rodrigazo_adjust.webp',
  austral_plan: './assets/art/art_austral_plan.webp',
  ar1_price_commission: './assets/art/art_ar1_price_commission.webp',
  plan_bonex: './assets/art/art_plan_bonex.webp',
  ar1_indep_charter_draft: './assets/art/art_ar1_indep_charter_draft.webp',

  // Argentina Stage 2 (6 + 1 token)
  currency_board_1991: './assets/art/art_currency_board_1991.webp',
  imf_bailout: './assets/art/art_imf_bailout.webp',
  patacones: './assets/art/art_patacones.webp',
  corralito_2001: './assets/art/art_corralito_2001.webp',
  sovereign_default: './assets/art/art_sovereign_default.webp',
  pesification: './assets/art/art_pesification.webp',
  ar2_corralito_gate: './assets/art/art_ar2_corralito_gate.webp',

  // Cross-Country Comparators (5)
  intl_chile_float: './assets/art/art_intl_chile_float.webp',
  intl_sweden_securum: './assets/art/art_intl_sweden_securum.webp',
  intl_brazil_urv: './assets/art/art_intl_brazil_urv.webp',
  intl_germany_rentenmark: './assets/art/art_intl_germany_rentenmark.webp',
  intl_swiss_ela: './assets/art/art_intl_swiss_ela.webp',

  // Enemy Minions (6)
  em_fiscal_deficit: './assets/art/art_em_fiscal_deficit.webp',
  enemy_hyperinflation: './assets/art/art_enemy_hyperinflation.webp',
  em_parallel_dollar: './assets/art/art_em_parallel_dollar.webp',
  em_sovereign_debt: './assets/art/art_em_sovereign_debt.webp',
  enemy_bank_run: './assets/art/art_enemy_bank_run.webp',
  em_speculative_attack: './assets/art/art_em_speculative_attack.webp',

  // Curses (3)
  curse_patacon: './assets/art/art_curse_patacon.webp',
  curse_black_fx: './assets/art/art_curse_black_fx.webp',
  curse_trinity: './assets/art/art_curse_trinity.webp',
} as const;

export type ArtAssetKey = keyof typeof ART_ASSET_PATHS;

/**
 * Exhaustive 1-to-1 bijection from every CatalogCardId (36) + TokenCardId (1)
 * to its own unique offline archival oil-painting WebP (0 duplicates).
 */
export const CARD_ART_MAP: Record<CardId, string> = {
  // Global (10)
  gl_deficit_print: ART_ASSET_PATHS.fiscal_monetization,
  gl_rate_hike: ART_ASSET_PATHS.rate_hike,
  gl_fiscal_austerity: ART_ASSET_PATHS.fiscal_austerity,
  gl_fx_intervene: ART_ASSET_PATHS.fx_intervene,
  gl_price_control: ART_ASSET_PATHS.price_control,
  gl_reserve_pool: ART_ASSET_PATHS.reserve_vault,
  gl_ela_window: ART_ASSET_PATHS.gl_ela_window,
  gl_tax_bureau: ART_ASSET_PATHS.gl_tax_bureau,
  gl_capital_control: ART_ASSET_PATHS.gl_capital_control,
  gl_debt_restructure: ART_ASSET_PATHS.gl_debt_restructure,

  // Argentina Stage 1 (6)
  ar1_bcra_nationalize: ART_ASSET_PATHS.bcra_nationalize,
  ar1_rodrigazo_adjust: ART_ASSET_PATHS.ar1_rodrigazo_adjust,
  ar1_austral_plan: ART_ASSET_PATHS.austral_plan,
  ar1_price_commission: ART_ASSET_PATHS.ar1_price_commission,
  ar1_plan_bonex: ART_ASSET_PATHS.plan_bonex,
  ar1_indep_charter_draft: ART_ASSET_PATHS.ar1_indep_charter_draft,

  // Argentina Stage 2 (6 + 1 token)
  ar2_currency_board: ART_ASSET_PATHS.currency_board_1991,
  ar2_imf_blindaje: ART_ASSET_PATHS.imf_bailout,
  ar2_patacones: ART_ASSET_PATHS.patacones,
  ar2_corralito: ART_ASSET_PATHS.corralito_2001,
  ar2_sovereign_default: ART_ASSET_PATHS.sovereign_default,
  ar2_pesification_shock: ART_ASSET_PATHS.pesification,
  ar2_corralito_gate: ART_ASSET_PATHS.ar2_corralito_gate,

  // Cross-Country Comparators (5)
  intl_chile_float: ART_ASSET_PATHS.intl_chile_float,
  intl_sweden_securum: ART_ASSET_PATHS.intl_sweden_securum,
  intl_brazil_urv: ART_ASSET_PATHS.intl_brazil_urv,
  intl_germany_rentenmark: ART_ASSET_PATHS.intl_germany_rentenmark,
  intl_swiss_ela: ART_ASSET_PATHS.intl_swiss_ela,

  // Enemy Minions (6)
  em_fiscal_deficit: ART_ASSET_PATHS.em_fiscal_deficit,
  em_wage_price_spiral: ART_ASSET_PATHS.enemy_hyperinflation,
  em_parallel_dollar: ART_ASSET_PATHS.em_parallel_dollar,
  em_sovereign_debt: ART_ASSET_PATHS.em_sovereign_debt,
  em_bank_run_mob: ART_ASSET_PATHS.enemy_bank_run,
  em_speculative_attack: ART_ASSET_PATHS.em_speculative_attack,

  // Curses (3)
  curse_patacon: ART_ASSET_PATHS.curse_patacon,
  curse_black_fx: ART_ASSET_PATHS.curse_black_fx,
  curse_capital_flight: ART_ASSET_PATHS.curse_trinity,
};

export function getCardArtPath(cardId: CardId): string {
  return CARD_ART_MAP[cardId] ?? ART_ASSET_PATHS.currency_board_1991;
}

export function getFrameMetrics(frameType: CardFrameType): FrameMetrics {
  return FRAME_METRICS[frameType] ?? FRAME_METRICS.policy;
}

export const ALL_PRELOAD_FRAME_PATHS: readonly string[] = Object.values(FRAME_PATHS);

export const ALL_PRELOAD_ART_PATHS: readonly string[] = [
  MAP_TEXTURE_PATH,
  ...Object.values(ART_ASSET_PATHS),
];
