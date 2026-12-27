import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CardDef, CardId, CardInstance } from '../engine/types';
import { CARD_CATALOG } from '../engine/cards';
import { audioDirector } from '../audio/AudioDirector';

export interface ShredQueueItem {
  uid: string;
  cardId: CardId;
  order: number;
  initialSlotIndex: number;
  initialSlotCount: number;
}

export interface ActiveShredSequence {
  seqId: number;
  items: ShredQueueItem[];
  /** Index of the card currently feeding into the shredder (0..items.length - 1), or items.length during wind-down */
  activeIndex: number;
  /** 0..1 normalized progress of the current card's align-and-bite feed cycle */
  cardProgress: number;
  phase: 'zoom_in' | 'feeding' | 'wind_down';
}

export interface UseShredderControllerOptions {
  hand: readonly CardInstance[];
  canDiscard: boolean;
  reducedMotion?: boolean;
  sequencerSpeed?: 1 | 2;
  onCommitSingleDiscard: (cardUid: string) => void;
  onRejectCurseCard?: (cardDef: CardDef) => void;
  onClearHoverAndInspect?: () => void;
}

const ZOOM_IN_SEC = 0.54;
const PER_CARD_FEED_SEC = 0.56;
const COMMIT_AT_PROGRESS = 0.52;
const WIND_DOWN_SEC = 0.36;

export function useShredderController({
  hand,
  canDiscard,
  reducedMotion = false,
  sequencerSpeed = 1,
  onCommitSingleDiscard,
  onRejectCurseCard,
  onClearHoverAndInspect,
}: UseShredderControllerOptions) {
  const [discarding, setDiscarding] = useState(false);
  const [markedUids, setMarkedUids] = useState<string[]>([]);
  const [activeSequence, setActiveSequence] = useState<ActiveShredSequence | null>(null);

  const seqIdRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const committedSetRef = useRef<Set<string>>(new Set());
  const soundFiredSetRef = useRef<Set<number>>(new Set());
  const sequenceItemsRef = useRef<ShredQueueItem[]>([]);

  const latestRef = useRef({
    hand,
    canDiscard,
    discarding,
    markedUids,
    reducedMotion,
    sequencerSpeed,
    onCommitSingleDiscard,
    onRejectCurseCard,
    onClearHoverAndInspect,
  });
  latestRef.current = {
    hand,
    canDiscard,
    discarding,
    markedUids,
    reducedMotion,
    sequencerSpeed,
    onCommitSingleDiscard,
    onRejectCurseCard,
    onClearHoverAndInspect,
  };

  const shredding = activeSequence !== null;

  // Prune any marked UIDs that are no longer in hand
  useEffect(() => {
    if (markedUids.length === 0) return;
    const handSet = new Set(hand.map((c) => c.uid));
    if (markedUids.some((u) => !handSet.has(u))) {
      setMarkedUids((prev) => prev.filter((u) => handSet.has(u)));
    }
  }, [hand, markedUids]);

  // Auto-disarm selection mode if external conditions disallow discarding (except while close-up shredding is running)
  useEffect(() => {
    if (!canDiscard && !shredding && discarding) {
      setDiscarding(false);
      setMarkedUids([]);
    }
  }, [canDiscard, shredding, discarding]);

  // Cleanup RAF & motor audio on unmount
  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      audioDirector.stopShredderMotor(true);
    };
  }, []);

  const slotNormOf = useCallback((uid: string): number => {
    const h = latestRef.current.hand;
    const idx = h.findIndex((c) => c.uid === uid);
    if (idx < 0 || h.length <= 1) return 0;
    return (idx / (h.length - 1)) * 2 - 1;
  }, []);

  const commitShredQueue = useCallback((targetUids: readonly string[]) => {
    const now = latestRef.current;
    if (targetUids.length === 0) return;

    const validItems: ShredQueueItem[] = [];
    const totalSlots = now.hand.length + 1;
    targetUids.forEach((uid) => {
      const idx = now.hand.findIndex((c) => c.uid === uid);
      if (idx < 0) return;
      const inst = now.hand[idx];
      const def = CARD_CATALOG[inst.cardId];
      if (def?.category === 'curse') return;
      validItems.push({
        uid: inst.uid,
        cardId: inst.cardId,
        order: validItems.length + 1,
        initialSlotIndex: idx,
        initialSlotCount: totalSlots,
      });
    });

    if (validItems.length === 0) return;

    setDiscarding(false);
    setMarkedUids([]);
    now.onClearHoverAndInspect?.();

    // Reduced-motion fast path: immediate clean commit without camera move
    if (now.reducedMotion) {
      audioDirector.playCardShred(0, false);
      for (const item of validItems) {
        now.onCommitSingleDiscard(item.uid);
      }
      return;
    }

    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    const seqId = ++seqIdRef.current;
    committedSetRef.current = new Set();
    soundFiredSetRef.current = new Set();
    sequenceItemsRef.current = validItems;

    audioDirector.unlock();
    audioDirector.startShredderMotor(true);

    setActiveSequence({
      seqId,
      items: validItems,
      activeIndex: 0,
      cardProgress: 0,
      phase: 'zoom_in',
    });

    let elapsed = 0;
    let lastTs = performance.now();

    const step = (ts: number) => {
      const dtRaw = Math.max(0, Math.min(0.05, (ts - lastTs) / 1000));
      lastTs = ts;
      const speedMul = latestRef.current.sequencerSpeed === 2 ? 1.55 : 1;
      elapsed += dtRaw * speedMul;

      const count = validItems.length;
      const feedTotal = count * PER_CARD_FEED_SEC;

      if (elapsed < ZOOM_IN_SEC) {
        setActiveSequence({
          seqId,
          items: validItems,
          activeIndex: 0,
          cardProgress: 0,
          phase: 'zoom_in',
        });
        rafRef.current = window.requestAnimationFrame(step);
        return;
      }

      const feedElapsed = elapsed - ZOOM_IN_SEC;
      if (feedElapsed < feedTotal) {
        const rawIdx = Math.floor(feedElapsed / PER_CARD_FEED_SEC);
        const activeIndex = Math.min(count - 1, Math.max(0, rawIdx));
        const cardProgress = Math.min(
          1,
          Math.max(0, (feedElapsed - activeIndex * PER_CARD_FEED_SEC) / PER_CARD_FEED_SEC),
        );

        // Fire any skipped prior cards if a frame hitch jumped across card boundaries
        for (let i = 0; i <= activeIndex; i++) {
          if (!soundFiredSetRef.current.has(i)) {
            soundFiredSetRef.current.add(i);
            audioDirector.playCardShred(i, true);
          }
          const shouldCommit = i < activeIndex || cardProgress >= COMMIT_AT_PROGRESS;
          if (shouldCommit && !committedSetRef.current.has(validItems[i].uid)) {
            committedSetRef.current.add(validItems[i].uid);
            latestRef.current.onCommitSingleDiscard(validItems[i].uid);
          }
        }

        setActiveSequence({
          seqId,
          items: validItems,
          activeIndex,
          cardProgress,
          phase: 'feeding',
        });
        rafRef.current = window.requestAnimationFrame(step);
        return;
      }

      // Ensure every queued card has committed before entering wind-down
      for (let i = 0; i < count; i++) {
        if (!committedSetRef.current.has(validItems[i].uid)) {
          committedSetRef.current.add(validItems[i].uid);
          latestRef.current.onCommitSingleDiscard(validItems[i].uid);
        }
      }

      const windElapsed = feedElapsed - feedTotal;
      if (windElapsed < WIND_DOWN_SEC) {
        if (!soundFiredSetRef.current.has(9999)) {
          soundFiredSetRef.current.add(9999);
          audioDirector.stopShredderMotor(false, true);
        }
        setActiveSequence({
          seqId,
          items: validItems,
          activeIndex: count,
          cardProgress: 1,
          phase: 'wind_down',
        });
        rafRef.current = window.requestAnimationFrame(step);
        return;
      }

      // Sequence complete — smoothly return camera to normal view
      if (!soundFiredSetRef.current.has(9999)) {
        audioDirector.stopShredderMotor(false, true);
      }
      rafRef.current = null;
      sequenceItemsRef.current = [];
      setActiveSequence(null);
    };

    rafRef.current = window.requestAnimationFrame(step);
  }, []);

  /** Immediately finishes all remaining queued cards and restores the camera (e.g. on Spacebar skip or stage reset). */
  const skipShredSequence = useCallback((abortWithoutCommit = false) => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (!abortWithoutCommit && sequenceItemsRef.current.length > 0) {
      for (const item of sequenceItemsRef.current) {
        if (!committedSetRef.current.has(item.uid)) {
          committedSetRef.current.add(item.uid);
          latestRef.current.onCommitSingleDiscard(item.uid);
        }
      }
    }
    sequenceItemsRef.current = [];
    audioDirector.stopShredderMotor(true);
    setActiveSequence(null);
  }, []);

  const cancelDiscard = useCallback(() => {
    if (shredding) return;
    if (latestRef.current.discarding) {
      audioDirector.playShredderArm(false);
    }
    setMarkedUids([]);
    setDiscarding(false);
    latestRef.current.onClearHoverAndInspect?.();
  }, [shredding]);

  /**
   * Clicking the 3D Shredder or pressing `[D]`:
   * - If disarmed -> arms shred targeting mode
   * - If armed with >=1 marked cards & triggered via 3D shredder click (`confirmIfMarked = true`) -> confirms & shreds all marked cards!
   * - Otherwise -> cancels and disarms shred mode
   */
  const toggleDiscard = useCallback(
    (confirmIfMarked = true) => {
      const now = latestRef.current;
      if (shredding) return;
      if (!now.canDiscard && !now.discarding) return;
      audioDirector.unlock();

      if (!now.discarding) {
        audioDirector.playShredderArm(true);
        setMarkedUids([]);
        setDiscarding(true);
        now.onClearHoverAndInspect?.();
        return;
      }

      if (confirmIfMarked && now.markedUids.length > 0) {
        commitShredQueue(now.markedUids);
        return;
      }

      audioDirector.playShredderArm(false);
      setMarkedUids([]);
      setDiscarding(false);
      now.onClearHoverAndInspect?.();
    },
    [shredding, commitShredQueue],
  );

  const confirmMarkedShred = useCallback(() => {
    if (shredding) return;
    if (latestRef.current.markedUids.length > 0) {
      commitShredQueue(latestRef.current.markedUids);
    }
  }, [shredding, commitShredQueue]);

  const unmarkCard = useCallback(
    (cardUid: string) => {
      if (shredding || !latestRef.current.discarding) return;
      if (!latestRef.current.markedUids.includes(cardUid)) return;
      audioDirector.playShredUnmark(slotNormOf(cardUid));
      setMarkedUids((prev) => prev.filter((u) => u !== cardUid));
    },
    [shredding, slotNormOf],
  );

  /** Drag-sweep marking while holding left mouse button across multiple hand cards in shred mode */
  const sweepMarkCard = useCallback(
    (cardUid: string) => {
      const now = latestRef.current;
      if (shredding || !now.discarding || !now.canDiscard) return;
      if (now.markedUids.includes(cardUid)) return;
      const inst = now.hand.find((c) => c.uid === cardUid);
      if (!inst) return;
      const def = CARD_CATALOG[inst.cardId];
      if (def?.category === 'curse') return;
      audioDirector.playShredMark(now.markedUids.length, slotNormOf(cardUid));
      setMarkedUids((prev) => (prev.includes(cardUid) ? prev : [...prev, cardUid]));
    },
    [shredding, slotNormOf],
  );

  /**
   * Handles clicking a hand card while in shred targeting mode:
   * - Curse cards are rejected with feedback
   * - Holding `Shift`: toggles the crimson `X` mark on/off for multi-card batch building without auto-submitting
   * - Normal click on an unmarked card: stamps the crimson `X` mark onto the card (players can keep clicking other cards
   *   to queue multiple, or click any marked card once more to confirm!)
   * - Normal click on an already-marked card: confirms and launches the unified close-up sequential shredding sequence!
   */
  const handleShredCardClick = useCallback(
    (cardUid: string, options?: { shiftKey?: boolean }) => {
      const now = latestRef.current;
      if (shredding || !now.discarding || !now.canDiscard) return;
      audioDirector.unlock();

      const inst = now.hand.find((c) => c.uid === cardUid);
      if (!inst) return;
      const def = CARD_CATALOG[inst.cardId];
      if (def?.category === 'curse') {
        now.onRejectCurseCard?.(def);
        return;
      }

      const isAlreadyMarked = now.markedUids.includes(cardUid);
      const norm = slotNormOf(cardUid);

      if (options?.shiftKey) {
        if (isAlreadyMarked) {
          audioDirector.playShredUnmark(norm);
          setMarkedUids((prev) => prev.filter((u) => u !== cardUid));
        } else {
          audioDirector.playShredMark(now.markedUids.length, norm);
          setMarkedUids((prev) => [...prev, cardUid]);
        }
        return;
      }

      if (!isAlreadyMarked) {
        audioDirector.playShredMark(now.markedUids.length, norm);
        setMarkedUids((prev) => [...prev, cardUid]);
        return;
      }

      // Second click on a marked card confirms unified close-up shredding for all marked cards!
      commitShredQueue(now.markedUids);
    },
    [shredding, slotNormOf, commitShredQueue],
  );

  const markedOrderMap = useMemo(() => {
    const map: Record<string, number> = {};
    markedUids.forEach((u, idx) => {
      map[u] = idx + 1;
    });
    return map;
  }, [markedUids]);

  return {
    discarding,
    setDiscarding,
    markedUids,
    markedOrderMap,
    shredding,
    activeSequence,
    toggleDiscard,
    cancelDiscard,
    confirmMarkedShred,
    unmarkCard,
    sweepMarkCard,
    handleShredCardClick,
    skipShredSequence,
  };
}
