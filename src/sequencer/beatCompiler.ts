import type {
  CardId,
  GameEvent,
  GameState,
  LanguageMode,
  MinionInstance,
  OngoingInstance,
  StatKey,
} from '../engine/types';
import { CARD_CATALOG } from '../engine/cards';
import { audioDirector } from '../audio/AudioDirector';
import {
  ANCHOR_POSITIONS,
  STATUE_LAYOUT,
  getEnemySlotPos,
  getPlayerOngoingPos,
  getPlayerSlotPos,
  getStatueCameraPreset,
  resolveEntityWorldPos,
} from '../scene/spatialAnchors';
import type { CardFlightStyle, ChoreographyBeat } from './types';

/**
 * V3.4 Three Solemn Archival Conduit Tones (P0-2: Zero neon / mobile-magic hues!)
 * - Crimson Ink: crisis damage, attacks, HQ->statue drain, Trinity shock
 * - Matte Antique Gold: fiscal/domestic buffs, shields, Enemy HQ suppression
 * - Prussian Steel Blue: liquidity, 5 INTL comparator cards, orderly unchaining
 */
const CONDUIT_CRIMSON: readonly [string, string] = ['#8E1E1A', '#4A0D0B'];
const CONDUIT_GOLD: readonly [string, string] = ['#B59352', '#6B5329'];
const CONDUIT_PRUSSIAN: readonly [string, string] = ['#2B5878', '#19354B'];

const SHOCK_POLICY_IDS = new Set<string>([
  'ar1_rodrigazo_adjust',
  'ar1_plan_bonex',
  'ar2_pesification_shock',
]);

function isIntlCardId(cardId: CardId | undefined): boolean {
  if (!cardId || cardId === 'ar2_corralito_gate') return false;
  const def = CARD_CATALOG[cardId];
  return Boolean(def?.origin?.startsWith('intl_'));
}

function isPierceCardId(cardId: CardId | undefined): boolean {
  if (!cardId || cardId === 'ar2_corralito_gate') return false;
  return Boolean(CARD_CATALOG[cardId]?.pierceTaunt);
}

/** Dignified localized 3D floating delta labels (P0-3: zero raw "+10 SHIELD" / "-6 P" / "HQ -9") */
function formatStatDelta(stat: StatKey, amt: number, lang: LanguageMode): string {
  const sign = amt > 0 ? `+${amt}` : `${amt}`;
  if (lang === 'en') {
    const label = stat === 'CT' ? 'Inflation' : stat === 'FS' ? 'Stability' : 'Output';
    return `${label} ${sign}`;
  }
  const label = stat === 'CT' ? '通胀控制' : stat === 'FS' ? '金融稳定' : '实体产出';
  return `${label} ${sign}`;
}

function formatCrisisDelta(amt: number, lang: LanguageMode): string {
  const sign = amt > 0 ? `+${amt}` : `${amt}`;
  return lang === 'en' ? `Crisis ${sign}` : `危机压力 ${sign}`;
}

function formatShieldDelta(amt: number, blocked: boolean, lang: LanguageMode): string {
  if (blocked) {
    return lang === 'en' ? `Blocked -${amt}` : `格挡 -${amt}`;
  }
  return lang === 'en' ? `Shield +${amt}` : `护盾 +${amt}`;
}

function formatHqHit(amt: number, lang: LanguageMode): string {
  return lang === 'en' ? `Central Bank -${amt}` : `央行承压 -${amt}`;
}

function formatMinionDmg(amt: number, lang: LanguageMode): string {
  return lang === 'en' ? `Damage -${amt}` : `削弱 -${amt}`;
}

function shallowCloneState(s: GameState): GameState {
  return {
    ...s,
    stats: { ...s.stats },
    boss: { ...s.boss },
    trinity: { ...s.trinity },
    hand: [...s.hand],
    playerMinions: s.playerMinions.map((m) => ({ ...m })),
    enemyMinions: s.enemyMinions.map((m) => ({ ...m })),
    playerOngoing: s.playerOngoing.map((o) => ({ ...o })),
    enemyOngoing: s.enemyOngoing.map((o) => ({ ...o })),
  };
}

function patchStat(prev: GameState, stat: StatKey, delta: number): GameState {
  const next = shallowCloneState(prev);
  next.stats[stat] = Math.min(100, prev.stats[stat] + delta);
  return next;
}

function patchBossPower(prev: GameState, delta: number): GameState {
  const next = shallowCloneState(prev);
  next.boss.power = Math.max(0, prev.boss.power + delta);
  return next;
}

function upsertMinionFromTruth(
  prev: GameState,
  truth: GameState,
  side: 'player' | 'enemy',
  instanceId?: string,
  cardId?: string,
): GameState {
  const next = shallowCloneState(prev);
  const srcList: MinionInstance[] =
    side === 'player' ? truth.playerMinions : truth.enemyMinions;
  const dstList: MinionInstance[] =
    side === 'player' ? next.playerMinions : next.enemyMinions;

  const found =
    (instanceId ? srcList.find((m) => m.instanceId === instanceId) : undefined) ??
    (cardId
      ? srcList.find(
          (m) => m.cardId === cardId && !dstList.some((d) => d.instanceId === m.instanceId),
        )
      : undefined);

  if (found) {
    const existingIdx = dstList.findIndex((m) => m.instanceId === found.instanceId);
    if (existingIdx >= 0) {
      dstList[existingIdx] = { ...found };
    } else {
      dstList.push({ ...found });
    }
  }
  return next;
}

function patchMinionHp(
  prev: GameState,
  side: 'player' | 'enemy',
  instanceId: string | undefined,
  deltaHp: number,
): GameState {
  if (!instanceId) return prev;
  const next = shallowCloneState(prev);
  const list = side === 'player' ? next.playerMinions : next.enemyMinions;
  const idx = list.findIndex((m) => m.instanceId === instanceId);
  if (idx >= 0) {
    list[idx] = { ...list[idx], hp: Math.max(0, list[idx].hp + deltaHp) };
  }
  return next;
}

function removeMinion(
  prev: GameState,
  side: 'player' | 'enemy',
  instanceId: string | undefined,
): GameState {
  if (!instanceId) return prev;
  const next = shallowCloneState(prev);
  if (side === 'player') {
    next.playerMinions = next.playerMinions.filter((m) => m.instanceId !== instanceId);
  } else {
    next.enemyMinions = next.enemyMinions.filter((m) => m.instanceId !== instanceId);
  }
  return next;
}

function upsertOngoingFromTruth(
  prev: GameState,
  truth: GameState,
  instanceId?: string,
  cardId?: string,
): GameState {
  const next = shallowCloneState(prev);
  const found: OngoingInstance | undefined =
    (instanceId ? truth.playerOngoing.find((o) => o.instanceId === instanceId) : undefined) ??
    (cardId ? truth.playerOngoing.find((o) => o.cardId === cardId) : undefined);

  if (found) {
    const idx = next.playerOngoing.findIndex((o) => o.instanceId === found.instanceId);
    if (idx >= 0) next.playerOngoing[idx] = { ...found };
    else next.playerOngoing.push({ ...found });
  }
  return next;
}

function removeOngoing(prev: GameState, instanceId?: string): GameState {
  if (!instanceId) return prev;
  const next = shallowCloneState(prev);
  next.playerOngoing = next.playerOngoing.filter((o) => o.instanceId !== instanceId);
  return next;
}

function groupEventsByCausality(events: GameEvent[]): GameEvent[][] {
  const groups: GameEvent[][] = [];
  let currentGroup: GameEvent[] = [];
  let currentGroupId: number | undefined;

  for (const ev of events) {
    if (ev.groupId !== undefined && ev.groupId === currentGroupId && currentGroup.length > 0) {
      currentGroup.push(ev);
    } else {
      if (currentGroup.length > 0) groups.push(currentGroup);
      currentGroup = [ev];
      currentGroupId = ev.groupId;
    }
  }
  if (currentGroup.length > 0) groups.push(currentGroup);
  return groups;
}

export interface CompileSequenceResult {
  beats: ChoreographyBeat[];
  initialPresented: GameState;
  isTurnSequence: boolean;
  hasTurnStarted: boolean;
}

/**
 * V3.4 KARDS x Inscryption Causality Beat Compiler:
 * - P0-1: Passes exact sequencer timing into flight/stamp triggers (single synchronized impact!)
 * - P0-2: Matte paper/ink/brass VFX & 3 solemn conduit tones (Crimson Ink / Antique Gold / Prussian Blue)
 * - P0-3: Vertical shred/ash & wax-fracture exits + dignified Chinese/English floating deltas
 * - P1: Four distinct physical grammars (POLICY / UNIT / REGIME / ENEMY)
 * - P2: Four rule-turning high-contrast moments (Shock Slam, Regime Lock/Unchain, Curse Exile, INTL Prussian Blue)
 * - Req #12: Dynamic 1 / 2 / 3-Statue subset camera framing across all 7 non-empty subsets
 */
export function compileChoreographyBeats(
  preState: GameState,
  truthState: GameState,
  newEvents: GameEvent[],
  lastHandOrigin: [number, number, number],
  reducedMotion = false,
  lang: LanguageMode = 'bilingual',
): CompileSequenceResult {
  const beats: ChoreographyBeat[] = [];
  let beatCounter = 0;
  const nextId = (prefix: string) => `${prefix}_${++beatCounter}`;

  const isTurnSequence = newEvents.some(
    (e) =>
      e.phase === 'enemy_minion_attack' ||
      e.phase === 'boss_attack' ||
      e.phase === 'player_ongoing_tick' ||
      e.phase === 'turn_start' ||
      e.type === 'TURN_STARTED',
  );
  const hasTurnStarted = newEvents.some((e) => e.type === 'TURN_STARTED');

  const initialPresented = shallowCloneState(preState);
  const playedEv = newEvents.find((e) => e.type === 'CARD_PLAYED');
  if (playedEv?.cardId) {
    const idx = initialPresented.hand.findIndex(
      (c) => c.cardId === playedEv.cardId && !truthState.hand.some((t) => t.uid === c.uid),
    );
    if (idx >= 0) {
      initialPresented.hand.splice(idx, 1);
    }
  }
  if (isTurnSequence && !playedEv) {
    initialPresented.hand = [];
  }

  const simStateForPos = shallowCloneState(preState);
  const resolvePos = (ref: GameEvent['source']): [number, number, number] => {
    if (!ref) return ANCHOR_POSITIONS.centerPolicyCast;
    if (ref.kind === 'enemy_minion' && ref.slotIndex !== undefined) {
      return getEnemySlotPos(ref.slotIndex, 0.16);
    }
    if (ref.kind === 'player_minion' && ref.slotIndex !== undefined) {
      return getPlayerSlotPos(ref.slotIndex, 0.16);
    }
    if (ref.kind === 'player_ongoing' && ref.slotIndex !== undefined) {
      return getPlayerOngoingPos(ref.slotIndex, 0.16);
    }
    const inSim = resolveEntityWorldPos(ref, simStateForPos, lastHandOrigin);
    if (ref.instanceId) {
      if (ref.kind === 'enemy_minion') {
        const m =
          simStateForPos.enemyMinions.find((x) => x.instanceId === ref.instanceId) ??
          truthState.enemyMinions.find((x) => x.instanceId === ref.instanceId);
        if (m) return getEnemySlotPos(m.slotIndex, 0.16);
      } else if (ref.kind === 'player_minion') {
        const m =
          simStateForPos.playerMinions.find((x) => x.instanceId === ref.instanceId) ??
          truthState.playerMinions.find((x) => x.instanceId === ref.instanceId);
        if (m) return getPlayerSlotPos(m.slotIndex, 0.16);
      } else if (ref.kind === 'player_ongoing') {
        const o =
          simStateForPos.playerOngoing.find((x) => x.instanceId === ref.instanceId) ??
          truthState.playerOngoing.find((x) => x.instanceId === ref.instanceId);
        if (o) return getPlayerOngoingPos(o.slotIndex, 0.16);
      }
    }
    return inSim;
  };

  const groups = groupEventsByCausality(newEvents);

  for (const group of groups) {
    const hasCardPlayed = group.some((e) => e.type === 'CARD_PLAYED');
    const hasEnemyAttack = group.some(
      (e) => e.type === 'ENEMY_MINION_ATTACK' || e.type === 'BOSS_ATTACK',
    );
    const hasOngoingTick = group.some(
      (e) => e.type === 'ONGOING_TRIGGERED' || e.type === 'MINION_TRIGGERED',
    );
    const hasTrinityEsc = group.some(
      (e) =>
        e.type === 'TRINITY_WARN_PULSE' ||
        e.type === 'TRINITY_CRACK_SHOCK' ||
        e.type === 'TRINITY_SHATTER',
    );
    const hasEnemyDrop = group.some((e) => e.type === 'ENEMY_CARD_DROP_IN');
    const hasOutcome = group.some((e) => e.type === 'OUTCOME_REACHED');

    // =========================================================================
    // SEQUENCE B: PLAYER CARD PLAY — 4 PHYSICAL GRAMMARS + 4 RULE-TURNING MOMENTS
    // =========================================================================
    if (hasCardPlayed) {
      const cardEv = group.find((e) => e.type === 'CARD_PLAYED')!;
      const cardId = cardEv.cardId!;
      const cardDef = cardId !== 'ar2_corralito_gate' ? CARD_CATALOG[cardId] : undefined;
      const isIntl = isIntlCardId(cardId);
      const isShock = SHOCK_POLICY_IDS.has(cardId);
      const isPierce = isPierceCardId(cardId);
      const isCursePurgePlay = cardDef?.category === 'curse';

      const summonEv = group.find(
        (e) => e.type === 'MINION_SUMMONED' && e.target?.kind === 'player_minion',
      );
      const installEv = group.find((e) => e.type === 'REGIME_INSTALLED');
      const removedRegimes = group.filter((e) => e.type === 'REGIME_REMOVED');
      const purgedCurses = group.filter(
        (e) => e.type === 'CURSE_PURGED' || e.type === 'CURSE_EXHAUSTED',
      );
      const apCommitEv = group.find((e) => e.type === 'AP_MODEL_COMMITTED');

      const isUnit = Boolean(summonEv);
      const isRegime = Boolean(installEv);
      const positiveConduit = isIntl ? CONDUIT_PRUSSIAN : CONDUIT_GOLD;

      let destPos: [number, number, number] = ANCHOR_POSITIONS.centerPolicyCast;
      if (summonEv) {
        destPos = resolvePos(summonEv.target);
      } else if (installEv) {
        destPos = resolvePos(installEv.target);
      }

      // 1) Old Regime Replacement / Unchaining (P0-3 & P2-2: Pesification violent snap vs Chile Float orderly retract)
      for (const rem of removedRegimes) {
        const remPos = resolvePos(rem.target);
        const isViolentUnchain = cardId === 'ar2_pesification_shock';
        const isOrderlyRetract = cardId === 'intl_chile_float';
        const exitMode = isViolentUnchain
          ? 'violent_unchain'
          : isOrderlyRetract
            ? 'orderly_retract'
            : 'wax_fracture';
        const linkTone = isOrderlyRetract
          ? CONDUIT_PRUSSIAN
          : isViolentUnchain
            ? CONDUIT_CRIMSON
            : CONDUIT_GOLD;

        beats.push({
          id: nextId('regime_replace'),
          kind: 'CARD_TO_CARD_LINK',
          durationMs: isViolentUnchain ? 380 : 300,
          impactRatio: 0.52,
          hitstopMs: isViolentUnchain ? 65 : 0,
          cameraHint: 'action_demo',
          onStart: (ctx) => {
            ctx.emitConduit(lastHandOrigin, remPos, linkTone[0], linkTone[1], 280, 'card_link');
          },
          onImpact: (ctx) => {
            if (isOrderlyRetract) {
              audioDirector.playFlipClick();
            } else {
              audioDirector.playWaxCrack();
            }
            if (isViolentUnchain) {
              ctx.triggerHitstop(65);
              ctx.triggerShake(0.15, 165, 1.4);
            }
            ctx.updateChoreography((p) => ({
              ...p,
              cardExit: {
                nonce: (p.cardExit?.nonce ?? 0) + 1,
                pos: remPos,
                cardId: rem.cardId,
                mode: exitMode,
                isIntl: isOrderlyRetract,
              },
              paperShatter: isViolentUnchain
                ? { nonce: (p.paperShatter?.nonce ?? 0) + 1, pos: remPos, metallic: true }
                : p.paperShatter,
              dustBurst: {
                nonce: (p.dustBurst?.nonce ?? 0) + 1,
                pos: remPos,
                mode: isOrderlyRetract
                  ? 'prussian_ink'
                  : isViolentUnchain
                    ? 'crimson_ink'
                    : 'ash',
                dark: !isOrderlyRetract,
              },
            }));
          },
          applyToPresented: (prev) => removeOngoing(prev, rem.targetId),
        });
      }

      // 2) Manual Curse Purge play -> direct 0.4s vertical shred-ash exit instead of wood stamp
      if (isCursePurgePlay) {
        beats.push({
          id: nextId('curse_manual_purge'),
          kind: 'CURSE_EXILE',
          durationMs: 420,
          impactRatio: 0.45,
          cameraHint: 'action_demo',
          onStart: (ctx) => {
            const timing = ctx.getBeatTiming();
            audioDirector.playCardDeploy();
            ctx.updateChoreography((p) => ({
              ...p,
              cardFlight: {
                nonce: (p.cardFlight?.nonce ?? 0) + 1,
                cardId,
                fromPos: lastHandOrigin,
                toPos: ANCHOR_POSITIONS.centerPolicyCast,
                durationMs: Math.round(timing.durationMs * 0.52),
                impactRatio: 0.85,
                speed: timing.speed,
                flightStyle: 'policy',
              },
            }));
          },
          onImpact: (ctx) => {
            audioDirector.playWaxCrack();
            ctx.triggerShake(0.05, 85);
            ctx.updateChoreography((p) => ({
              ...p,
              cardExit: {
                nonce: (p.cardExit?.nonce ?? 0) + 1,
                pos: ANCHOR_POSITIONS.centerPolicyCast,
                cardId,
                mode: 'shred_curse',
              },
              dustBurst: {
                nonce: (p.dustBurst?.nonce ?? 0) + 1,
                pos: ANCHOR_POSITIONS.centerPolicyCast,
                mode: 'ash',
                dark: true,
              },
            }));
          },
          applyToPresented: (prev, truth) => {
            const next = shallowCloneState(prev);
            next.policyPlaysLeft = truth.policyPlaysLeft;
            next.hand = [...truth.hand];
            return next;
          },
        });
      } else {
        // 3) Main Card Play using strict KARDS x Inscryption Physical Grammar:
        //    - SHOCK: ambient dip -> hover tension -> direct heavy tabletop slam (skip stamp, 75ms hitstop + FOV pulse + crimson ink wave)
        //    - UNIT: low heavy damped slide (easeOutQuart) -> landing thud (skip wood stamp!)
        //    - REGIME: flat tabletop slide into right slot -> latch click + wax seal + single thin thread to Trinity
        //    - POLICY: center 0.25s display -> drop -> single synchronized wood stamp -> matte paper dust (pierceTaunt uses high arched trajectory)
        const flightStyle: CardFlightStyle = isShock
          ? 'shock'
          : isUnit
            ? 'unit'
            : isRegime
              ? 'regime'
              : isPierce
                ? 'pierce'
                : 'policy';
        const useWoodStamp = !isShock && !isUnit;
        const baseDuration = isShock ? 620 : isUnit ? 420 : isRegime ? 480 : 520;
        const impactRatio = isShock ? 0.62 : isUnit ? 0.54 : 0.56;

        beats.push({
          id: nextId('play_card'),
          kind: 'PLAYER_CARD_CAST',
          durationMs: baseDuration,
          impactRatio,
          hitstopMs: isShock ? 75 : isUnit ? 25 : 42,
          cameraHint: 'action_demo',
          onStart: (ctx) => {
            const timing = ctx.getBeatTiming();
            audioDirector.playCardDeploy();
            audioDirector.playCardTheme(cardId);
            ctx.updateChoreography((p) => ({
              ...p,
              shockDimNonce: isShock ? p.shockDimNonce + 1 : p.shockDimNonce,
              cardFlight: {
                nonce: (p.cardFlight?.nonce ?? 0) + 1,
                cardId,
                fromPos: lastHandOrigin,
                toPos: destPos,
                dwellMs: isShock ? 240 : isUnit ? 40 : isRegime ? 80 : 220,
                durationMs: timing.durationMs,
                impactRatio: timing.impactRatio,
                speed: timing.speed,
                flightStyle,
                isIntl,
              },
              stampTrigger: useWoodStamp
                ? {
                    nonce: (p.stampTrigger?.nonce ?? 0) + 1,
                    targetPos: [destPos[0], 0.08, destPos[2]],
                    durationMs: timing.durationMs,
                    impactRatio: timing.impactRatio,
                    speed: timing.speed,
                    isIntl,
                  }
                : null,
            }));
          },
          onImpact: (ctx) => {
            if (isShock) {
              // P2-1 Shock Slam: 75ms hitstop + FOV pulse + dark crimson ink wave
              ctx.triggerHitstop(75);
              ctx.triggerShake(0.18, 210, 1.9);
              audioDirector.playStampSlam();
              audioDirector.playDangerPulse();
              ctx.updateChoreography((p) => ({
                ...p,
                dustBurst: {
                  nonce: (p.dustBurst?.nonce ?? 0) + 1,
                  pos: [destPos[0], 0.1, destPos[2]],
                  mode: 'crimson_ink',
                  dark: true,
                  inkWave: true,
                },
              }));
            } else if (isUnit) {
              // P1 UNIT: KARDS heavy damped thud, zero wood stamp
              ctx.triggerHitstop(25);
              ctx.triggerShake(0.055, 85);
              audioDirector.playFlipClick();
              ctx.updateChoreography((p) => ({
                ...p,
                dustBurst: {
                  nonce: (p.dustBurst?.nonce ?? 0) + 1,
                  pos: [destPos[0], 0.08, destPos[2]],
                  mode: isIntl ? 'prussian_ink' : 'paper_dust',
                },
              }));
              // Passive/shield unit thin bronze anchor thread to guarded statue
              const guardStat = cardDef?.minionSpec?.guardStat;
              if (guardStat) {
                ctx.emitConduit(
                  destPos,
                  STATUE_LAYOUT[guardStat].anchorPos,
                  positiveConduit[0],
                  positiveConduit[1],
                  340,
                  'card_link',
                );
              }
            } else if (isRegime) {
              // P1 REGIME: crisp latch + wax seal + single thin thread to foreground Trinity plaque
              ctx.triggerHitstop(38);
              ctx.triggerShake(cardId === 'ar2_currency_board' ? 0.1 : 0.07, 110);
              audioDirector.playStampSlam();
              audioDirector.playGoldClink();
              ctx.updateChoreography((p) => ({
                ...p,
                trinityPulseNonce: p.trinityPulseNonce + 1,
                dustBurst: {
                  nonce: (p.dustBurst?.nonce ?? 0) + 1,
                  pos: [destPos[0], 0.09, destPos[2]],
                  mode: isIntl ? 'prussian_ink' : 'paper_dust',
                },
              }));
              ctx.emitConduit(
                destPos,
                ANCHOR_POSITIONS.trinityBeam,
                positiveConduit[0],
                positiveConduit[1],
                420,
                'card_link',
              );
            } else {
              // P1 POLICY: synchronized single stamp impact + matte paper dust
              ctx.triggerHitstop(42);
              ctx.triggerShake(0.075, 105);
              audioDirector.playStampSlam();
              ctx.updateChoreography((p) => ({
                ...p,
                dustBurst: {
                  nonce: (p.dustBurst?.nonce ?? 0) + 1,
                  pos: [destPos[0], 0.1, destPos[2]],
                  mode: isIntl ? 'prussian_ink' : 'paper_dust',
                },
              }));
            }

            if (apCommitEv?.apChartTab) {
              ctx.fireApCommitFlash(apCommitEv.apChartTab, cardId);
            }
          },
          applyToPresented: (prev, truth) => {
            let next = shallowCloneState(prev);
            next.minionPlaysLeft = truth.minionPlaysLeft;
            next.policyPlaysLeft = truth.policyPlaysLeft;
            next.trinity = { ...truth.trinity };
            if (apCommitEv) {
              next.macro = { ...truth.macro, tAccount: { ...truth.macro.tAccount } };
            }
            if (summonEv) {
              next = upsertMinionFromTruth(
                next,
                truth,
                'player',
                summonEv.targetId,
                summonEv.cardId,
              );
            }
            if (installEv) {
              next = upsertOngoingFromTruth(next, truth, installEv.targetId, installEv.cardId);
            }
            return next;
          },
        });
      }

      // 4) Mass / Card-Induced Curse Shred & Ash Exile (P0-3 & P2-3: Plan Bonex / Brazil URV)
      if (!isCursePurgePlay && purgedCurses.length > 0) {
        purgedCurses.forEach((pEv, idx) => {
          const offsetX = (idx - (purgedCurses.length - 1) / 2) * 1.1;
          const exitPos: [number, number, number] = [
            ANCHOR_POSITIONS.centerPolicyCast[0] + offsetX,
            0.35,
            ANCHOR_POSITIONS.centerPolicyCast[2] + 0.55,
          ];
          beats.push({
            id: nextId(`curse_exile_${idx}`),
            kind: 'CURSE_EXILE',
            durationMs: 360,
            impactRatio: 0.42,
            cameraHint: 'action_demo',
            onStart: (ctx) => {
              ctx.emitConduit(
                destPos,
                exitPos,
                positiveConduit[0],
                positiveConduit[1],
                260,
                'card_link',
              );
            },
            onImpact: (ctx) => {
              // Ascending audio cue across multi-exile chains
              if (idx === 0) audioDirector.playWaxCrack();
              else if (idx === 1) audioDirector.playFlipClick();
              else audioDirector.playGoldClink();
              ctx.updateChoreography((p) => ({
                ...p,
                cardExit: {
                  nonce: (p.cardExit?.nonce ?? 0) + 1,
                  pos: exitPos,
                  cardId: pEv.cardId,
                  mode: 'shred_curse',
                  isIntl,
                },
                dustBurst: {
                  nonce: (p.dustBurst?.nonce ?? 0) + 1,
                  pos: exitPos,
                  mode: 'ash',
                  dark: true,
                },
              }));
            },
            applyToPresented: (prev, truth) => {
              const next = shallowCloneState(prev);
              next.hand = [...truth.hand];
              return next;
            },
          });
        });
      }

      // 5) Shield fortifies inside card play (matte brass heraldic guard frame!)
      const fortifies = group.filter((e) => e.type === 'SHIELD_FORTIFIED');
      for (const fEv of fortifies) {
        const shieldPos = resolvePos(fEv.target);
        const amt = fEv.amount ?? 0;
        beats.push({
          id: nextId('shield_fortify'),
          kind: 'SHIELD_FORTIFY',
          durationMs: 320,
          impactRatio: 0.48,
          cameraHint: 'action_demo',
          onStart: (ctx) => {
            ctx.emitConduit(
              destPos,
              shieldPos,
              positiveConduit[0],
              positiveConduit[1],
              280,
              'card_link',
            );
          },
          onImpact: (ctx) => {
            audioDirector.playGoldClink();
            ctx.updateChoreography((p) => ({
              ...p,
              shieldFortify: {
                nonce: (p.shieldFortify?.nonce ?? 0) + 1,
                pos: shieldPos,
                amount: amt,
              },
            }));
            ctx.emitFloatingNumber(
              [shieldPos[0], shieldPos[1] + 0.85, shieldPos[2]],
              formatShieldDelta(amt, false, lang),
              isIntl ? 'intl' : 'shield',
            );
          },
          applyToPresented: (prev) => patchMinionHp(prev, 'player', fEv.targetId, amt),
        });
      }

      // 6) Enemy minion damage & kills inside card play
      const damagedEnemies = group.filter(
        (e) => e.type === 'MINION_DAMAGED' && e.target?.kind === 'enemy_minion',
      );
      const killedSet = new Set(
        group.filter((e) => e.type === 'MINION_KILLED').map((e) => e.targetId ?? ''),
      );
      for (const dmgEv of damagedEnemies) {
        const targetPos = resolvePos(dmgEv.target);
        const amt = dmgEv.amount ?? 0;
        const isKilled = Boolean(dmgEv.targetId && killedSet.has(dmgEv.targetId));
        beats.push({
          id: nextId('clash_enemy'),
          kind: 'MINION_CLASH',
          durationMs: isKilled ? 440 : 320,
          impactRatio: 0.42,
          hitstopMs: 50,
          cameraHint: 'action_demo',
          onStart: (ctx) => {
            ctx.emitConduit(
              destPos,
              targetPos,
              positiveConduit[0],
              positiveConduit[1],
              260,
              'attack_beam',
            );
          },
          onImpact: (ctx) => {
            ctx.triggerHitstop(50);
            ctx.triggerShake(isKilled ? 0.11 : 0.08, isKilled ? 135 : 105);
            if (isKilled) {
              audioDirector.playWaxCrack();
            } else {
              audioDirector.playCardDeploy();
            }
            ctx.updateChoreography((p) => ({
              ...p,
              minionHit: dmgEv.targetId
                ? { nonce: (p.minionHit?.nonce ?? 0) + 1, instanceId: dmgEv.targetId, damage: amt }
                : p.minionHit,
              paperShatter: isKilled
                ? { nonce: (p.paperShatter?.nonce ?? 0) + 1, pos: targetPos, burning: true }
                : p.paperShatter,
            }));
            ctx.emitFloatingNumber(
              [targetPos[0], targetPos[1] + 0.9, targetPos[2]],
              formatMinionDmg(amt, lang),
              'damage',
            );
          },
          applyToPresented: (prev) =>
            isKilled
              ? removeMinion(prev, 'enemy', dmgEv.targetId)
              : patchMinionHp(prev, 'enemy', dmgEv.targetId, -amt),
        });
      }

      // 7) Boss damage surge beam to Enemy HQ (matte gold OR Prussian blue for INTL!)
      const bossDmgs = group.filter((e) => e.type === 'BOSS_DAMAGED');
      for (const bdEv of bossDmgs) {
        const srcPos =
          bdEv.detail === 'minion_kill_bonus' && bdEv.source
            ? resolvePos(bdEv.source)
            : destPos;
        const amt = bdEv.amount ?? 0;
        if (amt <= 0) continue;
        beats.push({
          id: nextId('boss_surge'),
          kind: 'CARD_TO_CARD_LINK',
          durationMs: 360,
          impactRatio: 0.52,
          cameraHint: 'action_demo',
          onStart: (ctx) => {
            ctx.emitConduit(
              srcPos,
              ANCHOR_POSITIONS.enemyHqBeam,
              positiveConduit[0],
              positiveConduit[1],
              320,
              'golden_surge',
            );
          },
          onImpact: (ctx) => {
            audioDirector.playFlipClick();
            ctx.triggerShake(0.085, 105);
            ctx.updateChoreography((p) => ({
              ...p,
              bossDamageNonce: p.bossDamageNonce + 1,
              dustBurst: {
                nonce: (p.dustBurst?.nonce ?? 0) + 1,
                pos: ANCHOR_POSITIONS.enemyHqBeam,
                mode: isIntl ? 'prussian_ink' : 'paper_dust',
              },
            }));
            ctx.emitFloatingNumber(
              [ANCHOR_POSITIONS.enemyHq[0], 1.15, ANCHOR_POSITIONS.enemyHq[2]],
              formatCrisisDelta(-amt, lang),
              isIntl ? 'intl' : 'boss_down',
            );
          },
          applyToPresented: (prev) => patchBossPower(prev, -amt),
        });
      }

      // 8) Boss power up from card side-effect
      const bossUps = group.filter((e) => e.type === 'BOSS_POWER_UP');
      for (const buEv of bossUps) {
        const amt = buEv.amount ?? 0;
        if (amt <= 0) continue;
        beats.push({
          id: nextId('boss_up'),
          kind: 'CARD_TO_CARD_LINK',
          durationMs: 280,
          impactRatio: 0.5,
          cameraHint: 'action_demo',
          onStart: (ctx) => {
            ctx.emitConduit(
              destPos,
              ANCHOR_POSITIONS.enemyHqBeam,
              CONDUIT_CRIMSON[0],
              CONDUIT_CRIMSON[1],
              260,
              'attack_beam',
            );
          },
          onImpact: (ctx) => {
            audioDirector.playFlipClick();
            ctx.emitFloatingNumber(
              [ANCHOR_POSITIONS.enemyHq[0], 1.15, ANCHOR_POSITIONS.enemyHq[2]],
              formatCrisisDelta(amt, lang),
              'boss_up',
            );
          },
          applyToPresented: (prev) => patchBossPower(prev, amt),
        });
      }

      // 9) Stat changes -> Dynamic 1 / 2 / 3-Statue Close-Up across ALL 7 subsets (Req #12!)
      const statChanges = group.filter((e) => e.type === 'STAT_CHANGE' && e.stat && e.amount);
      if (statChanges.length > 0) {
        const cueStats = statChanges
          .filter((e) => e.cameraCue === 'statue_closeup' && e.stat)
          .map((e) => e.stat!);
        const allAffectedStats = Array.from(new Set(statChanges.map((e) => e.stat!)));
        // Whenever a card triggers statue close-up (or changes >= 2 statues), frame the EXACT affected 1/2/3-statue subset!
        const wantsCloseup = !reducedMotion && (cueStats.length > 0 || allAffectedStats.length >= 2);
        const focusStats = cueStats.length > 0 ? allAffectedStats : allAffectedStats;
        const camPreset = wantsCloseup ? getStatueCameraPreset(focusStats) : 'action_demo';

        beats.push({
          id: nextId('card_stats'),
          kind: wantsCloseup ? 'STATUE_REACT' : 'CARD_TO_CARD_LINK',
          durationMs: wantsCloseup ? 760 : 320,
          impactRatio: 0.44,
          cameraHint: camPreset,
          statueTargets: focusStats,
          onStart: (ctx) => {
            for (const sc of statChanges) {
              const s = sc.stat!;
              const isLoss = (sc.amount ?? 0) < 0;
              const tone = isLoss ? CONDUIT_CRIMSON : positiveConduit;
              ctx.emitConduit(
                destPos,
                STATUE_LAYOUT[s].anchorPos,
                tone[0],
                tone[1],
                wantsCloseup ? 360 : 260,
                isLoss ? 'hq_conduit' : 'card_link',
              );
            }
          },
          onImpact: (ctx) => {
            audioDirector.playFlipClick();
            for (const sc of statChanges) {
              const s = sc.stat!;
              const amt = sc.amount ?? 0;
              if (s === 'FS' && amt < 0) audioDirector.playGoldClink();
              ctx.updateChoreography((p) => ({
                ...p,
                statuePulse: {
                  nonce: (p.statuePulse?.nonce ?? 0) + 1,
                  stat: s,
                  delta: amt,
                  afterValue: truthState.stats[s],
                },
              }));
              ctx.emitFloatingNumber(
                STATUE_LAYOUT[s].floatPos,
                formatStatDelta(s, amt, lang),
                amt < 0 ? 'stat_loss' : isIntl ? 'intl' : 'stat_gain',
              );
            }
          },
          applyToPresented: (prev) => {
            let next = prev;
            for (const sc of statChanges) {
              next = patchStat(next, sc.stat!, sc.amount ?? 0);
            }
            return next;
          },
        });
      }

      // 10) Curse injected inside card play
      const curses = group.filter((e) => e.type === 'CURSE_INJECTED');
      for (const cEv of curses) {
        const dest = (cEv.detail as 'hand' | 'draw_top' | 'discard') ?? 'hand';
        const targetPos =
          dest === 'hand'
            ? ANCHOR_POSITIONS.defaultHandOrigin
            : ANCHOR_POSITIONS.deckDiscardCorner;
        beats.push({
          id: nextId('curse_fling'),
          kind: 'CURSE_DROP',
          durationMs: 460,
          impactRatio: 0.62,
          cameraHint: 'action_demo',
          onStart: (ctx) => {
            const timing = ctx.getBeatTiming();
            audioDirector.playTheme('mist_whisper');
            ctx.updateChoreography((p) => ({
              ...p,
              bossCurseNonce: p.bossCurseNonce + 1,
              bossCurseFling: {
                nonce: (p.bossCurseFling?.nonce ?? 0) + 1,
                cardId: cEv.cardId ?? 'curse_black_fx',
                targetPos,
                dest,
                durationMs: timing.durationMs,
              },
            }));
          },
          onImpact: (ctx) => {
            audioDirector.playWaxCrack();
            ctx.triggerShake(0.06, 90);
          },
          applyToPresented: (prev, truth) => {
            const next = shallowCloneState(prev);
            next.hand = [...truth.hand];
            return next;
          },
        });
      }

      continue;
    }

    // =========================================================================
    // SEQUENCE D + E: ENEMY / BOSS ATTACK -> SHIELD -> PLAYER HQ -> STATUE CLOSE-UP
    // =========================================================================
    if (hasEnemyAttack) {
      const bossAtk = group.find((e) => e.type === 'BOSS_ATTACK');
      const minionAtk = group.find((e) => e.type === 'ENEMY_MINION_ATTACK');
      const attackerPos = bossAtk
        ? ANCHOR_POSITIONS.enemyHqBeam
        : resolvePos(minionAtk?.source);
      const shieldBlocks = group.filter((e) => e.type === 'SHIELD_BLOCK');
      const killedShieldIds = new Set(
        group
          .filter((e) => e.type === 'MINION_KILLED' && e.target?.kind === 'player_minion')
          .map((e) => e.targetId ?? ''),
      );
      const hqHit = group.find((e) => e.type === 'HQ_HIT');
      const transfers = group.filter((e) => e.type === 'HQ_TO_STATUE_TRANSFER');
      const statChanges = group.filter((e) => e.type === 'STAT_CHANGE' && e.stat && e.amount);

      if (shieldBlocks.length > 0) {
        for (let i = 0; i < shieldBlocks.length; i++) {
          const sb = shieldBlocks[i];
          const shieldPos = resolvePos(sb.target);
          const absorbed = sb.absorbedAmount ?? sb.amount ?? 0;
          const isBroken = Boolean(sb.targetId && killedShieldIds.has(sb.targetId));

          beats.push({
            id: nextId('shield_block'),
            kind: 'SHIELD_INTERCEPT',
            durationMs: isBroken ? 400 : 340,
            impactRatio: 0.45,
            hitstopMs: 45,
            cameraHint: 'action_demo',
            onStart: (ctx) => {
              if (i === 0) {
                if (bossAtk) {
                  audioDirector.playDangerPulse();
                  audioDirector.playTheme('mist_whisper');
                  ctx.updateChoreography((p) => ({
                    ...p,
                    bossAttackNonce: p.bossAttackNonce + 1,
                  }));
                } else if (minionAtk?.targetId) {
                  ctx.updateChoreography((p) => ({
                    ...p,
                    minionLunge: {
                      nonce: (p.minionLunge?.nonce ?? 0) + 1,
                      instanceId: minionAtk.targetId!,
                      side: 'enemy',
                      targetPos: shieldPos,
                    },
                  }));
                }
              }
              ctx.emitConduit(
                attackerPos,
                shieldPos,
                CONDUIT_CRIMSON[0],
                CONDUIT_CRIMSON[1],
                280,
                'attack_beam',
              );
            },
            onImpact: (ctx) => {
              ctx.triggerHitstop(45);
              ctx.triggerShake(0.07, 90);
              audioDirector.playGoldClink();
              if (isBroken) audioDirector.playWaxCrack();
              ctx.updateChoreography((p) => ({
                ...p,
                shieldRipple: {
                  nonce: (p.shieldRipple?.nonce ?? 0) + 1,
                  pos: shieldPos,
                  broken: isBroken,
                  blockedAmount: absorbed,
                },
                paperShatter: isBroken
                  ? { nonce: (p.paperShatter?.nonce ?? 0) + 1, pos: shieldPos }
                  : p.paperShatter,
              }));
              ctx.emitFloatingNumber(
                [shieldPos[0], shieldPos[1] + 0.9, shieldPos[2]],
                formatShieldDelta(absorbed, true, lang),
                'shield',
              );
            },
            applyToPresented: (prev) =>
              isBroken
                ? removeMinion(prev, 'player', sb.targetId)
                : patchMinionHp(prev, 'player', sb.targetId, -absorbed),
          });
        }
      }

      if (hqHit) {
        const hitStat: StatKey = hqHit.stat ?? bossAtk?.stat ?? 'FS';
        const hitAmt = hqHit.amount ?? 0;
        const beamStart =
          shieldBlocks.length > 0
            ? resolvePos(shieldBlocks[shieldBlocks.length - 1].target)
            : attackerPos;

        beats.push({
          id: nextId('hq_hit'),
          kind: 'HQ_IMPACT',
          durationMs: 360,
          impactRatio: 0.48,
          hitstopMs: 50,
          cameraHint: 'action_demo',
          onStart: (ctx) => {
            if (shieldBlocks.length === 0) {
              if (bossAtk) {
                audioDirector.playDangerPulse();
                audioDirector.playTheme('mist_whisper');
                ctx.updateChoreography((p) => ({
                  ...p,
                  bossAttackNonce: p.bossAttackNonce + 1,
                }));
              } else if (minionAtk?.targetId) {
                ctx.updateChoreography((p) => ({
                  ...p,
                  minionLunge: {
                    nonce: (p.minionLunge?.nonce ?? 0) + 1,
                    instanceId: minionAtk.targetId!,
                    side: 'enemy',
                    targetPos: ANCHOR_POSITIONS.playerHqBeam,
                  },
                }));
              }
            }
            ctx.emitConduit(
              beamStart,
              ANCHOR_POSITIONS.playerHqBeam,
              CONDUIT_CRIMSON[0],
              CONDUIT_CRIMSON[1],
              300,
              'attack_beam',
            );
          },
          onImpact: (ctx) => {
            ctx.triggerHitstop(50);
            ctx.triggerShake(0.13, 155);
            audioDirector.playStampSlam();
            ctx.updateChoreography((p) => ({
              ...p,
              playerHqHit: {
                nonce: (p.playerHqHit?.nonce ?? 0) + 1,
                amount: hitAmt,
                stat: hitStat,
              },
              dustBurst: {
                nonce: (p.dustBurst?.nonce ?? 0) + 1,
                pos: ANCHOR_POSITIONS.playerHqBeam,
                mode: 'crimson_ink',
                dark: true,
              },
            }));
            ctx.emitFloatingNumber(
              [ANCHOR_POSITIONS.playerHq[0], 0.95, ANCHOR_POSITIONS.playerHq[2]],
              formatHqHit(hitAmt, lang),
              'damage',
            );
          },
        });

        // Causality Conduit from Player HQ -> Left Statue + Exact 1/2/3-Statue Close-Up!
        const affectedStats: StatKey[] =
          transfers.length > 0 ? transfers.map((t) => t.stat ?? hitStat) : [hitStat];
        const statuePreset = reducedMotion ? 'action_demo' : getStatueCameraPreset(affectedStats);

        beats.push({
          id: nextId('hq_to_statue'),
          kind: 'HQ_TO_STATUE_TRANSFER',
          durationMs: reducedMotion ? 480 : 920,
          impactRatio: 0.36,
          cameraHint: statuePreset,
          statueTargets: affectedStats,
          onStart: (ctx) => {
            for (const s of affectedStats) {
              ctx.emitConduit(
                ANCHOR_POSITIONS.playerHqConduitPort,
                STATUE_LAYOUT[s].anchorPos,
                CONDUIT_CRIMSON[0],
                CONDUIT_CRIMSON[1],
                420,
                'hq_conduit',
              );
            }
          },
          onImpact: (ctx) => {
            ctx.triggerShake(0.08, 100);
            audioDirector.playFlipClick();
            for (const sc of statChanges) {
              const s = sc.stat!;
              const amt = sc.amount ?? -hitAmt;
              if (s === 'FS') audioDirector.playGoldClink();
              else if (s === 'CT') audioDirector.playWaxCrack();
              else audioDirector.playDangerPulse();
              ctx.updateChoreography((p) => ({
                ...p,
                statuePulse: {
                  nonce: (p.statuePulse?.nonce ?? 0) + 1,
                  stat: s,
                  delta: amt,
                  afterValue: truthState.stats[s],
                },
              }));
              ctx.emitFloatingNumber(
                STATUE_LAYOUT[s].floatPos,
                formatStatDelta(s, amt, lang),
                'stat_loss',
              );
            }
          },
          applyToPresented: (prev) => {
            let next = prev;
            for (const sc of statChanges) {
              next = patchStat(next, sc.stat!, sc.amount ?? 0);
            }
            return next;
          },
        });
      }
      continue;
    }

    // =========================================================================
    // SEQUENCE G1: ONGOING / AUTO-MINION TURN-END PULSES
    // =========================================================================
    if (hasOngoingTick) {
      const trigEv = group.find(
        (e) => e.type === 'ONGOING_TRIGGERED' || e.type === 'MINION_TRIGGERED',
      )!;
      const srcPos = resolvePos(trigEv.source);
      const isIntl = isIntlCardId(trigEv.cardId);
      const positiveTone = isIntl ? CONDUIT_PRUSSIAN : CONDUIT_GOLD;
      const statChanges = group.filter((e) => e.type === 'STAT_CHANGE' && e.stat && e.amount);
      const bossChanges = group.filter(
        (e) => e.type === 'BOSS_DAMAGED' || e.type === 'BOSS_POWER_UP',
      );
      const selfHeals = group.filter((e) => e.type === 'SHIELD_FORTIFIED');

      beats.push({
        id: nextId('ongoing_tick'),
        kind: 'ONGOING_PULSE',
        durationMs: 320,
        impactRatio: 0.46,
        cameraHint: 'action_demo',
        onStart: (ctx) => {
          if (trigEv.type === 'ONGOING_TRIGGERED' && trigEv.targetId) {
            ctx.updateChoreography((p) => ({
              ...p,
              ongoingPulse: {
                nonce: (p.ongoingPulse?.nonce ?? 0) + 1,
                instanceId: trigEv.targetId!,
                isIntl,
              },
            }));
          }
          for (const sc of statChanges) {
            const s = sc.stat!;
            const isLoss = (sc.amount ?? 0) < 0;
            const tone = isLoss ? CONDUIT_CRIMSON : positiveTone;
            ctx.emitConduit(srcPos, STATUE_LAYOUT[s].anchorPos, tone[0], tone[1], 260, 'card_link');
          }
          for (const bc of bossChanges) {
            const tone = bc.type === 'BOSS_DAMAGED' ? positiveTone : CONDUIT_CRIMSON;
            ctx.emitConduit(
              srcPos,
              ANCHOR_POSITIONS.enemyHqBeam,
              tone[0],
              tone[1],
              260,
              bc.type === 'BOSS_DAMAGED' ? 'golden_surge' : 'attack_beam',
            );
          }
        },
        onImpact: (ctx) => {
          audioDirector.playFlipClick();
          for (const sc of statChanges) {
            const s = sc.stat!;
            const amt = sc.amount ?? 0;
            ctx.updateChoreography((p) => ({
              ...p,
              statuePulse: {
                nonce: (p.statuePulse?.nonce ?? 0) + 1,
                stat: s,
                delta: amt,
                afterValue: truthState.stats[s],
              },
            }));
            ctx.emitFloatingNumber(
              STATUE_LAYOUT[s].floatPos,
              formatStatDelta(s, amt, lang),
              amt < 0 ? 'stat_loss' : isIntl ? 'intl' : 'stat_gain',
            );
          }
          for (const bc of bossChanges) {
            const amt = bc.amount ?? 0;
            const isDown = bc.type === 'BOSS_DAMAGED';
            ctx.emitFloatingNumber(
              [ANCHOR_POSITIONS.enemyHq[0], 1.15, ANCHOR_POSITIONS.enemyHq[2]],
              formatCrisisDelta(isDown ? -amt : amt, lang),
              isDown ? (isIntl ? 'intl' : 'boss_down') : 'boss_up',
            );
          }
          for (const sh of selfHeals) {
            const amt = sh.amount ?? 0;
            ctx.updateChoreography((p) => ({
              ...p,
              shieldFortify: {
                nonce: (p.shieldFortify?.nonce ?? 0) + 1,
                pos: srcPos,
                amount: amt,
              },
            }));
            ctx.emitFloatingNumber(
              [srcPos[0], srcPos[1] + 0.85, srcPos[2]],
              formatShieldDelta(amt, false, lang),
              'shield',
            );
          }
        },
        applyToPresented: (prev) => {
          let next = prev;
          for (const sc of statChanges) next = patchStat(next, sc.stat!, sc.amount ?? 0);
          for (const bc of bossChanges) {
            next = patchBossPower(
              next,
              bc.type === 'BOSS_DAMAGED' ? -(bc.amount ?? 0) : bc.amount ?? 0,
            );
          }
          for (const sh of selfHeals) {
            next = patchMinionHp(next, 'player', sh.targetId, sh.amount ?? 0);
          }
          return next;
        },
      });
      continue;
    }

    // =========================================================================
    // SEQUENCE G2–G4: IMPOSSIBLE TRINITY ESCALATION & SHATTER
    // =========================================================================
    if (hasTrinityEsc) {
      const escEv = group.find(
        (e) =>
          e.type === 'TRINITY_SHATTER' ||
          e.type === 'TRINITY_CRACK_SHOCK' ||
          e.type === 'TRINITY_WARN_PULSE',
      )!;
      const isShatter = escEv.type === 'TRINITY_SHATTER';
      const isCrack = escEv.type === 'TRINITY_CRACK_SHOCK';
      const removedRegimes = group.filter((e) => e.type === 'REGIME_REMOVED');
      const statChanges = group.filter((e) => e.type === 'STAT_CHANGE' && e.stat && e.amount);
      const bossUps = group.filter((e) => e.type === 'BOSS_POWER_UP');
      const spawned = group.find((e) => e.type === 'ENEMY_CARD_DROP_IN');
      const cursed = group.find((e) => e.type === 'CURSE_INJECTED');

      beats.push({
        id: nextId('trinity_esc'),
        kind: 'TRINITY_ESCALATE',
        durationMs: isShatter ? 720 : isCrack ? 520 : 400,
        impactRatio: 0.42,
        hitstopMs: isShatter ? 55 : 0,
        cameraHint: reducedMotion ? 'action_demo' : 'trinity_focus',
        onStart: (ctx) => {
          audioDirector.playDangerPulse();
          ctx.updateChoreography((p) => ({
            ...p,
            trinityPulseNonce: p.trinityPulseNonce + 1,
          }));
          for (const rem of removedRegimes) {
            const remPos = resolvePos(rem.target);
            ctx.emitConduit(
              ANCHOR_POSITIONS.trinityBeam,
              remPos,
              CONDUIT_CRIMSON[0],
              CONDUIT_CRIMSON[1],
              460,
              'lightning',
            );
          }
        },
        onImpact: (ctx) => {
          if (isShatter || isCrack) {
            audioDirector.playWaxCrack();
            audioDirector.playTheme('bell_default');
            ctx.triggerShake(
              isShatter ? 0.19 : 0.14,
              isShatter ? 220 : 165,
              isShatter ? 2.0 : 1.5,
            );
            ctx.updateChoreography((p) => ({
              ...p,
              trinityShatterNonce: p.trinityShatterNonce + 1,
              cardExit:
                removedRegimes.length > 0
                  ? {
                      nonce: (p.cardExit?.nonce ?? 0) + 1,
                      pos: resolvePos(removedRegimes[0].target),
                      cardId: removedRegimes[0].cardId,
                      mode: 'wax_fracture',
                    }
                  : p.cardExit,
              paperShatter:
                removedRegimes.length > 0
                  ? {
                      nonce: (p.paperShatter?.nonce ?? 0) + 1,
                      pos: resolvePos(removedRegimes[0].target),
                      burning: true,
                    }
                  : p.paperShatter,
            }));
          } else {
            ctx.triggerShake(0.08, 120, 1.1);
          }
        },
        applyToPresented: (prev, truth) => {
          let next = shallowCloneState(prev);
          next.trinityBreachStreak = truth.trinityBreachStreak;
          next.trinity = { ...truth.trinity };
          for (const rem of removedRegimes) {
            next = removeOngoing(next, rem.targetId);
          }
          for (const bu of bossUps) {
            next = patchBossPower(next, bu.amount ?? 0);
          }
          return next;
        },
      });

      if (statChanges.length > 0) {
        const statsList = Array.from(new Set(statChanges.map((s) => s.stat!)));
        beats.push({
          id: nextId('trinity_stat_shock'),
          kind: 'STATUE_REACT',
          durationMs: reducedMotion ? 420 : 760,
          impactRatio: 0.38,
          cameraHint: reducedMotion ? 'action_demo' : getStatueCameraPreset(statsList),
          statueTargets: statsList,
          onStart: (ctx) => {
            for (const sc of statChanges) {
              ctx.emitConduit(
                ANCHOR_POSITIONS.trinityBeam,
                STATUE_LAYOUT[sc.stat!].anchorPos,
                CONDUIT_CRIMSON[0],
                CONDUIT_CRIMSON[1],
                340,
                'lightning',
              );
            }
          },
          onImpact: (ctx) => {
            audioDirector.playFlipClick();
            for (const sc of statChanges) {
              const s = sc.stat!;
              const amt = sc.amount ?? 0;
              ctx.updateChoreography((p) => ({
                ...p,
                statuePulse: {
                  nonce: (p.statuePulse?.nonce ?? 0) + 1,
                  stat: s,
                  delta: amt,
                  afterValue: truthState.stats[s],
                },
              }));
              ctx.emitFloatingNumber(
                STATUE_LAYOUT[s].floatPos,
                formatStatDelta(s, amt, lang),
                'stat_loss',
              );
            }
          },
          applyToPresented: (prev) => {
            let next = prev;
            for (const sc of statChanges) next = patchStat(next, sc.stat!, sc.amount ?? 0);
            return next;
          },
        });
      }

      if (spawned) {
        const targetPos = resolvePos(spawned.target);
        beats.push({
          id: nextId('trinity_spawn'),
          kind: 'ENEMY_CARD_DROP_IN',
          durationMs: 520,
          impactRatio: 0.62,
          hitstopMs: 45,
          cameraHint: 'action_demo',
          onStart: (ctx) => {
            const timing = ctx.getBeatTiming();
            audioDirector.playTheme('mist_whisper');
            ctx.updateChoreography((p) => ({
              ...p,
              bossHandSlam: {
                nonce: (p.bossHandSlam?.nonce ?? 0) + 1,
                cardId: spawned.cardId ?? 'em_speculative_attack',
                targetPos,
                slotIndex: spawned.target?.slotIndex ?? 2,
                durationMs: timing.durationMs,
                impactRatio: timing.impactRatio,
              },
            }));
          },
          onImpact: (ctx) => {
            ctx.triggerHitstop(45);
            ctx.triggerShake(0.1, 130);
            audioDirector.playCardDeploy();
            ctx.updateChoreography((p) => ({
              ...p,
              dustBurst: {
                nonce: (p.dustBurst?.nonce ?? 0) + 1,
                pos: targetPos,
                mode: 'dark_ink',
                dark: true,
              },
            }));
          },
          applyToPresented: (prev, truth) =>
            upsertMinionFromTruth(prev, truth, 'enemy', spawned.targetId, spawned.cardId),
        });
      }

      if (cursed) {
        const dest = (cursed.detail as 'hand' | 'draw_top' | 'discard') ?? 'discard';
        beats.push({
          id: nextId('trinity_curse'),
          kind: 'CURSE_DROP',
          durationMs: 440,
          impactRatio: 0.6,
          cameraHint: 'action_demo',
          onStart: (ctx) => {
            const timing = ctx.getBeatTiming();
            ctx.updateChoreography((p) => ({
              ...p,
              bossCurseNonce: p.bossCurseNonce + 1,
              bossCurseFling: {
                nonce: (p.bossCurseFling?.nonce ?? 0) + 1,
                cardId: cursed.cardId ?? 'curse_capital_flight',
                targetPos:
                  dest === 'hand'
                    ? ANCHOR_POSITIONS.defaultHandOrigin
                    : ANCHOR_POSITIONS.deckDiscardCorner,
                dest,
                durationMs: timing.durationMs,
              },
            }));
          },
          onImpact: (ctx) => {
            audioDirector.playWaxCrack();
            ctx.triggerShake(0.06, 90);
          },
        });
      }
      continue;
    }

    // =========================================================================
    // SEQUENCE A: TURN START -> BOSS LOOM -> SHADOW GLOVED HAND DIAGONAL SLAP
    // =========================================================================
    if (hasEnemyDrop || group.some((e) => e.type === 'TURN_STARTED')) {
      const bossSurge = group.find((e) => e.type === 'BOSS_POWER_UP');
      const dropEv = group.find((e) => e.type === 'ENEMY_CARD_DROP_IN');

      if (bossSurge && (bossSurge.amount ?? 0) > 0) {
        const amt = bossSurge.amount ?? 0;
        beats.push({
          id: nextId('boss_loom_surge'),
          kind: 'BOSS_LOOM',
          durationMs: reducedMotion ? 320 : 480,
          impactRatio: 0.45,
          cameraHint: reducedMotion ? 'action_demo' : 'boss_loom',
          onStart: (ctx) => {
            ctx.updateChoreography((p) => ({
              ...p,
              bossLoomNonce: p.bossLoomNonce + 1,
            }));
          },
          onImpact: (ctx) => {
            audioDirector.playFlipClick();
            ctx.emitFloatingNumber(
              [ANCHOR_POSITIONS.enemyHq[0], 1.2, ANCHOR_POSITIONS.enemyHq[2]],
              formatCrisisDelta(amt, lang),
              'boss_up',
            );
          },
          applyToPresented: (prev, truth) => {
            const next = patchBossPower(prev, amt);
            next.subturn = truth.subturn;
            next.turnYearLabel = truth.turnYearLabel;
            next.turnHeadline = truth.turnHeadline;
            return next;
          },
        });
      }

      if (dropEv) {
        const targetPos = resolvePos(dropEv.target);
        beats.push({
          id: nextId('enemy_drop_in'),
          kind: 'ENEMY_CARD_DROP_IN',
          durationMs: 600,
          impactRatio: 0.58,
          hitstopMs: 45,
          cameraHint: 'action_demo',
          onStart: (ctx) => {
            const timing = ctx.getBeatTiming();
            audioDirector.playTheme('mist_whisper');
            ctx.updateChoreography((p) => ({
              ...p,
              bossHandSlam: {
                nonce: (p.bossHandSlam?.nonce ?? 0) + 1,
                cardId: dropEv.cardId ?? 'em_fiscal_deficit',
                targetPos,
                slotIndex: dropEv.target?.slotIndex ?? 2,
                durationMs: timing.durationMs,
                impactRatio: timing.impactRatio,
              },
            }));
          },
          onImpact: (ctx) => {
            ctx.triggerHitstop(45);
            ctx.triggerShake(0.09, 120);
            audioDirector.playCardDeploy();
            ctx.updateChoreography((p) => ({
              ...p,
              dustBurst: {
                nonce: (p.dustBurst?.nonce ?? 0) + 1,
                pos: targetPos,
                mode: 'dark_ink',
                dark: true,
              },
            }));
          },
          applyToPresented: (prev, truth) => {
            let next = upsertMinionFromTruth(
              prev,
              truth,
              'enemy',
              dropEv.targetId,
              dropEv.cardId,
            );
            next.subturn = truth.subturn;
            next.enemyNextAction = truth.enemyNextAction;
            next.hand = [...truth.hand];
            next.minionPlaysLeft = truth.minionPlaysLeft;
            next.policyPlaysLeft = truth.policyPlaysLeft;
            return next;
          },
        });
      }
      continue;
    }

    // =========================================================================
    // OUTCOME REVEAL
    // =========================================================================
    if (hasOutcome) {
      const outEv = group.find((e) => e.type === 'OUTCOME_REACHED')!;
      const isCrisisUncontrolled = outEv.defeatReason === 'CRISIS_UNCONTROLLED';
      const deadStat =
        outEv.defeatReason === 'CT' ||
        outEv.defeatReason === 'FS' ||
        outEv.defeatReason === 'RO'
          ? outEv.defeatReason
          : null;

      beats.push({
        id: nextId('outcome_reveal'),
        kind: 'OUTCOME_REVEAL',
        durationMs: reducedMotion ? 420 : 880,
        impactRatio: 0.35,
        cameraHint: reducedMotion
          ? 'action_demo'
          : isCrisisUncontrolled
            ? 'boss_loom'
            : deadStat
              ? STATUE_LAYOUT[deadStat].preset
              : 'overview',
        onStart: (ctx) => {
          if (isCrisisUncontrolled) {
            ctx.updateChoreography((p) => ({
              ...p,
              bossLoomNonce: p.bossLoomNonce + 1,
              bossAttackNonce: p.bossAttackNonce + 1,
            }));
          }
        },
        onImpact: () => {
          if (outEv.outcome === 'defeat') {
            audioDirector.playDefeat();
          } else {
            audioDirector.playVictory();
          }
        },
        applyToPresented: (_prev, truth) => truth,
      });
      continue;
    }

    // =========================================================================
    // FALLBACK: CURSE RETAIN PENALTY / LOOSE BOSS POWER UP / LOOSE STAT CHANGE
    // =========================================================================
    const looseCursePen = group.find((e) => e.type === 'CURSE_RETAIN_PENALTY');
    const looseStats = group.filter((e) => e.type === 'STAT_CHANGE' && e.stat && e.amount);
    const looseBossUp = group.find((e) => e.type === 'BOSS_POWER_UP');

    if (looseCursePen || looseStats.length > 0 || looseBossUp) {
      const closeupStats = Array.from(
        new Set(
          looseStats
            .filter((e) => e.cameraCue === 'statue_closeup' && e.stat)
            .map((e) => e.stat!),
        ),
      );
      const allStats = Array.from(new Set(looseStats.map((e) => e.stat!)));
      const wantsCloseup = !reducedMotion && (closeupStats.length > 0 || allStats.length >= 2);

      beats.push({
        id: nextId('misc_effect'),
        kind: wantsCloseup ? 'STATUE_REACT' : 'CARD_TO_CARD_LINK',
        durationMs: wantsCloseup ? 680 : 320,
        impactRatio: 0.45,
        cameraHint: wantsCloseup ? getStatueCameraPreset(allStats) : 'action_demo',
        onStart: (ctx) => {
          if (looseCursePen) {
            audioDirector.playWaxCrack();
            ctx.triggerShake(0.08, 110);
          }
          for (const sc of looseStats) {
            ctx.emitConduit(
              resolvePos(sc.source),
              STATUE_LAYOUT[sc.stat!].anchorPos,
              CONDUIT_CRIMSON[0],
              CONDUIT_CRIMSON[1],
              300,
              'hq_conduit',
            );
          }
        },
        onImpact: (ctx) => {
          audioDirector.playFlipClick();
          for (const sc of looseStats) {
            const s = sc.stat!;
            const amt = sc.amount ?? 0;
            ctx.updateChoreography((p) => ({
              ...p,
              statuePulse: {
                nonce: (p.statuePulse?.nonce ?? 0) + 1,
                stat: s,
                delta: amt,
                afterValue: truthState.stats[s],
              },
            }));
            ctx.emitFloatingNumber(
              STATUE_LAYOUT[s].floatPos,
              formatStatDelta(s, amt, lang),
              amt < 0 ? 'stat_loss' : 'stat_gain',
            );
          }
          if (looseBossUp && looseBossUp.amount) {
            ctx.emitFloatingNumber(
              [ANCHOR_POSITIONS.enemyHq[0], 1.15, ANCHOR_POSITIONS.enemyHq[2]],
              formatCrisisDelta(looseBossUp.amount, lang),
              'boss_up',
            );
          }
        },
        applyToPresented: (prev) => {
          let next = prev;
          for (const sc of looseStats) next = patchStat(next, sc.stat!, sc.amount ?? 0);
          if (looseBossUp && looseBossUp.amount) {
            next = patchBossPower(next, looseBossUp.amount);
          }
          return next;
        },
      });
    }
  }

  // Deliberate ceremonial pacing (~1.55x at 1x) capped cleanly at <= 8.6s
  for (const b of beats) {
    b.durationMs = Math.round(b.durationMs * 1.55);
  }
  const rawTotal = beats.reduce((acc, b) => acc + b.durationMs, 0);
  if (rawTotal > 8600) {
    const scale = Math.max(0.65, 8600 / rawTotal);
    for (const b of beats) {
      b.durationMs = Math.max(360, Math.round(b.durationMs * scale));
    }
  }

  return {
    beats,
    initialPresented,
    isTurnSequence,
    hasTurnStarted,
  };
}
