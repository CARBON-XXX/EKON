import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Check, RotateCcw } from 'lucide-react';
import { audioDirector, type AudioMode } from '../audio/AudioDirector';
import { practiceDesk } from '../data/practiceDesk';
import { TRAINING_LESSONS, trainingCard, type TrainingId, type TrainingLesson } from '../data/training';
import { TRAINING_GUIDE } from '../data/trainingGuide';
import type { CardId, LanguageMode } from '../engine/types';
import { BankerDeskScene, type ManualCameraView } from '../scene/BankerDeskScene';
import { getStatueCameraPreset } from '../scene/spatialAnchors';
import type { GraphicsSettings } from '../settings/graphicsSettings';
import { useActionSequencer } from '../sequencer/useActionSequencer';
import { CARD_CATALOG } from '../engine/cards';
import { BattleHudOverlay } from './BattleHudOverlay';
import { TutorialOverlay } from './TutorialOverlay';
import './training.css';

interface TrainingProps {
  lang: LanguageMode;
  audioTier: AudioMode;
  graphicsSettings: GraphicsSettings;
  paused: boolean;
  reducedMotion: boolean;
  settingsOpen: boolean;
  onToggleLang: () => void;
  onCycleAudio: () => void;
  onExit: () => void;
  onFinish: () => void;
  onSettings: () => void;
}

const cues = { 1: 'CT', 2: 'RO', 3: 'FS' } as const;
const noop = () => {};
export function TrainingGround({lang: mode, onExit, onFinish, onSettings, audioTier, graphicsSettings,
  paused, reducedMotion, settingsOpen, onToggleLang, onCycleAudio}: TrainingProps) {
  const lang = mode === 'en' ? 'en' : 'zh';
  const isEn = lang === 'en';
  const [lesson, setLesson] = useState<TrainingLesson>(1);
  const [resetNonce, setResetNonce] = useState(0);
  const [played, setPlayed] = useState<TrainingId[]>([]);
  const [ready, setReady] = useState(false);
  const [entered, setEntered] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [step, setStep] = useState(0);
  const [camera, setCamera] = useState<ManualCameraView>('overview');
  const [hover, setHover] = useState<string | null>(null);
  const [inspected, setInspected] = useState<CardId | null>(null);
  const [inspectedInstanceId, setInspectedInstanceId] = useState<string | null>(null);
  const exercise = TRAINING_LESSONS[lesson];
  const { state: live, resolved, validations, turn, faces } = useMemo(() =>
    practiceDesk(lesson, played, mode), [lesson, played, mode]);
  const sequence = useActionSequencer({truthState:resolving ? resolved : live,
    paused:paused || settingsOpen, reducedMotion, lang:mode});
  const state = sequence.presentedState;
  const settled = resolving && !sequence.isAnimating && state === resolved;
  useEffect(() => {
    if (settled) audioDirector.playTrainingCue(turn.won ? 'win' : 'fail');
  }, [settled,turn.won]);
  const enemy = CARD_CATALOG[exercise.enemy];
  const strike = resolved.lastEvents.find(e => e.type === 'ENEMY_MINION_ATTACK')!.amount!;
  const surge = enemy.minionSpec!.turnEnd!.bossPowerDelta!;
  const hit = turn.damage;
  const pending = sequence.activeBeatKind;
  const direct = state.boss.power < hit;
  const guard = lesson === 3 ? trainingCard('practice_reserves') : trainingCard('practice_relief');
  const blockedFirst = Math.min(strike,turn.absorbed);
  const blockedSecond = turn.absorbed - blockedFirst;
  const actionCaption = () => {
    if (!pending || pending === 'ENEMY_CARD_DROP_IN') return isEn ? 'Enemy deploys ' + enemy.name.en : '敌方入场：「' + enemy.name.zh + '」';
    if (pending === 'ENEMY_CARD_SPOTLIGHT') return isEn ? 'New enemy card: ' + enemy.name.en : '新增敌方牌：「' + enemy.name.zh + '」';
    if (
      pending === 'CURSE_EXILE' ||
      ((pending === 'STATUE_FEEDBACK' || pending === 'CARD_TO_CARD_LINK') &&
        Boolean(turn.curse) &&
        state.boss.power === turn.pressure)
    )
      return isEn ? 'Capital Flight bypasses shields · FS −10 · P +6' : '「资本外逃」无视护盾 · FS −10 · P +6';
    if (
      pending === 'STATUE_SETTLE_CONS' ||
      pending === 'STATUE_SETTLE_GAINS' ||
      pending === 'STATUE_SETTLE_ENEMY'
    )
      return isEn
        ? `Settling ${exercise.target} · ${turn.stats[exercise.target]} → ${turn.final[exercise.target]}`
        : `雕像指标结算 · ${exercise.target} ${turn.stats[exercise.target]} → ${turn.final[exercise.target]}`;
    if (pending === 'ENEMY_HQ_FLAP_SETTLE')
      return isEn
        ? `Crisis Pressure · ${turn.pressure} → ${hit}`
        : `敌方大本营翻页钟 · 危机压力 ${turn.pressure} → ${hit}`;
    if (pending === 'ENEMY_HQ_NIXIE_ADVANCE')
      return isEn
        ? 'Wave Indicator · Nixie Lock-In'
        : '敌方大本营辉光管 · 波次状态确认';
    if (pending === 'ENEMY_SETTLE_PAUSE')
      return isEn
        ? `${exercise.target} held · ${turn.stats[exercise.target]} → ${turn.final[exercise.target]}`
        : `冲击已抵挡 · ${exercise.target} ${turn.stats[exercise.target]} → ${turn.final[exercise.target]}`;
    if (pending === 'CARD_TO_CARD_LINK')
      return lesson === 3 ? (isEn ? 'Bank Run' : '银行挤兑') + ' · P +' + surge : (isEn ? 'Inflation persists' : '通胀持续上行');
    const amount = direct ? strike : hit;
    const blocked = direct ? blockedFirst : blockedSecond;
    const source = direct ? enemy.name[lang] : (isEn ? 'Crisis Impact' : '危机冲击');
    const shield = blocked ? (isEn ? ` · ${guard.name.en} blocks ${blocked}` : ` · ${guard.name.zh}抵挡 ${blocked}`) : '';
    return `${source} ${amount}${shield} · ${exercise.target} ${amount === blocked ? '±0' : '−'+(amount-blocked)}`;
  };
  const complete = lesson === 3 && turn.won;
  const guide = TRAINING_GUIDE[lesson];
  const focus = guide[step]?.focusTarget;
  const blocked = !entered || !!focus || resolving || sequence.isAnimating || settingsOpen;
  const practice = {lesson, visibleStats: turn.keys, faces, guiding: blocked, resolving};
  const cameraOverride = focus === 'statues' ? getStatueCameraPreset([cues[lesson]]) : null;

  function clearFocus() {
    setHover(null);
    setInspected(null);
    setInspectedInstanceId(null);
    setCamera('overview');
  }
  function start(next: TrainingLesson) {
    clearFocus();
    setResetNonce((n) => n + 1);
    setPlayed([]);
    setResolving(false);
    setStep(next === lesson ? guide.length : 0);
    setLesson(next);
    audioDirector.playTrainingCue('draw');
  }
  function play(uid: string) {
    const inst = state.hand.find(c => c.uid === uid);
    if (blocked || !inst) return;
    if (!validations[uid].playable) {
      setHover(uid);
      audioDirector.playDangerPulse();
      return;
    }
    const id = uid as TrainingId;
    setPlayed([...played,id]);
    setHover(null);
    setInspected(null);
    setInspectedInstanceId(null);

  }
  function settle() {
    if (blocked) return;
    clearFocus();
    setResolving(true);
  }
  useEffect(() => {
    if (blocked) return;
    const key = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key.toLowerCase() === 'r') start(lesson);
      if (event.key === 'Escape') clearFocus();
      if (/^[1-4]$/.test(event.key)) {
        const card = state.hand[Number(event.key) - 1];
        if (card) play(card.uid);
      }
    };
    window.addEventListener('keydown',key);
    return () => window.removeEventListener('keydown',key);
  });

  function hint() {
    if (hover && validations[hover] && !validations[hover].playable) {
      const [key, cost] = Object.entries(trainingCard(hover as TrainingId).cost)[0];
      return isEn ? `Paying ${cost} ${key} would take it to 0 or below. Play a card that restores ${key} first.`
        : `支付 ${cost} 点 ${key} 将使其降至 0 或以下，请先打出其他牌补充 ${key}。`;
    }
    if (turn.won) {
      if (!turn.clean) return isEn ? 'You can pass now. For full Crisis Contained, retry and play Targeted Credit and Rate Increase first.' : '当前已可险胜通过。如需达成危机化解，可重练本局并先后打出「定向信贷」与「小幅加息」。';
      return isEn ? 'Requirements met. Click End Turn to resolve.' : '已满足过关条件，请点击「结束回合」结算本局。';
    }
    if (lesson === 1) {
      if (played.length) return isEn ? 'One card is insufficient to absorb this impact. Play the remaining card.' : '仅打出一张牌不足以承受本回合冲击，请继续打出另一张牌。';
      return isEn ? 'Click a card to play it. The left seal shows its cost; each policy uses 1 Policy Action.' : '点击手牌打出。左侧印章为指标费用，每张政策牌消耗 1 次政策行动。';
    }
    if (lesson === 2) {
      return played.includes('practice_credit')
        ? (isEn ? 'RO is now sufficient to pay the cost of Rate Increase.' : '当前实体产出（RO）已足够支付加息费用，可打出「小幅加息」。')
        : (isEn ? 'Rate Increase would reduce RO to 0. Play Targeted Credit first to raise RO.' : '直接加息会使 RO 降至 0，请先打出「定向信贷」补充 RO。');
    }
    if (turn.curse && !turn.canPlay(trainingCard('practice_flight'))) return isEn ? 'Play Rate Increase to rebuild CT, then play Capital Flight to remove it.' : '请先加息补充 CT，再打出「资本外逃」清除滞留负面牌。';
    if (turn.curse) return isEn ? 'Play Capital Flight to remove it. Its end-of-turn penalty bypasses shields.' : '请打出「资本外逃」将其清除。留在手牌中的负面牌将无视护盾直接扣减。';
    if (!turn.canPlay(trainingCard('practice_reserves'))) return isEn ? 'Play Targeted Credit to gain enough RO for Reserve Buffer.' : '请先使用「定向信贷」补充 RO，再部署「应急准备金」。';
    return isEn ? 'Deploy Reserve Buffer to absorb withdrawal losses. Unit cards use 1 Unit Action.' : '请部署「应急准备金」抵挡提现冲击，机构牌消耗独立的机构行动。';
  }

  const result = !turn.won ? (isEn ? 'Not Passed' : '本局未通过')
    : !turn.clean ? (isEn ? 'Narrow Victory' : '险胜通过')
    : complete ? (isEn ? 'Training Complete' : '训练完成')
    : (isEn ? 'Lesson Passed' : '本局通过');


  const changeCamera = (next: ManualCameraView) => {
    if (blocked) return;
    if (next === 'enemy_hq' && lesson < 3) return;
    setHover(null);
    setInspected(null);
    setInspectedInstanceId(null);
    setCamera(next);
  };
  return (
    <div className="fixed inset-0" data-testid="training-ground" data-lesson={lesson}>
      <div className="absolute inset-0" ref={node => { if (node) node.inert = !entered || settled; }}>
        <BankerDeskScene state={state} practice={practice} lang={mode} onReady={() => setReady(true)}
          silentInit={!ready || !entered} initNonce={resetNonce}
          paused={paused || settingsOpen} graphicsSettings={graphicsSettings} reducedMotion={reducedMotion}
          choreography={sequence.choreography} isAnimating={sequence.isAnimating} sequencerSpeed={sequence.speed}
          cameraMode={camera} cameraOverride={sequence.cameraOverride ?? cameraOverride} onCameraModeChange={blocked ? undefined : changeCamera}
          tutorialFocusTarget={focus ?? null} parallaxLocked={blocked}
          hoveredCardUid={blocked ? null : hover} selectedCardUid={null} validations={validations}
          onHoverCard={setHover} onClickCard={play} onClickLockedCard={play}
          onPrepareCardOrigin={sequence.recordHandOrigin}
          onTargetEnemy={noop} onTargetBoss={noop} onTargetShield={noop}
          onInspectBoardCard={(cardId, instanceId) => {
            setInspected(cardId);
            setInspectedInstanceId(cardId ? (instanceId ?? null) : null);
          }} />
        <BattleHudOverlay state={state} practice={practice} lang={mode} audioTier={audioTier}
          cameraMode={camera} isAnimating={sequence.isAnimating} sequencerSpeed={sequence.speed} hoveredCardUid={blocked ? null : hover}
          selectedCardUid={null} inspectedBoardCardId={blocked ? null : inspected}
          inspectedBoardInstanceId={blocked ? null : inspectedInstanceId} validations={validations}
          enemySpotlight={sequence.choreography.enemySpotlight}
          paused={paused} reducedMotion={reducedMotion} onReturnHome={onExit}
          onOpenBriefing={() => {start(lesson); setStep(0);}} onOpenSettings={onSettings}
          onToggleLang={onToggleLang} onCycleAudio={onCycleAudio} onSelectCameraMode={changeCamera}
          onToggleSpeed={() => sequence.setSpeed(sequence.speed === 1 ? 2 : 1)} onSkipAnimation={sequence.skipAll} onDismissSpotlight={sequence.dismissSpotlight}
          onResetStage={() => start(lesson)} onEndTurn={settle} onCancelSelection={clearFocus}
          onTargetEnemy={noop} onTargetBoss={noop} onTargetShield={noop} />
        {resolving && !settled && <aside className="training-tip" aria-live="polite" data-testid="training-enemy-action">
          <b>{isEn ? 'Turn-End Resolution' : '回合末结算'}</b><p>{actionCaption()}</p>
        </aside>}
        {!blocked && camera === 'overview' && <aside className="training-tip" aria-live="polite">
          <b>{exercise.title[lang]}</b><p>{hint()}</p>
        </aside>}
      </div>
      {!entered && <section className="ekon-cover fixed inset-0 z-50 flex flex-col items-center justify-center">
        <p className="font-times tracking-widest">EKON　·　I / III</p>
        <h1 className="font-songti font-bold text-3xl mt-5">{exercise.title[lang]}</h1>
        <p className="font-songti max-w-lg text-lg mt-5">{exercise.brief[lang]}</p>
        <button className="ekon-access ekon-btn" disabled={!ready} data-testid="training-enter"
          onClick={() => {setEntered(true); audioDirector.playTrainingCue('draw');}}>
          {ready ? (isEn ? 'Enter' : '点击进入') : (isEn ? 'Loading…' : '正在布置牌桌…')} <ArrowRight size={18}/>
        </button>
        <button className="mt-6 px-4 py-2" onClick={onExit}>{isEn ? 'Back' : '返回主界面'}</button>
      </section>}
      <TutorialOverlay active={entered && !settled && !!focus} lesson={lesson} stepIndex={step} lang={mode}
        onPrev={() => setStep(Math.max(0,step-1))} onNext={() => setStep(step+1)} onSkip={() => setStep(guide.length)} />
      {settled && <div className="fixed inset-0 z-50 grid place-items-center bg-black/55" role="dialog" aria-modal="true">
          <section className="training-result" role="status" data-testid="training-result" data-won={turn.won}>
            {turn.won ? <Check size={40} /> : <RotateCcw size={36} />}
            <h2>{result}</h2>
            <div className="training-ledger">
              {turn.curse && <p>{trainingCard('practice_flight').name[lang]}　FS −10　P +6</p>}
              <p>{enemy.name[lang]} {strike} ＋ {isEn ? 'Crisis' : '危机冲击'} {hit}
                {turn.absorbed > 0 && ` − ${guard.name[lang]} ${turn.absorbed}`}
                {' ＝ '}{exercise.target} {turn.loss ? '−' + turn.loss : '±0'}</p>
              {lesson === 3 && <p>{isEn ? 'Pressure' : '危机压力'}　{turn.pressure} → {hit}</p>}
            </div>
            {!turn.won ? (
              <p>{turn.curse ? (isEn ? 'The hold-penalty card deducted FS before shields applied. Play Capital Flight to remove it.' : '滞留负面牌先于护盾扣减了 FS。请打出「资本外逃」将其清除。')
                : isEn ? `${exercise.target} fell to 0. ${hint()}` : `${exercise.target} 已降至 0。${hint()}`}</p>
            ) : complete ? (
              <p>{isEn ? 'Each campaign stage lasts 3 turns, starting with 3 Policy Actions and 1 Unit Action per turn. Clearing an enemy card restores 1 Policy Action (up to 3). Keep all three indicators above 0 and Crisis Pressure within the Collapse Threshold on Turn 3.' : '正式对局每阶段共 3 回合，每回合初始为 3 次政策行动与 1 次机构行动。每清除 1 张敌方牌可恢复 1 次政策行动（上限 3 次）。须全程保持三项指标大于 0，并在第 3 回合末将危机压力控制在失控红线以内。'}</p>
            ) : (
              <p>{lesson === 1 ? (isEn ? 'Price Guidance restored CT. Price Relief spent 4 CT but blocked a larger 8-point loss.' : '「稳价指引」补充了 CT；「短期补贴」消耗了 4 点 CT，但抵挡了 8 点更大扣减。')
                : (isEn ? 'Targeted Credit raised RO first, allowing you to afford Rate Increase. Card play order determines whether later costs can be paid.' : '先打出「定向信贷」补充产出，使后续「小幅加息」的费用得以支付。出牌顺序直接影响可行性。')}</p>
            )}

            <div className="font-num text-lg text-[#ebd3a5]">{turn.keys.map(key =>
              <span key={key} className="mx-2">{key} {turn.stats[key]} → {turn.final[key]}</span>)}</div>
            <div className="flex items-center justify-center gap-5">
              <button className="px-4 py-2" onClick={onExit}>{isEn ? 'Back' : '返回主界面'}</button>
              {turn.won && <button className="px-4 py-2" onClick={() => start(lesson)}>{isEn ? 'Retry' : '重练本局'}</button>}
            <button type="button" autoFocus className="ekon-btn training-action" data-testid="training-next"
              onClick={() => complete ? onFinish() : start(turn.won ? (lesson === 1 ? 2 : 3) : lesson)}>
              {!turn.won ? (isEn ? 'Try again' : '重试本局') : complete ? (isEn ? 'Choose a country' : '选择国家') : (isEn ? 'Next game' : '进入下一局')}
              <ArrowRight size={18} />
            </button>
            </div>
          </section>
      </div>}
    </div>
  );
}
