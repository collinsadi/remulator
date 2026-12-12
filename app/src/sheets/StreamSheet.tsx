// The night streamed live to a program on this computer, for developers. The bridge, a small
// Python program, republishes it as Lab Streaming Layer, shaped like the device's own streams. The
// sheet says what the browser will ask before it asks, connects on a press, and says what the
// browser answered. A program can send a sound back through the bridge: the sleeper hears it, and
// the night on show gains it while it is still the night being streamed.
import { Cable, Square } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { deviceById, type UserEvent } from '@remulator/engine';
import { Icon } from '@/components/Icon';
import {
  BRIDGE_ADDRESS,
  bridgeAddress,
  LET_THROUGH_NOTE,
  NOT_LET_THROUGH_NOTE,
  permissionOf,
  startLive,
  streamNote,
  type Heard,
  type LiveStream,
  type LiveState,
  type Permission,
  type StreamNote
} from '@/engine/stream';
import { SOURCE } from '@/lib/site';
import { configOf, hoursInBed, lensOf, withEvent, type Setup } from '@/session/setup';
import { Row } from '@/ui/controls';
import { Aside } from '@/ui/Hint';
import { More } from '@/ui/More';
import { Sheet } from '@/ui/Sheet';

interface StreamSheetProps {
  open: boolean;
  onClose(): void;
  /** The visitor's night, as it is now. */
  setup: Setup;
  /** The moment the night is at. */
  moment(): number;
  /** The time of day at a second of the night. */
  clock(second: number): string;
  /** Plays the night on show from a second, at its real pace: the stream has begun there. */
  onFollow(second: number): void;
  /** Adds a cue the stream played to the night on show, if that is still `streamed`, the night as the stream has it. */
  onCue(streamed: Setup, event: UserEvent): void;
}

const BUTTON =
  'flex h-11 shrink-0 items-center gap-2 rounded-full bg-track px-4 text-small font-medium text-fg hover:bg-track-raised disabled:opacity-40';
const FIELD = 'h-11 w-full min-w-0 rounded-full border border-line bg-track px-4 text-body text-fg';
const LINK = 'inline-flex min-h-11 items-center text-fg-soft underline underline-offset-2 hover:text-fg';
const CODE = 'rounded bg-track px-1 font-mono text-[0.92em]';
const BRIDGE = `${SOURCE}/blob/main/tools/bridge/bridge.py`;
/** Cues listed, the latest first. */
const LISTED = 12;

/** What came of a cue, in the words the deck has for a sound. */
const OUTCOME: Record<Heard['outcome'], string> = {
  nothing: 'the sleeper did not stir',
  'k-complex': 'the sleeper answered with a K-complex and slept on',
  arousal: 'it caused an arousal',
  awakening: 'it woke the sleeper',
  awake: 'the sleeper was already awake'
};

const going = (state: LiveState | null): boolean =>
  state !== null && (state.status === 'connecting' || state.status === 'pairing' || state.status === 'streaming');

/** Two states the sheet shows alike: it is drawn again for a new second sent, not for every block. */
function alike(a: LiveState | null, b: LiveState): boolean {
  if (!a || a.status !== b.status) return false;
  if (a.status === 'streaming' && b.status === 'streaming') return Math.floor(a.sent) === Math.floor(b.sent) && a.cues === b.cues;
  return a.status === 'connecting' || a.status === 'pairing';
}

export function StreamSheet({ open, onClose, setup, moment, clock, onFollow, onCue }: StreamSheetProps) {
  const [code, setCode] = useState('');
  const [address, setAddress] = useState(BRIDGE_ADDRESS);
  const [state, setState] = useState<LiveState | null>(null);
  const [heard, setHeard] = useState<Heard[]>([]);
  const [permission, setPermission] = useState<Permission | null>(null);
  const live = useRef<LiveStream | null>(null);
  // What the stream began with: where, the band, and the night as the stream has it, its cues added.
  const [began, setBegan] = useState<{ start: number; device: string } | null>(null);
  // Kept twice: in a ref for the cue that comes next, and as state for the sheet to show.
  const streamed = useRef<Setup | null>(null);
  const [streamedShown, setStreamedShown] = useState<Setup | null>(null);

  // The moment, read twice a second while the sheet is open: the stream starts where the night is.
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!open) return;
    const every = window.setInterval(() => setTick((count) => count + 1), 500);
    return () => window.clearInterval(every);
  }, [open]);

  // What the browser says of letting this site reach this computer, and any change to it.
  useEffect(() => {
    if (!open) return;
    let gone = false;
    let watched: PermissionStatus | null = null;
    const heardOf = (): void => setPermission(watched?.state ?? null);
    void permissionOf().then((status) => {
      if (gone || !status) return;
      watched = status;
      heardOf();
      status.addEventListener('change', heardOf);
    });
    return () => {
      gone = true;
      watched?.removeEventListener('change', heardOf);
    };
  }, [open]);

  // Leaving the Studio ends the stream.
  useEffect(() => () => live.current?.stop('The page was left.'), []);

  const seconds = hoursInBed(setup.night) * 3600;
  const startAt = Math.max(0, Math.min(Math.floor((open ? moment() : 0) / 4) * 4, Math.floor(seconds / 4) * 4 - 4));
  const local = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  const busy = going(state);
  const sound = bridgeAddress(address);

  const connect = (): void => {
    const start = startAt;
    const device = setup.deviceId;
    streamed.current = setup;
    setStreamedShown(setup);
    setBegan({ start, device });
    setHeard([]);
    setState(null);
    let followed = false;
    live.current = startLive({
      address,
      code: code.trim(),
      config: configOf(setup),
      lens: lensOf(setup),
      start,
      clock,
      onState: (next) => {
        if (next.status === 'streaming' && !followed) {
          followed = true;
          onFollow(start);
        }
        setState((now) => (alike(now, next) ? now : next));
      },
      onCue: (cue) => {
        const event: UserEvent = { kind: 'sound', at: cue.at, loudnessDb: cue.loudnessDb };
        const before = streamed.current;
        if (before) {
          onCue(before, event);
          streamed.current = withEvent(before, event);
          setStreamedShown(streamed.current);
        }
        setHeard((now) => [cue, ...now].slice(0, LISTED));
      }
    });
  };
  const stop = (): void => live.current?.stop('Stopped from the page.');

  const device = deviceById(began?.device ?? setup.deviceId);
  const drifted = busy && streamedShown !== null && JSON.stringify(streamedShown) !== JSON.stringify(setup);
  const said = ((): string => {
    if (!state) return '';
    switch (state.status) {
      case 'connecting':
        return 'Connecting to the bridge, and making the night…';
      case 'pairing':
        return 'Connected. The bridge is checking the pairing code…';
      case 'streaming': {
        // The first stream by name and the rest by number: a band's other sensors, or the laboratory's
        // nine kinds of signal, would not fit on a line. The bridge prints every name.
        const [first, ...others] = state.names;
        const more = others.length === 0 ? '' : ` and ${others.length} more ${others.length === 1 ? 'stream' : 'streams'}`;
        const named = first ? ` as ${first}${more}` : '';
        return `Streaming${named}. Sent up to ${clock((began?.start ?? 0) + state.sent)}.`;
      }
      case 'ended':
        return `The stream ended. ${state.reason}`;
      case 'refused':
        return state.message;
      case 'failed':
        return state.message;
    }
  })();
  // A refusal is said wherever it was given; a copy served from this computer is asked nothing.
  const browser: StreamNote =
    permission === 'denied'
      ? NOT_LET_THROUGH_NOTE
      : permission === 'granted' && !local
        ? LET_THROUGH_NOTE
        : streamNote(navigator.userAgent, local);

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Live stream"
      about="This night, sample by sample, to a program on this computer."
      note="For developers. The bridge, a small program run on this computer, republishes the stream as Lab Streaming Layer, shaped like the device’s own streams: code written against it reads the real device the same way. A program can send a sound back through the bridge, and the sleeper hears it."
    >
      <div data-stream="">
        <Row label="The bridge" does="A Python program, run with uv. It prints a pairing code, and where a program sends cues.">
          <p className="text-small text-fg">
            <a href={BRIDGE} target="_blank" rel="noreferrer" className={LINK}>
              bridge.py
            </a>
            , then <code className={CODE}>uv run bridge.py</code>
          </p>
        </Row>
        <Row label="Pairing code" does="The code the bridge printed as it started.">
          <input
            aria-label="Pairing code"
            className={`${FIELD} max-w-48`}
            value={code}
            inputMode="numeric"
            autoComplete="off"
            spellCheck={false}
            maxLength={32}
            disabled={busy}
            onChange={(event) => setCode(event.target.value.replace(/\s/g, ''))}
            data-stream-code=""
          />
        </Row>
        <Aside
          more={
            busy && began
              ? 'The time of the night the stream began at, on the night’s own clock. It goes on at the device’s own pace.'
              : 'Where the night on show is now: the stream begins at the start of the four seconds it is in.'
          }
          about="About where the stream begins"
          look="py-2 text-small text-fg"
          name="stream-from"
        >
          {busy && began ? `${deviceById(began.device).name}, from ${clock(began.start)}.` : `${device.name}, from ${clock(startAt)}.`}
        </Aside>
        <Aside
          more={browser.more}
          about="About this browser and the bridge"
          look={`py-2 text-small ${permission === 'denied' ? 'text-amber-text' : 'text-fg-2'}`}
          name="stream-browser"
        >
          {browser.line}
        </Aside>
        <div className="flex flex-wrap items-center gap-3 pb-3.5">
          {busy ? (
            <button type="button" onClick={stop} className={BUTTON} data-stream-stop="">
              <Icon as={Square} />
              Stop
            </button>
          ) : (
            <button type="button" onClick={connect} disabled={!code || !sound} className={BUTTON} data-stream-connect="">
              <Icon as={Cable} />
              Connect
            </button>
          )}
        </div>
        <p role="status" className="text-small text-fg" data-stream-said="">
          {said}
        </p>
        {drifted && (
          <Aside
            more="The night on show is no longer the one being streamed. The stream goes on as it began, and its cues are not added to the night on show."
            about="About the night on show"
            look="py-2 text-small text-fg-2"
            name="stream-drifted"
          >
            The night on show is not the one streamed.
          </Aside>
        )}
        {heard.length > 0 && (
          <ul className="py-2 text-small text-fg" aria-label="Cues the bridge passed on" data-stream-cues="">
            {heard.map((cue) => (
              <li key={`${cue.id} ${cue.at}`} className="py-0.5 tabular-nums">
                A sound of {cue.loudnessDb} dB at {clock(cue.at)} ({cue.id}): {OUTCOME[cue.outcome]}.
              </li>
            ))}
          </ul>
        )}
        <More>
          <Row label="Address" does={`Where the bridge listens. It is ${BRIDGE_ADDRESS} unless it was started with another port.`}>
            <input
              aria-label="Address"
              className={FIELD}
              value={address}
              spellCheck={false}
              disabled={busy}
              onChange={(event) => setAddress(event.target.value.trim())}
            />
          </Row>
          {!sound && <p className="text-small text-amber-text">The bridge listens on this computer: ws://127.0.0.1, and a port.</p>}
        </More>
      </div>
    </Sheet>
  );
}
