export type RatingArtwork = { readonly filled?: string; readonly unfilled?: string };

/** Serializable rating data. An action prefix opts into editing via prefix + ':' + value. */
export type RatingModel = {
  readonly label: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly step?: number;
  readonly unranked?: number;
  readonly artwork?: Readonly<Partial<Record<number, RatingArtwork>>>;
  readonly actionPrefix?: string;
  readonly appearance?: 'pips';
  readonly keyStyle?: 'typewriter';
  readonly commit?: 'immediate';
  /** Changes the arrows from browsing to submitting one adjacent rating. */
  readonly arrows?: 'step';
  readonly stepFloor?: number;
  /** Module-authored previews. When provided, a key opens a confirmation before dispatch. */
  readonly choices?: Readonly<Partial<Record<number, {
    readonly description: string;
    readonly disabled?: boolean;
  }>>>;
};

/** Returns the decimal precision needed to display a configured number. */
function precision(value: number): number {
  const [digits, exponent = '0'] = value.toString().split('e');
  return Math.max(0, (digits.split('.')[1]?.length ?? 0) - Number(exponent));
}

/** Normalizes the range and provides indexed access without allocating the entire range. */
export function ratingRange({ min, max, step = 1, value, unranked }: RatingModel) {
  if (![min, max, step, value, unranked ?? 0].every(Number.isFinite) || min > max ||
      step <= 0 || (min !== max && min + step <= min) ||
      (unranked !== undefined && unranked >= min && unranked <= max)) {
    throw new RangeError('Rating needs a finite ascending range, positive step and distinct unranked value.');
  }
  const decimals = Math.max(precision(min), precision(step));
  /** Returns the value at the specified zero-based index. */
  const at = (index: number) => decimals <= 100
    ? Number((min + index * step).toFixed(decimals)) : min + index * step;
  let last = Math.floor((max - min) / step);
  if (!Number.isSafeInteger(last + 2)) throw new RangeError('Rating range is too large.');
  if (at(last + 1) <= max) last++;
  if (at(last) > max) last--;
  const index = value === unranked ? 0 : Math.round((value - min) / step);
  if (value !== unranked && (index < 0 || index > last || at(index) !== value)) {
    throw new RangeError('Current rating is not an available value.');
  }
  return { count: last + 1, index, at };
}

/** Finds adjacent selections, including the optional unranked value and editing floor. */
export function ratingSteps(model: RatingModel, range = ratingRange(model)) {
  const unranked = model.value === model.unranked;
  const higher = unranked ? range.at(0)
    : range.index < range.count - 1 ? range.at(range.index + 1) : undefined;
  const lower = unranked ? undefined
    : range.index > 0 ? range.at(range.index - 1) : model.unranked;
  return { higher, lower: lower !== undefined && lower >= (model.stepFloor ?? -Infinity)
    ? lower : undefined };
}

/** Selects a contiguous, centered window, plus isolated endpoints if there is room. */
export function ratingWindow(count: number, center: number, slots: number) {
  if (count <= slots) {
    return { start: 0, end: count - 1, first: false, last: false };
  }
  const capacity = Math.max(1, slots - 2);
  const width = capacity >= 7 ? capacity - 4 : capacity >= 5 ? capacity - 2 : capacity;
  const start = Math.max(0, Math.min(center - Math.floor(width / 2), count - width));
  const end = start + width - 1;
  const free = capacity - width;
  return { start, end, first: free >= 2 && start > 0,
    last: end < count - 1 && (free >= 4 || (free >= 2 && start === 0)) };
}
