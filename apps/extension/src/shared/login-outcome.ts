/**
 * Did a submitted form succeed? Judged from several signals together; pressing the button is not
 * one of them. Used by the content script (same document) and the background (after a navigation).
 */

import type { FormKind } from './messages';

export interface OutcomeSignals {
  readonly kind: FormKind;
  /** The submitted form is no longer on the page. */
  readonly formGone: boolean;
  /** The address changed, or a new document was loaded. */
  readonly movedOn: boolean;
  /** A new document was loaded (a form still there means the site sent the user back). */
  readonly navigated: boolean;
  /** A new error message, or the credential fields were marked invalid. */
  readonly error: boolean;
  /** A new message that says it worked. */
  readonly success: boolean;
  /** The page asks for a second factor: not decided yet. */
  readonly challenge: boolean;
  /** The form is still there but was emptied. */
  readonly cleared: boolean;
  /** The picture has not changed for a while. */
  readonly settled: boolean;
}

export type Verdict = 'success' | 'failure' | 'pending';

const NEEDED = 70;

export function evaluateOutcome(s: OutcomeSignals): Verdict {
  // Once the site has moved on inside the same document, an error there is about something else
  const aboutForm = s.navigated || !s.formGone || !s.movedOn;
  if (s.error && aboutForm) return s.success ? 'pending' : 'failure';
  if (s.challenge) return 'pending';
  // An emptied sign-in form means a rejected password; an emptied change form means it was accepted
  const accepted = s.cleared && s.kind !== 'login';
  if (s.navigated && !s.formGone && !s.success) return 'failure';
  let score = 0;
  if (s.success) score += 50;
  if (s.formGone) score += 45;
  if (accepted) score += 45;
  if (s.movedOn) score += 30;
  if (s.settled) score += 25;
  if (!s.formGone && !accepted && !s.success) score -= 50;
  return score >= NEEDED ? 'success' : 'pending';
}
