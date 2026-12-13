// What a laboratory rat's bench can be asked about, in a rat's own words: its three stages, the channels of its two
// implants, what is marked over its traces, and the controls whose work is told otherwise than on a person's bench.
//
// As for a person, what a thing is is said in fixed words, with no number of this day's in them. What is true of one
// mark, its time and its length, is said beside them. The words for each channel name its filters, which a test holds
// to the implant's own file: the bench does not load the rat's engine to say them.

/** A rat's stages, by the names the rules score them with. */
export const RAT_STAGES = ['W', 'NREM', 'REM'] as const;
export type RatStage = (typeof RAT_STAGES)[number];

/** What each stage is called in plain words, the laboratory's term where it is another, and what it is. */
export const RAT_STAGE_NOTES: Readonly<Record<RatStage, { plain: string; term?: string; what: string }>> = {
  W: {
    plain: 'Awake',
    term: 'W',
    what: 'The rat is up and about, or resting with its eyes open. The neck’s muscles are busy, and while it moves theta runs: the hippocampus’s rhythm, six to nine waves a second, heard through the cortex above it. A rat wakes hundreds of times a day, most of them briefly, between bouts of sleep.'
  },
  NREM: {
    plain: 'Non-REM sleep',
    term: 'NREM',
    what: 'Most of a rat’s sleep. Slow waves fill the EEG, largest at the front and largest soon after lights-on, when the dark’s long wakes have built the pressure to sleep. Spindles come, and the neck is quieter than awake.'
  },
  REM: {
    plain: 'REM sleep',
    what: 'Theta runs, steady, while the neck is slack and the body is held still; twitches break through. A rat’s REM comes out of NREM sleep, about every ten minutes of sleep, and most of it late in the light.'
  }
};

/** The neck, whichever implant reads it. */
const NECK =
  'Two wires in the muscles of the neck. Busy while the rat is up and about, quieter in NREM sleep, and slack in REM sleep, when twitches break through and the heartbeat shows.';

/** What each channel of each implant is, by the implant's id and the channel's label. */
export const RAT_CHANNEL_NOTES: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  'rat-tethered': {
    'EEG Frontal':
      'A screw through the skull over the frontal cortex, 2 mm ahead of bregma, where the seams of the skull meet on top, and 2 mm to the side; read against a screw over the cerebellum. Slow waves and spindles are largest here, at the front. Filtered from 0.1 to 40 Hz.',
    'EEG Parietal':
      'A screw through the skull over the parietal cortex, 2 mm behind bregma, where the seams of the skull meet on top, and 2 mm to the side; read against a screw over the cerebellum. Theta, the hippocampus’s rhythm, is heard largest here, at the back. Filtered from 0.1 to 40 Hz.',
    'EMG Neck': `${NECK} Filtered from 10 to 100 Hz.`
  },
  'rat-telemetered': {
    'EEG Fr-Par':
      'Two screws through the skull, one over the frontal cortex 1.1 mm ahead of bregma, where the seams of the skull meet on top, and one over the parietal cortex 3 mm behind it; read one against the other, so it holds what differs between the front and the back. Filtered from 1 to 40 Hz.',
    'EMG Neck': `${NECK} Filtered from 10 to 50 Hz.`
  }
};

/** What is marked over a rat's traces. */
export const RAT_MARK_KINDS = ['spindle', 'twitch', 'tug'] as const;
export type RatMarkKind = (typeof RAT_MARK_KINDS)[number];

export const RAT_MARK_NOTES: Readonly<Record<RatMarkKind, { name: string; what: string }>> = {
  spindle: {
    name: 'Spindle',
    what: 'A burst of waves at 10 to 16 a second, lasting from under half a second to two, in NREM sleep, and largest at the front. Spindles come about eight a minute, and as a train in the moments before REM, while theta begins.'
  },
  twitch: {
    name: 'Twitch',
    what: 'A brief jerk of the neck’s muscles in REM sleep, while they are otherwise slack: a sharp burst on the neck’s trace.'
  },
  tug: {
    name: 'Tug on the cable',
    what: 'A rat on a tether pulls on its cable at times while it is up and about, and the screws see a slow swing, one to three seconds long. Most go past the amplifier’s range and are cut off there. A laboratory leaves such stretches out.'
  }
};

/** The controls of a rat's bench that do another thing than a person's of the same name, or that a person's has not. */
export const RAT_CONTROLS = ['play', 'speed', 'next-rem', 'sleeper', 'day', 'implant', 'files', 'link'] as const;
export type RatControl = (typeof RAT_CONTROLS)[number];

export const RAT_WHY: Readonly<Record<RatControl, { title: string; what: string }>> = {
  play: { title: 'Play or pause the day', what: 'The day runs like a recording: the traces, the ribbon and the clock move together.' },
  speed: {
    title: 'Change the speed',
    what: 'How fast the day runs: from the speed of a clock up to 600 times it. Played fast, a page of traces holds minutes.'
  },
  'next-rem': {
    title: 'Go to the next REM period',
    what: 'Goes to the start of the next stretch of REM sleep, as the rules score it. A rat’s REM comes about every ten minutes of sleep, most of it late in the light.'
  },
  sleeper: {
    title: 'Choose who is recorded',
    what: 'This laboratory rat, or one of six people, each with a night of their own.'
  },
  day: {
    title: 'Set up the day',
    what: 'Another day of the rat’s, and when its lights go on. A day runs 24 hours from lights-on: 12 of light, then 12 of dark.'
  },
  implant: {
    title: 'Choose the implant',
    what: 'What the day is recorded through: a tethered implant, three channels by a cable, or a telemetered one, two by radio. The day stays the same; an implant changes only what is picked up of it.'
  },
  files: {
    title: 'Save the day as files',
    what: 'The day as files to open in another program: the recording as EDF+, and tables of its stages.'
  },
  link: {
    title: 'Copy a link to this day',
    what: 'A link holds the day, its implant and the place in it. Whoever opens it sees the same day at the same moment.'
  }
};

/** How long a mark lasts, in words. */
export function lengthOf(seconds: number): string {
  return seconds < 1 ? `${Math.round(seconds * 1000)} milliseconds` : `${seconds.toFixed(1)} seconds`;
}
