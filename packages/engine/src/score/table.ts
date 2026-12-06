// A list of events of one kind, kept as columns of numbers: compact, quick to search by time, and
// cheap to hand from a Worker to the page.

export interface EventTable<K extends string = string> {
  readonly names: readonly K[];
  count: number;
  /** One column per name. Only the first `count` entries of each are in use. */
  columns: Record<K, Float64Array>;
  /** The longest duration in the table, so a search by time knows how far back to look. */
  longest: number;
}

export function createTable<K extends string>(names: readonly K[], capacity = 256): EventTable<K> {
  const columns = {} as Record<K, Float64Array>;
  for (const name of names) columns[name] = new Float64Array(capacity);
  return { names, count: 0, columns, longest: 0 };
}

/** Adds an event and returns its place in the table. Events are added in order of their start. */
export function addEvent<K extends string>(table: EventTable<K>, event: Record<K, number>): number {
  const at = table.count;
  const first = table.columns[table.names[0]!];
  if (at === first.length) {
    for (const name of table.names) {
      const grown = new Float64Array(first.length * 2);
      grown.set(table.columns[name]);
      table.columns[name] = grown;
    }
  }
  for (const name of table.names) table.columns[name][at] = event[name];
  const duration = (event as Record<string, number>).duration;
  if (duration !== undefined && duration > table.longest) table.longest = duration;
  table.count = at + 1;
  return at;
}

/** The place of the first event that starts at or after a time. */
export function firstFrom(table: EventTable<'start' | string>, time: number): number {
  const start = table.columns.start!;
  let low = 0;
  let high = table.count;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (start[middle]! < time) low = middle + 1;
    else high = middle;
  }
  return low;
}

/** The places of the events that overlap a stretch of time, as [first, end): `end` is one past the last. */
export function overlapping(table: EventTable<'start' | string>, from: number, to: number): [number, number] {
  let first = firstFrom(table, from - table.longest);
  const start = table.columns.start!;
  const duration = (table.columns as Record<string, Float64Array>).duration;
  if (duration) while (first < table.count && start[first]! + duration[first]! <= from) first += 1;
  return [first, firstFrom(table, to)];
}

/** A copy that holds only the events that start at or before a time. */
export function keepUpTo<K extends string>(table: EventTable<K>, time: number): EventTable<K> {
  const start = (table.columns as Record<string, Float64Array>).start!;
  let count = firstFrom(table as EventTable<string>, time);
  while (count < table.count && start[count]! <= time) count += 1;
  const copy = createTable(table.names, Math.max(256, count * 2));
  for (const name of table.names) copy.columns[name].set(table.columns[name].subarray(0, count));
  copy.count = count;
  const duration = (copy.columns as Record<string, Float64Array>).duration;
  if (duration) for (let i = 0; i < count; i += 1) if (duration[i]! > copy.longest) copy.longest = duration[i]!;
  return copy;
}
