// A trace has far more samples than the screen has columns. For drawing, each column of pixels
// needs only the lowest and the highest value that fall in it: a line from one to the other shows
// exactly what the eye could see of the samples themselves.

export interface Envelope {
  /** The lowest value in each column. */
  low: Float32Array;
  /** The highest value in each column. */
  high: Float32Array;
}

/**
 * The lowest and highest value of `samples` in each of `columns` equal stretches of time.
 * `first` and `count` choose the samples to show; a column that no sample falls in takes the
 * value of the sample just before it, so the line stays joined when there are fewer samples than
 * columns.
 */
export function envelope(samples: ArrayLike<number>, first: number, count: number, columns: number, into?: Envelope): Envelope {
  const out = into && into.low.length === columns ? into : { low: new Float32Array(columns), high: new Float32Array(columns) };
  if (count <= 0 || columns <= 0) {
    out.low.fill(0);
    out.high.fill(0);
    return out;
  }
  let last = samples[first] ?? 0;
  for (let column = 0; column < columns; column += 1) {
    const from = first + Math.floor((column * count) / columns);
    const to = first + Math.floor(((column + 1) * count) / columns);
    let low = last;
    let high = last;
    for (let i = from; i < to; i += 1) {
      const value = samples[i]!;
      if (value < low) low = value;
      if (value > high) high = value;
      last = value;
    }
    out.low[column] = low;
    out.high[column] = high;
  }
  return out;
}
