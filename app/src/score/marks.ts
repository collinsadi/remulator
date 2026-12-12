// Events marked by hand on a stretch being scored, and how they are graded against the events the
// engine made, as a scorer would count them: an arousal the rules score, breathing that stopped or
// grew shallow for long enough, a movement of a leg.

/** The kinds of event a scorer marks on a night's record, in the order they are offered. */
export const MARKABLE = ['arousal', 'apnea', 'hypopnea', 'limb-movement'] as const;
export type Markable = (typeof MARKABLE)[number];

/** What each kind is called. */
export const MARK_NAMES: Readonly<Record<Markable, string>> = {
  arousal: 'Arousal',
  apnea: 'Apnea',
  hypopnea: 'Hypopnea',
  'limb-movement': 'Leg movement'
};

/** What each kind is, in a line: what to look for to mark one. */
export const MARK_LOOK_FOR: Readonly<Record<Markable, string>> = {
  arousal: 'A sudden shift to faster waves, not spindles, for three seconds or more, after ten seconds of sleep.',
  apnea: 'The airflow falls by nine tenths or more, for ten seconds or more.',
  hypopnea: 'The airflow falls by three tenths or more for ten seconds or more, and the oxygen falls by 3 points or an arousal follows.',
  'limb-movement': 'A burst on a leg channel, from half a second to ten seconds long.'
};

/** An event marked by hand: its kind, and where it begins and ends, in seconds from lights out. */
export interface Mark {
  kind: Markable;
  start: number;
  end: number;
}

/** An event of the engine's, as a grade needs it. */
export interface Counted {
  kind: Markable;
  start: number;
  duration: number;
}

/**
 * The engine's events of a stretch that a scorer would mark: those of the kinds that are marked,
 * and of arousals only those the scoring rules count.
 */
export function countedOf(
  events: readonly { kind: string; start: number; duration: number; values: Readonly<Record<string, number>> }[]
): Counted[] {
  return events.flatMap((event) =>
    (MARKABLE as readonly string[]).includes(event.kind) && (event.kind !== 'arousal' || event.values.scored === 1)
      ? [{ kind: event.kind as Markable, start: event.start, duration: event.duration }]
      : []
  );
}

/** How the marks of one kind went. */
export interface MarkGrade {
  kind: Markable;
  /** How many the engine has in the stretch. */
  counted: number;
  /** How many of those a mark of the same kind lies over. */
  found: number;
  /** How many marks of the kind lie over none of the engine's. */
  extra: number;
}

export interface MarksGraded {
  /** One for each kind that was marked or that the engine has in the stretch, in the order of MARKABLE. */
  byKind: MarkGrade[];
  /** The engine's events that no mark of their kind lies over, in order. */
  missed: Counted[];
  /** The marks that lie over none of the engine's events of their kind, in order. */
  extra: Mark[];
}

const over = (mark: Mark, event: Counted): boolean =>
  mark.kind === event.kind && mark.start < event.start + Math.max(event.duration, 0.5) && mark.end > event.start;

/**
 * Grades marks against the engine's events of the same stretch. An event is found when a mark of
 * its kind lies over any part of it; a mark that lies over none is extra. Two marks over one event
 * (one on each side of a page's edge) find it once and neither is extra.
 */
export function gradeMarks(counted: readonly Counted[], marks: readonly Mark[]): MarksGraded {
  const byTime = <T extends { start: number }>(list: readonly T[]): T[] => [...list].sort((a, b) => a.start - b.start);
  const missed = byTime(counted.filter((event) => !marks.some((mark) => over(mark, event))));
  const extra = byTime(marks.filter((mark) => !counted.some((event) => over(mark, event))));
  const byKind = MARKABLE.flatMap((kind) => {
    const all = counted.filter((event) => event.kind === kind).length;
    const marked = marks.filter((mark) => mark.kind === kind).length;
    if (all === 0 && marked === 0) return [];
    return [
      {
        kind,
        counted: all,
        found: all - missed.filter((event) => event.kind === kind).length,
        extra: extra.filter((mark) => mark.kind === kind).length
      }
    ];
  });
  return { byKind, missed, extra };
}

/** A mark as it was kept: anything that is not one is no mark. */
export function markOf(kept: unknown): Mark | null {
  if (typeof kept !== 'object' || kept === null) return null;
  const { kind, start, end } = kept as Record<string, unknown>;
  if (!(MARKABLE as readonly unknown[]).includes(kind)) return null;
  if (typeof start !== 'number' || typeof end !== 'number' || !Number.isFinite(start) || !Number.isFinite(end)) return null;
  if (start < 0 || end <= start) return null;
  return { kind: kind as Markable, start, end };
}
