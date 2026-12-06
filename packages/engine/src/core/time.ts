// Clock times and the length of a night.

/** Hours since midnight for a clock time written as "23:00". */
export function clockHours(text: string): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec(text);
  if (!match) throw new RangeError(`A clock time is written like 23:00, not "${text}".`);
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) throw new RangeError(`"${text}" is not a time of day.`);
  return hours + minutes / 60;
}

/** Seconds from one clock time to the next time the clock shows the other. */
export function secondsBetween(from: string, to: string): number {
  let hours = clockHours(to) - clockHours(from);
  if (hours <= 0) hours += 24;
  return Math.round(hours * 3600);
}

/** A clock time as "03:10:25", for a number of seconds after a clock time. */
export function clockAt(start: string, seconds: number): string {
  const total = Math.floor(clockHours(start) * 3600 + seconds) % 86400;
  const pad = (value: number) => (value < 10 ? `0${value}` : `${value}`);
  return `${pad(Math.floor(total / 3600))}:${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`;
}
