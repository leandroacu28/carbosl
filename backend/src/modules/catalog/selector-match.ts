/**
 * Filtering and faceting of the product selector. Pure on purpose: the
 * service loads the candidates and this module decides which ones match and
 * how many would match each facet value.
 *
 * Faceting is disjunctive: the count of a facet value is computed with every
 * filter applied except the ones of its own facet, so the advisor sees how
 * many products each choice would give. Tags are OR within a dimension and
 * AND across dimensions; options are OR within an attribute.
 */

import type { NumericQualifier } from './numeric-value';

/** Bounds of a numeric sheet value, as stored. */
export interface NumericBounds {
  qualifier: NumericQualifier;
  min: number | null;
  max: number | null;
}

export interface Candidate {
  id: number;
  tagIds: ReadonlySet<number>;
  /** Numeric values of the current revision, by attribute. */
  numbers: ReadonlyMap<number, NumericBounds>;
  /** Chosen option of the current revision, by attribute. */
  options: ReadonlyMap<number, number>;
}

export interface NumericFilter {
  attributeId: number;
  /** Inclusive; omitted for no lower bound. */
  min?: number;
  /** Inclusive; omitted for no upper bound. */
  max?: number;
}

export interface Criteria {
  /** Selected tags by dimension; empty sets filter nothing. */
  tags: ReadonlyMap<number, ReadonlySet<number>>;
  /** At most one filter per attribute. */
  numeric: readonly NumericFilter[];
  /** Selected options by attribute; empty sets filter nothing. */
  options: ReadonlyMap<number, ReadonlySet<number>>;
}

/** Filter left out when computing a facet. */
export type Exclusion =
  | { kind: 'tags'; dimensionId: number }
  | { kind: 'option'; attributeId: number }
  | { kind: 'numeric'; attributeId: number };

/**
 * Whether the value can fall within [min, max]. EQ is a point, RANGE a
 * closed interval, GT (v, +∞) and LT (−∞, v). A value that does not apply
 * (--) or is missing never matches, since nothing says it qualifies.
 */
export function overlaps(
  value: NumericBounds | undefined,
  { min, max }: Pick<NumericFilter, 'min' | 'max'>,
): boolean {
  if (!isUsable(value)) {
    return false;
  }
  const low = min ?? -Infinity;
  const high = max ?? Infinity;
  switch (value.qualifier) {
    case 'EQ':
    case 'RANGE':
      return value.min! <= high && value.max! >= low;
    case 'GT':
      return high > value.min!;
    case 'LT':
      return low < value.max!;
    default:
      return false;
  }
}

/** A value with at least one bound, i.e. present and not "--". */
export function isUsable(
  value: NumericBounds | undefined,
): value is NumericBounds {
  return (
    value !== undefined &&
    value.qualifier !== 'NOT_APPLICABLE' &&
    (value.min !== null || value.max !== null)
  );
}

export function matches(
  candidate: Candidate,
  criteria: Criteria,
  except?: Exclusion,
): boolean {
  for (const [dimensionId, selected] of criteria.tags) {
    if (except?.kind === 'tags' && except.dimensionId === dimensionId) {
      continue;
    }
    if (selected.size > 0 && !hasAny(candidate.tagIds, selected)) {
      return false;
    }
  }
  for (const [attributeId, selected] of criteria.options) {
    if (except?.kind === 'option' && except.attributeId === attributeId) {
      continue;
    }
    const chosen = candidate.options.get(attributeId);
    if (selected.size > 0 && (chosen === undefined || !selected.has(chosen))) {
      return false;
    }
  }
  for (const filter of criteria.numeric) {
    if (except?.kind === 'numeric' && except.attributeId === filter.attributeId) {
      continue;
    }
    if (!overlaps(candidate.numbers.get(filter.attributeId), filter)) {
      return false;
    }
  }
  return true;
}

function hasAny(set: ReadonlySet<number>, wanted: ReadonlySet<number>): boolean {
  for (const id of wanted) {
    if (set.has(id)) {
      return true;
    }
  }
  return false;
}

/** How many candidates have each tag of the dimension. */
export function countTags(
  candidates: readonly Candidate[],
  criteria: Criteria,
  dimensionId: number,
  tagIds: readonly number[],
): Map<number, number> {
  const counts = new Map(tagIds.map((id) => [id, 0]));
  for (const candidate of candidates) {
    if (!matches(candidate, criteria, { kind: 'tags', dimensionId })) {
      continue;
    }
    for (const id of candidate.tagIds) {
      const count = counts.get(id);
      if (count !== undefined) {
        counts.set(id, count + 1);
      }
    }
  }
  return counts;
}

/** How many candidates chose each option of the attribute. */
export function countOptions(
  candidates: readonly Candidate[],
  criteria: Criteria,
  attributeId: number,
  optionIds: readonly number[],
): Map<number, number> {
  const counts = new Map(optionIds.map((id) => [id, 0]));
  for (const candidate of candidates) {
    if (!matches(candidate, criteria, { kind: 'option', attributeId })) {
      continue;
    }
    const chosen = candidate.options.get(attributeId);
    const count = chosen === undefined ? undefined : counts.get(chosen);
    if (count !== undefined) {
      counts.set(chosen!, count + 1);
    }
  }
  return counts;
}

export interface NumericSummary {
  /** Lowest bound among the usable values; null when there are none. */
  min: number | null;
  /** Highest bound among the usable values; null when there are none. */
  max: number | null;
  /** Candidates with a usable value. */
  count: number;
  /** Candidates whose value is missing or does not apply. */
  missing: number;
}

/**
 * Spread of the attribute among the candidates that match the other filters.
 * Open bounds (> 99) contribute the bound they have.
 */
export function summarizeNumeric(
  candidates: readonly Candidate[],
  criteria: Criteria,
  attributeId: number,
): NumericSummary {
  const summary: NumericSummary = { min: null, max: null, count: 0, missing: 0 };
  for (const candidate of candidates) {
    if (!matches(candidate, criteria, { kind: 'numeric', attributeId })) {
      continue;
    }
    const value = candidate.numbers.get(attributeId);
    if (!isUsable(value)) {
      summary.missing += 1;
      continue;
    }
    summary.count += 1;
    const low = value.min ?? value.max!;
    const high = value.max ?? value.min!;
    summary.min = summary.min === null ? low : Math.min(summary.min, low);
    summary.max = summary.max === null ? high : Math.max(summary.max, high);
  }
  return summary;
}

/**
 * Candidates that match every other filter but are dropped by the numeric
 * filter of the attribute only because they have no usable value.
 */
export function countExcludedForMissingData(
  candidates: readonly Candidate[],
  criteria: Criteria,
  attributeId: number,
): number {
  return candidates.filter(
    (candidate) =>
      !isUsable(candidate.numbers.get(attributeId)) &&
      matches(candidate, criteria, { kind: 'numeric', attributeId }),
  ).length;
}
