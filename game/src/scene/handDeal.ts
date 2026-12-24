import { useEffect, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { audioDirector } from '../audio/AudioDirector';
import {
  aimDealer,
  claimDealer,
  DECK_SCALE,
  fireDealer,
  followDeal,
  planDealToHand,
  releaseDealer,
  ROLL_OUT,
} from './cardDealer';
import type { DealtPath } from './cardDealer';
import { getHandSlotPose, HAND_REST_SCALE } from './spatialAnchors';

/** Every new hand comes out of the dealing machine, one card after the other, from left to right. */

/** Seconds until the machine is up to speed and throws the first card, between two cards, and that a card is on its way */
const FIRST = 0.36;
const EVERY = 0.24;
const FLIGHT = 0.58;
/** A click or a key makes it this much faster */
const HURRY = 5;
/** The click that opened the turn may be a double click */
const TOO_SOON_MS = 350;
/** A card arrives a little too high and leaning back, then drops into the fan */
const ARRIVES_ABOVE = [0, 0.17, -0.1] as const;
const ARRIVES_LEANING = -0.16;

/** Puts a card where it is on its way; false as long as it is still in the machine */
export type CardFlight = (card: THREE.Object3D) => boolean;

interface DealtCard {
  uid: string;
  path: DealtPath;
  firesAt: number;
  fired: boolean;
  landed: boolean;
  flight: CardFlight;
}

interface Deal {
  cards: DealtCard[];
  elapsed: number;
  rate: number;
}

export interface HandDealOptions {
  /** The cards of the hand from left to right */
  uids: readonly string[];
  /** Places in the fan, including those that are not dealt */
  slotCount: number;
  /** Changes with every new hand; cards that join the same hand later are not dealt */
  handKey: string;
  /** The player is looking at the fan and can use it */
  open: boolean;
  speed: number;
  reducedMotion: boolean;
}

export interface HandDeal {
  /** Not everything of this hand has arrived yet */
  dealing: boolean;
  /** This card has not arrived yet */
  isWaiting: (uid: string) => boolean;
  flightOf: (uid: string) => CardFlight | undefined;
}

export function useHandDeal({ uids, slotCount, handKey, open, speed, reducedMotion }: HandDealOptions): HandDeal {
  const [dealt, setDealt] = useState<{ handKey: string | null; waiting: readonly string[] }>({ handKey: null, waiting: [] });
  const deal = useRef<Deal | null>(null);
  const isNew = dealt.handKey !== handKey;

  useEffect(() => {
    if (!open || !isNew) return;
    if (reducedMotion || uids.length === 0) {
      setDealt({ handKey, waiting: [] });
      return;
    }
    const running: Deal = { cards: [], elapsed: 0, rate: 1 };
    running.cards = uids.map((uid, i) => {
      const { position, rotation } = getHandSlotPose(i, slotCount);
      const to = new THREE.Vector3(...position).add(new THREE.Vector3(...ARRIVES_ABOVE));
      const card: DealtCard = {
        uid,
        path: planDealToHand(to, new THREE.Euler(rotation[0] + ARRIVES_LEANING, rotation[1], rotation[2])),
        firesAt: FIRST + i * EVERY,
        fired: false,
        landed: false,
        flight: (mesh) => {
          if (!card.fired) return false;
          const s = followDeal(card.path, (running.elapsed - card.firesAt) / FLIGHT, mesh.position, mesh.quaternion);
          mesh.scale.setScalar(THREE.MathUtils.lerp((DECK_SCALE * 1.1) / 1.22, HAND_REST_SCALE, s));
          return true;
        },
      };
      return card;
    });
    deal.current = running;
    claimDealer('player');
    setDealt({ handKey, waiting: uids });
  }, [open, isNew, handKey, uids, slotCount, reducedMotion]);

  // Whatever takes the fan away also ends the deal: the rest of the hand is simply there when it comes back
  useEffect(() => {
    if (open) return;
    if (deal.current) {
      deal.current = null;
      releaseDealer('player');
      setDealt((prev) => ({ ...prev, waiting: [] }));
    }
  }, [open]);

  useEffect(
    () => () => {
      deal.current = null;
      releaseDealer('player');
    },
    [],
  );

  const dealing = !isNew && dealt.waiting.length > 0;
  useEffect(() => {
    if (!dealing) return;
    const since = performance.now();
    const hurry = () => {
      if (deal.current && performance.now() - since > TOO_SOON_MS) deal.current.rate = HURRY;
    };
    window.addEventListener('pointerdown', hurry);
    window.addEventListener('keydown', hurry);
    return () => {
      window.removeEventListener('pointerdown', hurry);
      window.removeEventListener('keydown', hurry);
    };
  }, [dealing]);

  useFrame((_, rawDelta) => {
    const running = deal.current;
    if (!running) return;
    const rate = speed * running.rate;
    running.elapsed += Math.min(rawDelta, 0.05) * rate;
    const { cards, elapsed } = running;

    const next = cards.findIndex((card) => !card.fired);
    if (next >= 0) {
      const card = cards[next];
      const free = next === 0 ? 0 : cards[next - 1].firesAt + (ROLL_OUT + 0.04) * FLIGHT;
      if (elapsed >= free) aimDealer(card.path, (card.firesAt - elapsed) / rate);
      if (elapsed >= card.firesAt) {
        card.fired = true;
        fireDealer();
      }
    } else if (elapsed >= cards[cards.length - 1].firesAt + (ROLL_OUT + 0.1) * FLIGHT) {
      releaseDealer('player');
    }

    const before = cards.filter((card) => card.landed).length;
    cards.forEach((card, i) => {
      if (card.landed || elapsed < card.firesAt + FLIGHT) return;
      card.landed = true;
      audioDirector.playDealtIntoHand(i);
    });
    const waiting = cards.filter((card) => !card.landed);
    if (cards.length - waiting.length === before) return;
    if (waiting.length === 0) deal.current = null;
    setDealt((prev) => ({ ...prev, waiting: waiting.map((card) => card.uid) }));
  });

  return {
    dealing: isNew || dealing,
    isWaiting: (uid) => isNew || dealt.waiting.includes(uid),
    flightOf: (uid) => deal.current?.cards.find((card) => card.uid === uid)?.flight,
  };
}
