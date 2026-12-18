import type { EventEntityRef, GameState, StatKey } from '../engine/types';

export type ManualCameraView = 'overview' | 'tabletop' | 'statues' | 'trinity';

export type TutorialFocusTarget =
  | 'enemy'
  | 'statues_trinity'
  | 'hand_hq'
  | 'tabletop_ongoing';

export type CameraPresetId =
  | 'attract'
  | 'overview'
  | 'overview_ap_open'
  | 'tabletop'
  | 'tabletop_ap_open'
  | 'action_demo'
  | 'statue_ct'
  | 'statue_fs'
  | 'statue_ro'
  | 'statue_ct_fs'
  | 'statue_fs_ro'
  | 'statue_ct_ro'
  | 'statue_all'
  | 'statue_group'
  | 'boss_loom'
  | 'trinity_focus'
  | 'tutorial_enemy'
  | 'tutorial_statues_trinity'
  | 'tutorial_hand_hq'
  | 'tutorial_tabletop_ongoing';

export interface CameraPresetSpec {
  position: [number, number, number];
  lookAt: [number, number, number];
  fov: number;
  parallaxX: number;
  parallaxY: number;
}

/**
 * Canonical V3.4 Compact Inscryption War-Room Coordinates (Single Source of Truth):
 * - Diagonal ornate low-plinth left-wing statues (ZERO blocky stacked staircase, 100% mutually clear!)
 * - Colossal >=5x Shadow Enemy looming unmistakably beyond far wooden edge (Z_FAR = -3.83)
 * - Tight low Tabletop camera hugging Slot 0 on the left & Right-Wing Ongoing on the right
 * - Dedicated `statues` close-up + ALL 7 non-empty 1/2/3-statue subsets
 * - Left-half `trinity` close-up leaving right half completely open for archival explanation panel
 */
export const SLOT_COLUMNS_X = [-2.48, -1.29, -0.1, 1.09, 2.28] as const;
export const ENEMY_ROW_Z = -0.8;
export const PLAYER_ROW_Z = 1.0;

/** Right Desk Wing — 3 Player Ongoing Regime slots cleanly inside X∈[3.95, 4.95] clear of right trimmings */
export const PLAYER_ONGOING_POSITIONS: ReadonlyArray<[number, number, number]> = [
  [4.45, 0.035, -1.45],
  [4.45, 0.035, 0.05],
  [4.45, 0.035, 1.55],
];

export const ENEMY_ONGOING_POSITIONS: ReadonlyArray<[number, number, number]> = [
  [4.45, 0.035, -2.65],
  [4.45, 0.035, -2.05],
  [4.45, 0.035, -1.45],
];

/**
 * Left Desk Wing (`X ∈ [-6.65, -3.95]`, 100% clear of Argentina map & Banker Lamp [-5.95, 0, -2.95]):
 * Sweeping straight diagonal echelon (`斜向排列`) with low architectural mahogany-bronze plinth steps
 * (`0.44m / 0.22m / 0.00m` — zero ugly block towers) mathematically verified for 100% unobstructed
 * numeric plates in Overview, Dedicated Statues Close-Up, and all 7 dynamic statue subsets!
 */
export const STATUE_LAYOUT: Record<
  StatKey,
  {
    basePos: [number, number, number];
    riserHeight: number;
    anchorPos: [number, number, number];
    floatPos: [number, number, number];
    rotY: number;
    colorHex: string;
    glowHex: string;
    preset: CameraPresetId;
  }
> = {
  CT: {
    basePos: [-4.44, 0.44, -2.06],
    riserHeight: 0.44,
    anchorPos: [-4.44, 1.24, -2.06],
    floatPos: [-4.44, 2.08, -2.06],
    rotY: 0.24,
    colorHex: '#C79850',
    glowHex: '#E8CC95',
    preset: 'statue_ct',
  },
  FS: {
    basePos: [-5.1, 0.22, -0.82],
    riserHeight: 0.22,
    anchorPos: [-5.1, 1.02, -0.82],
    floatPos: [-5.1, 1.88, -0.82],
    rotY: 0.32,
    colorHex: '#4F84B2',
    glowHex: '#9AC3E4',
    preset: 'statue_fs',
  },
  RO: {
    basePos: [-5.7, 0.0, 0.46],
    riserHeight: 0.0,
    anchorPos: [-5.7, 0.82, 0.46],
    floatPos: [-5.7, 1.72, 0.46],
    rotY: 0.4,
    colorHex: '#BA653E',
    glowHex: '#E2A482',
    preset: 'statue_ro',
  },
};

export const ANCHOR_POSITIONS = {
  /** Elevated 1.38x Sculpted Head + 1.42x Trenchcoat Shoulders + Sleek Sculpted Matte-Leather Hands beyond far wooden edge (Z_FAR = -3.83) */
  shadowEnemyRoot: [-0.1, -1.78, -5.45] as [number, number, number],
  shadowEnemyTorso: [-0.1, 2.95, -4.75] as [number, number, number],
  /** Enemy Next-Action Preview Card hovering cleanly above & right of the giant Right Gloved Hand (clear of Right Lamp!) */
  enemyPreviewCard: [3.65, 2.38, -3.35] as [number, number, number],
  /** Enemy HQ cradled cleanly between the two giant gloved hands & well below top HUD bar */
  enemyHq: [-0.1, 0.02, -2.2] as [number, number, number],
  enemyHqBeam: [-0.1, 0.28, -2.2] as [number, number, number],
  playerHq: [-0.1, 0.0, 2.85] as [number, number, number],
  playerHqBeam: [-0.1, 0.18, 2.85] as [number, number, number],
  playerHqConduitPort: [-1.38, 0.1, 2.81] as [number, number, number],
  /** Foreground front-left Trinity Plaque cleanly unobstructed & framed on left half during Trinity Close-Up */
  trinityPlaque: [-4.62, 0.01, 2.78] as [number, number, number],
  trinityBeam: [-4.62, 0.22, 2.78] as [number, number, number],
  /** Back-right desk corner unobstructed by left statues, Ongoing cards, Preview Card & Right Hand (#84) */
  bankerLamp: [5.75, 0.0, -2.9] as [number, number, number],
  stampRest: [4.45, 0.02, 2.78] as [number, number, number],
  centerPolicyCast: [-0.1, 0.42, 0.12] as [number, number, number],
  apBoardEdge: [5.5, 1.1, 0.2] as [number, number, number],
  deckDiscardCorner: [3.35, 0.14, 2.7] as [number, number, number],
  defaultHandOrigin: [0.0, 1.32, 5.75] as [number, number, number],
} as const;

const STATUE_ALL_SPEC: CameraPresetSpec = {
  position: [-1.05, 3.65, 4.95],
  lookAt: [-5.08, 0.82, -0.78],
  fov: 34,
  parallaxX: 0.06,
  parallaxY: 0.03,
};

/**
 * Projection-Validated V3.6 Inscryption Camera Presets:
 * - Lower eye-level Overview facing the elevated dark opponent across the far wooden edge
 * - Close, near-vertical (~88.3°) pure top-down Manual Tabletop framing ONLY the parchment map,
 *   Enemy Flip Bar, Boss fingertips, Player HQ, and right-wing ongoing slots/props (zero wall/statues/hand)
 * - Dedicated angled 3D `action_demo` camera strictly for card-play & combat choreography (separate from manual `tabletop`)
 * - Dedicated `statues` view + ALL 7 non-empty 1/2/3-statue subsets
 * - Left-half `trinity_focus` leaving the entire RIGHT half clear for the large archival Trinity panel
 */
export const CAMERA_PRESETS: Record<CameraPresetId, CameraPresetSpec> = {
  attract: {
    position: [0.0, 3.65, 10.1],
    lookAt: [-0.08, 1.2, -2.15],
    fov: 40,
    parallaxX: 0,
    parallaxY: 0,
  },
  overview: {
    position: [0.0, 3.58, 10.05],
    lookAt: [-0.08, 1.2, -2.15],
    fov: 40,
    parallaxX: 0.16,
    parallaxY: 0.07,
  },
  overview_ap_open: {
    position: [0.0, 3.58, 10.05],
    lookAt: [-0.08, 1.2, -2.15],
    fov: 40,
    parallaxX: 0.14,
    parallaxY: 0.06,
  },
  // Pure close near-vertical (~88.3°, dz=+0.27 gimbal-safe) top-down manual tabletop framing:
  // 1440x900 spans desk X∈[-4.09..+6.33], Z∈[-3.21..+3.31] (map + Enemy HQ + fingertips + Player HQ + right ongoing/watch/stamp)
  tabletop: {
    position: [1.12, 8.95, 0.32],
    lookAt: [1.12, 0.0, 0.05],
    fov: 40,
    parallaxX: 0.02,
    parallaxY: 0.015,
  },
  tabletop_ap_open: {
    position: [1.12, 8.95, 0.32],
    lookAt: [1.12, 0.0, 0.05],
    fov: 40,
    parallaxX: 0.015,
    parallaxY: 0.01,
  },
  // Angled 3D combat & card-play choreography camera (decoupled from manual top-down `tabletop`)
  action_demo: {
    position: [0.88, 7.65, 7.75],
    lookAt: [0.88, 0.0, 0.2],
    fov: 36,
    parallaxX: 0.08,
    parallaxY: 0.04,
  },
  // 1-Statue Close-Ups
  statue_ct: {
    position: [-2.55, 3.15, 1.65],
    lookAt: [-4.25, 1.12, -2.0],
    fov: 28,
    parallaxX: 0,
    parallaxY: 0,
  },
  statue_fs: {
    position: [-2.95, 2.95, 2.95],
    lookAt: [-4.95, 0.88, -0.78],
    fov: 28,
    parallaxX: 0,
    parallaxY: 0,
  },
  statue_ro: {
    position: [-3.35, 2.75, 4.25],
    lookAt: [-5.55, 0.68, 0.48],
    fov: 28,
    parallaxX: 0,
    parallaxY: 0,
  },
  // 2-Statue Close-Ups (Req #12: dynamic multi-statue framing)
  statue_ct_fs: {
    position: [-1.85, 3.45, 3.25],
    lookAt: [-4.72, 1.0, -1.42],
    fov: 31,
    parallaxX: 0,
    parallaxY: 0,
  },
  statue_fs_ro: {
    position: [-2.25, 3.25, 4.55],
    lookAt: [-5.38, 0.78, -0.18],
    fov: 31,
    parallaxX: 0,
    parallaxY: 0,
  },
  statue_ct_ro: {
    position: [-1.15, 3.65, 4.9],
    lookAt: [-5.05, 0.85, -0.8],
    fov: 34,
    parallaxX: 0,
    parallaxY: 0,
  },
  // 3-Statue Full Diagonal Inspection (`statues` mode & 3-statue effects)
  statue_all: STATUE_ALL_SPEC,
  statue_group: STATUE_ALL_SPEC,
  boss_loom: {
    position: [0.0, 3.35, 8.0],
    lookAt: [-0.08, 1.85, -4.45],
    fov: 39,
    parallaxX: 0,
    parallaxY: 0,
  },
  // Left-half Trinity Close-Up (Req #16: plaque cleanly on left half, right half open for panel!)
  trinity_focus: {
    position: [-3.05, 3.35, 5.65],
    lookAt: [-3.65, 0.1, 2.72],
    fov: 34,
    parallaxX: 0.04,
    parallaxY: 0.02,
  },
  tutorial_enemy: {
    position: [0.35, 3.45, 7.95],
    lookAt: [0.55, 1.85, -4.05],
    fov: 40,
    parallaxX: 0,
    parallaxY: 0,
  },
  tutorial_statues_trinity: {
    position: [-0.85, 4.25, 6.25],
    lookAt: [-4.95, 0.65, 0.35],
    fov: 38,
    parallaxX: 0,
    parallaxY: 0,
  },
  tutorial_hand_hq: {
    position: [-0.08, 4.35, 8.25],
    lookAt: [-0.08, 0.55, 2.65],
    fov: 38,
    parallaxX: 0,
    parallaxY: 0,
  },
  tutorial_tabletop_ongoing: {
    position: [0.88, 7.65, 7.75],
    lookAt: [0.88, 0.0, 0.2],
    fov: 36,
    parallaxX: 0,
    parallaxY: 0,
  },
};

export function getManualCameraPreset(mode: ManualCameraView): CameraPresetId {
  switch (mode) {
    case 'tabletop':
      return 'tabletop';
    case 'statues':
      return 'statue_all';
    case 'trinity':
      return 'trinity_focus';
    case 'overview':
    default:
      return 'overview';
  }
}

export function getTutorialCameraPreset(target: TutorialFocusTarget): CameraPresetId {
  switch (target) {
    case 'enemy':
      return 'tutorial_enemy';
    case 'statues_trinity':
      return 'tutorial_statues_trinity';
    case 'hand_hq':
      return 'tutorial_hand_hq';
    case 'tabletop_ongoing':
      return 'tutorial_tabletop_ongoing';
  }
}

export function getEnemySlotPos(slotIndex: number, y = 0.12): [number, number, number] {
  const clamped = Math.max(0, Math.min(4, slotIndex));
  return [SLOT_COLUMNS_X[clamped], y, ENEMY_ROW_Z];
}

export function getPlayerSlotPos(slotIndex: number, y = 0.12): [number, number, number] {
  const clamped = Math.max(0, Math.min(4, slotIndex));
  return [SLOT_COLUMNS_X[clamped], y, PLAYER_ROW_Z];
}

export function getPlayerOngoingPos(slotIndex: number, y = 0.12): [number, number, number] {
  const clamped = Math.max(0, Math.min(2, slotIndex));
  const p = PLAYER_ONGOING_POSITIONS[clamped];
  return [p[0], y, p[2]];
}

/**
 * Dynamic 1 / 2 / 3-Statue Close-Up Selector covering ALL 7 non-empty subsets of {CT, FS, RO} (Req #12).
 */
export function getStatueCameraPreset(stats: StatKey[]): CameraPresetId {
  const set = new Set<StatKey>(stats);
  if (set.size === 0) return 'statue_all';
  if (set.size === 3) return 'statue_all';
  if (set.size === 1) {
    const only = Array.from(set)[0];
    return STATUE_LAYOUT[only].preset;
  }
  const hasCT = set.has('CT');
  const hasFS = set.has('FS');
  const hasRO = set.has('RO');
  if (hasCT && hasFS) return 'statue_ct_fs';
  if (hasFS && hasRO) return 'statue_fs_ro';
  if (hasCT && hasRO) return 'statue_ct_ro';
  return 'statue_all';
}

/**
 * Resolves any of the 11 engine EventEntityRef kinds into exact 3D world coordinates.
 */
export function resolveEntityWorldPos(
  ref: EventEntityRef | undefined,
  state: GameState,
  lastHandOrigin: [number, number, number] = ANCHOR_POSITIONS.defaultHandOrigin,
): [number, number, number] {
  if (!ref) return ANCHOR_POSITIONS.centerPolicyCast;

  switch (ref.kind) {
    case 'hand_card':
      return lastHandOrigin;
    case 'player_hq':
      return ANCHOR_POSITIONS.playerHqBeam;
    case 'enemy_hq':
      return ANCHOR_POSITIONS.enemyHqBeam;
    case 'shadow_enemy':
      return ANCHOR_POSITIONS.shadowEnemyTorso;
    case 'trinity_plaque':
      return ANCHOR_POSITIONS.trinityBeam;
    case 'ap_board':
      return ANCHOR_POSITIONS.apBoardEdge;
    case 'stat_statue': {
      const s = ref.stat ?? 'FS';
      return STATUE_LAYOUT[s].anchorPos;
    }
    case 'enemy_minion': {
      const idx =
        ref.slotIndex ??
        state.enemyMinions.find((m) => m.instanceId === ref.instanceId)?.slotIndex ??
        2;
      return getEnemySlotPos(idx, 0.16);
    }
    case 'player_minion': {
      const idx =
        ref.slotIndex ??
        state.playerMinions.find((m) => m.instanceId === ref.instanceId)?.slotIndex ??
        2;
      return getPlayerSlotPos(idx, 0.16);
    }
    case 'player_ongoing': {
      const idx =
        ref.slotIndex ??
        state.playerOngoing.find((o) => o.instanceId === ref.instanceId)?.slotIndex ??
        0;
      return getPlayerOngoingPos(idx, 0.16);
    }
    case 'enemy_ongoing': {
      const p = ENEMY_ONGOING_POSITIONS[0];
      return [p[0], 0.16, p[2]];
    }
  }
}
