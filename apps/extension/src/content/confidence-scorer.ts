/**
 * ConfidenceScorer: collects weighted evidence per label and turns it into scores from 0 to 100.
 *
 * Each piece of evidence is worth 0–100 on its own. Independent pieces add up without ever passing
 * 100 (1 − Π(1 − wᵢ)), so two weak hints beat one, and no number of weak hints beats certainty.
 */

export interface Ranked<T extends string> {
  readonly label: T;
  /** 0–100, rounded. */
  readonly score: number;
  /** What it was based on, for tests and debugging. Never contains field values. */
  readonly signals: readonly string[];
}

export class ConfidenceScorer<T extends string> {
  readonly #doubt = new Map<T, number>();
  readonly #signals = new Map<T, string[]>();

  add(label: T, weight: number, signal: string): this {
    const w = Math.min(Math.max(weight, 0), 100) / 100;
    this.#doubt.set(label, (this.#doubt.get(label) ?? 1) * (1 - w));
    const list = this.#signals.get(label);
    if (list) list.push(signal);
    else this.#signals.set(label, [signal]);
    return this;
  }

  score(label: T): number {
    return Math.round((1 - (this.#doubt.get(label) ?? 1)) * 100);
  }

  /** Every label with evidence, best first. Ties keep the order the labels were first seen in. */
  ranked(): Ranked<T>[] {
    return [...this.#doubt.keys()]
      .map((label) => ({ label, score: this.score(label), signals: this.#signals.get(label) ?? [] }))
      .sort((a, b) => b.score - a.score);
  }
}
