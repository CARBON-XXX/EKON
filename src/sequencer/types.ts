import type { APChartTab, CardId, GameState, StatKey } from '../engine/types';
import type { CameraPresetId, ManualCameraView } from '../scene/spatialAnchors';

export type { CameraPresetId, ManualCameraView };

export type SequencerSpeed = 1 | 2;

export type ChoreographyBeatKind =
  | 'CAMERA_TO_TABLETOP'
  | 'CAMERA_TO_OVERVIEW'
  | 'CAMERA_STATUE_CLOSEUP'
  | 'BOSS_LOOM'
  | 'PLAYER_CARD_CAST'
  | 'ENEMY_CARD_DROP_IN'
  | 'MINION_CLASH'
  | 'SHIELD_INTERCEPT'
  | 'SHIELD_FORTIFY'
  | 'HQ_IMPACT'
  | 'HQ_TO_STATUE_TRANSFER'
  | 'STATUE_REACT'
  | 'CARD_TO_CARD_LINK'
  | 'ONGOING_PULSE'
  | 'CURSE_DROP'
  | 'CURSE_EXILE'
  | 'TRINITY_ESCALATE'
  | 'AP_COMMIT_FLASH'
  | 'OUTCOME_REVEAL';

export interface StampTrigger {
  nonce: number;
  targetPos: [number, number, number];
  /** Sequencer-computed scaled beat duration in ms (locks 1x/2x audio-visual sync!) */
  durationMs?: number;
  /** Ratio [0..1] when stamp slams down onto target */
  impactRatio?: number;
  speed?: SequencerSpeed;
  /** True for International comparator cards (Prussian-blue stamp ink accent) */
  isIntl?: boolean;
}

export type CardFlightStyle = 'policy' | 'pierce' | 'unit' | 'regime' | 'shock';

export interface CardFlightTrigger {
  nonce: number;
  cardId: CardId;
  fromPos: [number, number, number];
  toPos: [number, number, number];
  dwellMs?: number;
  /** Sequencer-computed scaled beat duration in ms */
  durationMs?: number;
  /** Ratio [0..1] when card lands / impacts tabletop */
  impactRatio?: number;
  speed?: SequencerSpeed;
  /** KARDS x Inscryption physical motion grammar */
  flightStyle?: CardFlightStyle;
  /** International comparator Prussian-blue accent */
  isIntl?: boolean;
}

export type DustBurstMode = 'paper_dust' | 'crimson_ink' | 'dark_ink' | 'ash' | 'prussian_ink';

export interface DustBurstTrigger {
  nonce: number;
  pos: [number, number, number];
  color?: string;
  dark?: boolean;
  mode?: DustBurstMode;
  /** Expanding shockwave ink ring (used for Shock Policies & heavy slams) */
  inkWave?: boolean;
}

export interface PaperShatterTrigger {
  nonce: number;
  pos: [number, number, number];
  burning?: boolean;
  metallic?: boolean;
}

export type CardExitMode =
  | 'shred_curse'
  | 'wax_fracture'
  | 'orderly_retract'
  | 'violent_unchain';

export interface CardExitTrigger {
  nonce: number;
  pos: [number, number, number];
  cardId?: CardId;
  mode: CardExitMode;
  isIntl?: boolean;
}

export type ConduitStyle =
  | 'hq_conduit'
  | 'golden_surge'
  | 'card_link'
  | 'lightning'
  | 'attack_beam';

export interface ConduitArcTrigger {
  id: string;
  nonce: number;
  from: [number, number, number];
  to: [number, number, number];
  colorA: string;
  colorB: string;
  durationMs: number;
  style: ConduitStyle;
}

export interface ShieldRippleTrigger {
  nonce: number;
  pos: [number, number, number];
  broken?: boolean;
  blockedAmount?: number;
}

export interface ShieldFortifyTrigger {
  nonce: number;
  pos: [number, number, number];
  amount: number;
}

export interface PlayerHqHitTrigger {
  nonce: number;
  amount: number;
  stat: StatKey;
}

export interface StatuePulseTrigger {
  nonce: number;
  stat: StatKey;
  delta: number;
  afterValue: number;
}

export interface BossHandSlamTrigger {
  nonce: number;
  cardId: CardId;
  targetPos: [number, number, number];
  slotIndex: number;
  durationMs?: number;
  impactRatio?: number;
}

export interface BossCurseFlingTrigger {
  nonce: number;
  cardId: CardId;
  targetPos: [number, number, number];
  dest: 'hand' | 'draw_top' | 'discard';
  durationMs?: number;
}

export interface MinionLungeTrigger {
  nonce: number;
  instanceId: string;
  side: 'player' | 'enemy';
  targetPos: [number, number, number];
}

export interface MinionHitTrigger {
  nonce: number;
  instanceId: string;
  damage: number;
}

export interface OngoingPulseTrigger {
  nonce: number;
  instanceId: string;
  isIntl?: boolean;
}

export type FloatingNumberTone =
  | 'damage'
  | 'heal'
  | 'shield'
  | 'boss_down'
  | 'boss_up'
  | 'stat_loss'
  | 'stat_gain'
  | 'intl';

export interface FloatingNumberTrigger {
  id: string;
  pos: [number, number, number];
  text: string;
  tone: FloatingNumberTone;
  createdAt: number;
}

export interface CameraShakeTrigger {
  nonce: number;
  amp: number;
  durationMs: number;
  fovPunchDeg?: number;
}

/**
 * Unified V3.4 3D Scene Choreography & Tactile Physical Grammar State driven by useActionSequencer.
 */
export interface SceneChoreographyState {
  shakeTrigger: CameraShakeTrigger | null;
  shockDimNonce: number;
  trinityPulseNonce: number;
  trinityShatterNonce: number;
  bossAttackNonce: number;
  bossCurseNonce: number;
  bossDamageNonce: number;
  bossLoomNonce: number;
  bossHandSlam: BossHandSlamTrigger | null;
  bossCurseFling: BossCurseFlingTrigger | null;
  stampTrigger: StampTrigger | null;
  cardFlight: CardFlightTrigger | null;
  cardExit: CardExitTrigger | null;
  dustBurst: DustBurstTrigger | null;
  paperShatter: PaperShatterTrigger | null;
  conduitArcs: ConduitArcTrigger[];
  shieldRipple: ShieldRippleTrigger | null;
  shieldFortify: ShieldFortifyTrigger | null;
  playerHqHit: PlayerHqHitTrigger | null;
  statuePulse: StatuePulseTrigger | null;
  minionLunge: MinionLungeTrigger | null;
  minionHit: MinionHitTrigger | null;
  ongoingPulse: OngoingPulseTrigger | null;
  floatingNumbers: FloatingNumberTrigger[];
  hitstopNonce: number;
  hitstopDurationMs: number;
}

export function createInitialChoreographyState(): SceneChoreographyState {
  return {
    shakeTrigger: null,
    shockDimNonce: 0,
    trinityPulseNonce: 0,
    trinityShatterNonce: 0,
    bossAttackNonce: 0,
    bossCurseNonce: 0,
    bossDamageNonce: 0,
    bossLoomNonce: 0,
    bossHandSlam: null,
    bossCurseFling: null,
    stampTrigger: null,
    cardFlight: null,
    cardExit: null,
    dustBurst: null,
    paperShatter: null,
    conduitArcs: [],
    shieldRipple: null,
    shieldFortify: null,
    playerHqHit: null,
    statuePulse: null,
    minionLunge: null,
    minionHit: null,
    ongoingPulse: null,
    floatingNumbers: [],
    hitstopNonce: 0,
    hitstopDurationMs: 0,
  };
}

export interface ChoreographyBeat {
  id: string;
  kind: ChoreographyBeatKind;
  durationMs: number;
  impactRatio: number;
  hitstopMs?: number;
  cameraHint?: CameraPresetId;
  statueTargets?: StatKey[];
  /** Executed immediately when beat begins */
  onStart?: (ctx: BeatRuntimeContext) => void;
  /** Executed at impactRatio (mutates presentedState & fires impact VFX/audio) */
  onImpact?: (ctx: BeatRuntimeContext) => void;
  /** Patch presentedState at impactRatio */
  applyToPresented?: (prev: GameState, truth: GameState) => GameState;
}

export interface BeatTimingSnapshot {
  durationMs: number;
  impactRatio: number;
  speed: SequencerSpeed;
}

export interface BeatRuntimeContext {
  updateChoreography: (updater: (prev: SceneChoreographyState) => SceneChoreographyState) => void;
  emitFloatingNumber: (
    pos: [number, number, number],
    text: string,
    tone: FloatingNumberTone,
  ) => void;
  emitConduit: (
    from: [number, number, number],
    to: [number, number, number],
    colorA: string,
    colorB: string,
    durationMs: number,
    style: ConduitStyle,
  ) => void;
  triggerShake: (amp: number, durationMs: number, fovPunchDeg?: number) => void;
  triggerHitstop: (ms: number) => void;
  fireApCommitFlash: (tab: APChartTab, cardId?: CardId) => void;
  /** Returns the active beat's exact speed-scaled durationMs & impactRatio for 1-frame AV sync */
  getBeatTiming: () => BeatTimingSnapshot;
}
