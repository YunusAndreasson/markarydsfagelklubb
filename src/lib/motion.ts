/**
 * Motion prop bundles for repeated patterns. Reanimated's entering/layout props
 * compose nicely with `useMotion()`'s reduced-motion gating — collect the bundles
 * here so list reflows stay consistent across screens (and one number changes
 * them all).
 */
import { Keyframe } from 'react-native-reanimated';

import { Duration } from '@/constants/motion';

type MotionGate = <T>(value: T) => T | undefined;

/**
 * For rows that go away by user intent (swipe-to-delete, undo-confirmed delete)
 * — fades out and shrinks slightly so the disappearance reads as the row
 * receding, not popping. New rows come in through `ListItemEntrance`.
 *
 * NOTE: intentionally no `layout` (LinearTransition) here. Our feed + member
 * lists are a plain, *sectioned* ScrollView (not a virtualized list — the feed
 * is render-all by design). Reanimated's `LinearTransition` mis-settles siblings
 * in that setup: after an optimistic add or a delete/block removal, surviving
 * cards ended up mispositioned — overlapping (hiding the observer footer) on
 * removal, or leaving an oversized gap on insert — and the wrong layout PERSISTED
 * until an app restart (a pull-to-refresh didn't clear it). Dropping the layout
 * transition lets React Native re-lay-out siblings synchronously (they snap to the
 * correct spot); the fade/scale out still keeps the list feeling alive.
 */
export function deletableListItemMotion(motion: MotionGate) {
  const exiting = new Keyframe({
    0: { opacity: 1, transform: [{ scale: 1 }] },
    100: { opacity: 0, transform: [{ scale: 0.96 }] },
  }).duration(Duration.quick);
  return { exiting: motion(exiting) } as const;
}
