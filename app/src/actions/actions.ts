// Everything a visitor can do to the night and the page, as one list. The dock, the transport
// and the tools of the trace deck each do some of it at a press; the palette reaches all of it
// by typing; a key does some of it from anywhere. Whichever way it is asked for, the same
// function does it.

export interface ActionInfo {
  id: string;
  /** What it does, as the palette lists it. */
  title: string;
  /** Other words someone might type for it. */
  words?: string;
  /** The key that does it from anywhere on the page, where it has one. */
  key?: string;
  /**
   * Where on the page the same thing is done at a press: the dock; the transport, or the plus at its end; the tools
   * over the traces; the buttons at the top; Settings; a sheet the dock opens (Night, Band), or that the Night sheet
   * opens (Files); or the fitting room's steps.
   */
  where: 'dock' | 'transport' | 'plus' | 'deck' | 'top' | 'settings' | 'night' | 'band' | 'files' | 'steps';
  /**
   * True for one done only while a night is scored by hand. It may share its key with one that is
   * never done then: whichever of the two is offered does it.
   */
  scoring?: true;
}

export const ACTIONS = [
  { id: 'sleeper', title: 'Choose the sleeper', words: 'who person age hair', where: 'dock' },
  { id: 'band', title: 'Choose the band, and how it is worn', words: 'device headband fit electrodes contact', where: 'dock' },
  { id: 'night', title: 'Set up the night', words: 'bedtime alarm condition apnea insomnia alcohol coffee room noise', where: 'dock' },
  {
    id: 'neurons',
    title: 'Turn groups of neurons down or up',
    words:
      'brain switches switchboard orexin adenosine caffeine noradrenaline serotonin histamine preoptic clock transmitter mechanism narcolepsy',
    where: 'dock'
  },
  {
    id: 'dreams',
    title: 'Dreams: what the sleeper lives through',
    words: 'dream dreaming wake ask report lucid signal question answer experience hot zone',
    where: 'dock'
  },
  { id: 'another', title: 'Make another night of the same sleeper', words: 'new different seed number again dice', where: 'night' },
  {
    id: 'beside',
    title: 'Put this night beside another',
    words: 'side by side what if branch compare mask cpap before after next healthy difference',
    where: 'night'
  },
  {
    id: 'files',
    title: 'Save this night as files',
    words: 'export download save file files edf bdf csv json recording hypnogram events scenario mne',
    where: 'night'
  },
  {
    id: 'stream',
    title: 'Stream this night live to a program on this computer',
    words: 'live stream lsl lab streaming layer bridge developer detector code cue closed loop websocket localhost real time',
    where: 'files'
  },
  { id: 'learn', title: 'Take a lesson', words: 'learn lessons teach course study explain', where: 'dock' },
  {
    id: 'score',
    title: 'Score the night yourself',
    words: 'scoring stages epochs grade kappa practise hypnogram mystery case condition',
    where: 'dock'
  },
  {
    id: 'fitting-room',
    title: 'Go to the fitting room',
    words: 'awake sit up seated checks alpha clench jaw try on before sleep studio',
    where: 'band'
  },
  // The fitting room's steps: who sleeps, the band, and the checks before the night.
  { id: 'go-on', title: 'Go on with the sleeper chosen, to put a band on', words: 'next continue choose', where: 'steps' },
  { id: 'back-to-sleepers', title: 'Back to choosing who sleeps', words: 'previous sleeper choose', where: 'steps' },
  { id: 'fit', title: 'Fit the band', words: 'put on wear next checks', where: 'steps' },
  { id: 'ask-eyes-closed', title: 'Ask the sleeper to close their eyes', words: 'check shut alpha', where: 'steps' },
  { id: 'ask-eyes-open', title: 'Ask the sleeper to open their eyes', words: 'check', where: 'steps' },
  { id: 'ask-look-left', title: 'Ask the sleeper to look left', words: 'check eye movement', where: 'steps' },
  { id: 'ask-look-right', title: 'Ask the sleeper to look right', words: 'check eye movement', where: 'steps' },
  { id: 'ask-blink', title: 'Ask the sleeper to blink', words: 'check', where: 'steps' },
  { id: 'ask-clench', title: 'Ask the sleeper to clench their jaw', words: 'check teeth chin muscle', where: 'steps' },
  { id: 'good-night', title: 'Say good night: the night begins, or goes on', words: 'start begin sleep slide back', where: 'steps' },
  { id: 'play', title: 'Play or pause the night', words: 'start stop', key: ' ', where: 'transport' },
  { id: 'speed', title: 'Change the speed', words: 'faster slower rate play', key: 's', where: 'transport' },
  { id: 'next-rem', title: 'Go to the next REM period', words: 'dream jump', key: 'r', where: 'transport' },
  { id: 'sound', title: 'Make a sound in the room, here', words: 'noise cue door', key: 'n', where: 'plus' },
  { id: 'wake', title: 'Wake the sleeper, here', words: 'awakening call rouse get up', where: 'plus' },
  { id: 'stop-breath', title: 'Stop a breath, here', words: 'apnea breathing throat closes obstructive choke', where: 'plus' },
  { id: 'kick', title: 'Kick a leg, here', words: 'limb movement jerk twitch', where: 'plus' },
  { id: 'grind', title: 'Grind the teeth, here', words: 'bruxism jaw clench', where: 'plus' },
  { id: 'talk', title: 'Talk in sleep, here', words: 'sleep talking mutter speak', where: 'plus' },
  { id: 'roll', title: 'Roll the sleeper over, here', words: 'turn position side back move', where: 'plus' },
  { id: 'mask', title: 'Put the mask on or take it off, here', words: 'cpap pressure air apnea treatment', where: 'plus' },
  {
    id: 'listen',
    title: 'Listen to the room, or stop',
    words: 'hear audio loudspeaker volume mute breathing snoring gasp',
    key: 'l',
    where: 'transport'
  },
  { id: 'back', title: 'Go back a page', words: 'previous earlier', key: 'ArrowLeft', where: 'transport' },
  { id: 'forward', title: 'Go forward a page', words: 'next later on', key: 'ArrowRight', where: 'transport' },
  { id: 'say-w', title: 'Score this page W, awake', words: 'stage wake', key: 'w', where: 'transport', scoring: true },
  { id: 'say-n1', title: 'Score this page N1, light sleep', words: 'stage one', key: '1', where: 'transport', scoring: true },
  { id: 'say-n2', title: 'Score this page N2, settled sleep', words: 'stage two', key: '2', where: 'transport', scoring: true },
  { id: 'say-n3', title: 'Score this page N3, deep sleep', words: 'stage three slow wave', key: '3', where: 'transport', scoring: true },
  { id: 'say-r', title: 'Score this page R, REM sleep', words: 'stage dream', key: 'r', where: 'transport', scoring: true },
  { id: 'hint', title: 'A hint for this page', words: 'help clue score', key: 'h', where: 'transport', scoring: true },
  {
    id: 'mark-event',
    title: 'Mark an event on this page',
    words: 'arousal apnea hypopnea leg movement event drag',
    key: 'e',
    where: 'transport',
    scoring: true
  },
  {
    id: 'undo',
    title: 'Take back the last stage said or event marked',
    words: 'undo score mistake',
    key: 'z',
    where: 'transport',
    scoring: true
  },
  { id: 'grade', title: 'Grade what is scored', words: 'score result kappa agreement', key: 'g', where: 'transport', scoring: true },
  { id: 'stop-scoring', title: 'Stop scoring', words: 'score leave end', where: 'transport', scoring: true },
  { id: 'page', title: 'Page length: 30 s or 10 s', words: 'zoom thirty ten seconds epoch', key: 'p', where: 'deck' },
  { id: 'larger', title: 'Draw the traces larger', words: 'gain zoom amplitude taller', key: '+', where: 'deck' },
  { id: 'smaller', title: 'Draw the traces smaller', words: 'gain zoom amplitude', key: '-', where: 'deck' },
  { id: 'marks', title: 'Mark what happened, or hide the marks', words: 'events spindles annotations', key: 'm', where: 'deck' },
  { id: 'polarity', title: 'Draw negative up, or positive up', words: 'invert flip upside direction', key: 'u', where: 'deck' },
  { id: 'why', title: 'Say why this stage, or say it in plain words', words: 'rule reason scoring explain epoch', where: 'deck' },
  { id: 'tools', title: 'Show every tool over the traces, or fewer', words: 'more page length polarity', where: 'deck' },
  { id: 'compare', title: 'Compare with the sleep laboratory', words: 'psg reference beside', key: 'c', where: 'top' },
  {
    id: 'look',
    title: 'Move the camera to its next place',
    words: 'look view angle eyes face bed shoulder side ear head',
    key: 'v',
    where: 'top'
  },
  {
    id: 'sites',
    title: 'See the standard sites through the head',
    words: 'electrodes positions places ten twenty x-ray skull see-through',
    key: 'x',
    where: 'top'
  },
  {
    id: 'inside',
    title: 'See inside the head',
    words: 'brain cortex patches regions slow wave spindle alpha model',
    key: 'i',
    where: 'top'
  },
  { id: 'link', title: 'Copy a link to this night', words: 'share address', where: 'top' },
  { id: 'copilot', title: 'Ask the Copilot', words: 'assistant question explain chat model key', where: 'top' },
  { id: 'settings', title: 'Open Settings', words: 'preferences plain look', where: 'top' },
  { id: 'guide', title: 'Take the guided night', words: 'tour explain help show me', where: 'settings' },
  { id: 'level-beginner', title: 'Level: Beginner', words: 'plain words simple new fewer easy', where: 'settings' },
  { id: 'level-expert', title: 'Level: Expert', words: 'laboratory conventions everything advanced', where: 'settings' }
] as const satisfies readonly ActionInfo[];

export type ActionId = (typeof ACTIONS)[number]['id'];

/** How a key is written beside an action. */
export function keyName(key: string): string {
  return key === ' ' ? 'Space' : key === 'ArrowLeft' ? '←' : key === 'ArrowRight' ? '→' : key.toUpperCase();
}

/**
 * The actions that answer to what was typed, best first. Every word typed has to be found in an
 * action's title or its other words; one that begins a word of the title counts for more.
 */
export function matching<Action extends ActionInfo>(typed: string, among: readonly Action[]): Action[] {
  const wanted = typed.toLowerCase().split(/\s+/).filter(Boolean);
  if (wanted.length === 0) return [...among];
  const scored: { action: Action; score: number; place: number }[] = [];
  among.forEach((action, place) => {
    const title = action.title.toLowerCase();
    const all = `${title} ${action.words ?? ''}`;
    let score = 0;
    for (const word of wanted) {
      if (!all.includes(word)) return;
      score += title.split(/\s+/).some((part) => part.startsWith(word)) ? 2 : title.includes(word) ? 1 : 0;
    }
    scored.push({ action, score, place });
  });
  return scored.sort((a, b) => b.score - a.score || a.place - b.place).map(({ action }) => action);
}
