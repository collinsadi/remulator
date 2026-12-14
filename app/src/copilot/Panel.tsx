// The Copilot's panel: the conversation, the proposals, what each answer cost and what was sent,
// and where the Copilot's answers come from. It lies beside the night and does not cover it: what
// the Copilot finds, the night goes to. It loads, with the rest of the Copilot, the first time it is
// opened. Without a key it is a conversation all the same: what is typed is done as the palette
// does it, in the simulator's own words, until a key is set up.

import { X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent } from 'react';
import { Icon } from '@/components/Icon';
import { keepNoteClosed, noteClosed } from '@/lib/visited';
import { NOT_A_DIAGNOSIS } from '@/sheets/given';
import { ChoiceRow, PickRow, SwitchRow } from '@/ui/controls';
import { Aside } from '@/ui/Hint';
import { bridgeOf, type Live } from './bridge.ts';
import { CAPS, createBudget, dollars, type Budget } from './budget.ts';
import { choices, type Choices } from './choices.ts';
import { Connect } from './Connect.tsx';
import { createKeyless } from './keyless.ts';
import { SENT_LINE, type Disclosure } from './context.ts';
import { keys } from './key/keys.ts';
import { onThisComputer } from './local.ts';
import { CHECKED, MAIN_MODELS, QUICK, modelById } from './models.ts';
import { PANEL_PLACE } from './place.ts';
import { PlanCard } from './PlanCard.tsx';
import { ProposalCard } from './ProposalCard.tsx';
import { chatProvider, OPENROUTER } from './providers/chat.ts';
import type { Provider } from './providers/types.ts';
import { createCopilot, type Bridge, type Copilot, type CopilotState, type Entry, type Served } from './session.ts';
import { actTool } from './tools/act.ts';
import { cameraTool } from './tools/camera.ts';
import { planTool } from './tools/plan.ts';
import { changeTools } from './tools/change.ts';
import { compareTool } from './tools/compare.ts';
import { gradingTool } from './tools/grading.ts';
import { readTools } from './tools/read.ts';
import { windowTool } from './tools/window.ts';
import { Words } from './Words.tsx';

/** Said once, the first time the panel is opened without a key, and not again: in a line, and in full behind its question mark. */
const WHAT_A_KEY_ADDS =
  'With a key of your own, the Copilot sets up a night from a sentence, explains what is in view, takes you to what you ask for, tells a dream in the sleeper’s voice, and drafts a protocol or the start of a detector. Everything else in the app works without one.';
const KEY_NOTE = 'copilot-key';
/** What the conversation opens with without a key: in a line, and the rest behind its question mark. */
const KEYLESS_START = 'Say what to do: “show the face”, “faster”, “next REM”, “another night”.';
const KEYLESS_MORE =
  'Without a key, what you type is found among what the page does, as the palette finds it, and done at once; what would change the night or begin it waits for your yes. “How do I …” says where a thing is done by hand.';
const NOTHING_SENT = 'Nothing is sent: without a key, what you type is found and done on this page.';

const BUTTON = 'h-11 shrink-0 rounded-full bg-track px-4 text-small font-medium text-fg hover:bg-track-raised disabled:opacity-40';

/** A conversation, and who it is with. */
interface Held {
  copilot: Copilot;
  providerName: string;
  model: string;
}

/** The visit's spending, counted across every conversation. */
let visit: Budget | null = null;
/** The conversations of this visit, one for each way of reaching a model and one without a key: closing the panel keeps them. */
const conversations = new WeakMap<() => Live, { bridge: Bridge; held: Map<string, Promise<Held>>; keyless?: Copilot }>();
const keptFor = (live: () => Live): { bridge: Bridge; held: Map<string, Promise<Held>>; keyless?: Copilot } => {
  let kept = conversations.get(live);
  if (!kept) conversations.set(live, (kept = { bridge: bridgeOf(live), held: new Map() }));
  return kept;
};

/** The conversation without a key, for this workbench. */
function keylessFor(live: () => Live): Copilot {
  const kept = keptFor(live);
  kept.keyless ??= createKeyless({
    ...kept.bridge,
    player: () => {
      const steer = live().steer;
      return steer && { playing: steer.playing, speed: steer.speedNow };
    }
  });
  return kept.keyless;
}
const signatureOf = ({ provider, main, endpoint, localModel, localTools }: Choices): string =>
  JSON.stringify([provider, main, endpoint, localModel, localTools]);

/** Where the answers come from, as the visitor chose: the provider and the models it serves. */
async function connect(chosen: Choices): Promise<{ provider: Provider; providerName: string; main: Served; quick: Served }> {
  const main = modelById(chosen.main);
  const quick = modelById(QUICK);
  if (chosen.provider === 'anthropic') {
    // The official library is large: it is fetched only for this provider.
    const { anthropicProvider } = await import('./providers/anthropic.ts');
    return {
      provider: anthropicProvider({ key: () => keys.get('anthropic') }),
      providerName: 'Anthropic',
      main: { name: chosen.main, model: main },
      quick: { name: QUICK, model: quick }
    };
  }
  if (chosen.provider === 'openrouter')
    return {
      provider: chatProvider({ provider: 'openrouter', base: OPENROUTER, key: () => keys.get('openrouter') }),
      providerName: 'OpenRouter',
      main: { name: main!.openRouter, model: main },
      quick: { name: quick!.openRouter, model: quick }
    };
  const one: Served = { name: chosen.localModel, model: undefined };
  return {
    provider: chatProvider({
      provider: 'local',
      base: chosen.endpoint.replace(/\/+$/, ''),
      key: () => keys.get('local'),
      tools: chosen.localTools
    }),
    providerName: 'the server on this computer',
    main: one,
    quick: one
  };
}

/** The conversation for these choices: the one already held, or a new one. */
function conversationFor(live: () => Live, chosen: Choices): Promise<Held> {
  const { bridge, held } = keptFor(live);
  const signature = signatureOf(chosen);
  let making = held.get(signature);
  if (!making) {
    making = connect(chosen).then((made) => {
      visit ??= createBudget(chosen.cap);
      const { world } = bridge;
      const tools = [
        ...readTools(world),
        windowTool(world),
        compareTool(world),
        gradingTool(world),
        ...changeTools(world),
        actTool(world),
        cameraTool(world),
        planTool(world)
      ];
      return {
        copilot: createCopilot({ ...bridge, ...made, budget: visit, cap: chosen.cap, tools }),
        providerName: made.providerName,
        model: made.main.model?.name ?? made.main.name
      };
    });
    held.set(signature, making);
    // What could not be fetched is asked for again the next time.
    making.catch(() => held.delete(signature));
  }
  return making;
}

const NOTHING: CopilotState = { entries: [], busy: false, spent: 0, cap: 0 };
const still = (): (() => void) => () => undefined;

export interface PanelProps {
  /** The workbench as it is at the moment it is asked. */
  live: () => Live;
  onClose(): void;
  /** Shows first how the Copilot is set up. */
  setupFirst?: boolean;
}

export default function CopilotPanel({ live, onClose, setupFirst = false }: PanelProps) {
  const chosen = useSyncExternalStore(choices.subscribe, choices.get);
  const status = useSyncExternalStore(keys.subscribe, () => keys.status(chosen.provider));
  const ready = chosen.provider === 'local' ? onThisComputer(chosen.endpoint) && chosen.localModel !== '' : status === 'ready';
  // How it is set up stays in view until the visitor is done with it, even once it is ready. Without a key the
  // conversation is the palette's.
  const [view, setView] = useState<'talk' | 'setup'>(() => (setupFirst ? 'setup' : 'talk'));
  const setup = view === 'setup';
  const [firstNote] = useState(() => !ready && !noteClosed(KEY_NOTE));
  useEffect(() => {
    if (firstNote) keepNoteClosed(KEY_NOTE, true);
  }, [firstNote]);

  // Opened, it takes the focus: the field to ask in, where it can be typed in already, or else the
  // panel itself, so that the next Tab is in it and Escape closes it. It lies last on the page.
  const root = useRef<HTMLElement>(null);
  useEffect(() => {
    const panel = root.current;
    if (!panel) return;
    const words = panel.querySelector<HTMLTextAreaElement>('#copilot-words');
    (words && !words.disabled ? words : panel).focus({ preventScroll: true });
  }, []);

  // The conversation for where the answers come from now. Another source, or another model, has its own.
  const [made, setMade] = useState<{ signature: string; held: Held } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const signature = signatureOf(chosen);
  useEffect(() => {
    if (!ready) return;
    let left = false;
    conversationFor(live, choices.get()).then(
      (held) => {
        if (left) return;
        setMade({ signature, held });
        setFailed(null);
      },
      () => {
        if (!left) setFailed('The Copilot could not be loaded. Check the connection, then open the panel again.');
      }
    );
    return () => {
      left = true;
    };
  }, [ready, signature, live]);
  // Only the conversation for the choices as they are now is shown; without a key, the one that needs none.
  const held = ready && made?.signature === signature ? made.held : null;
  const keyless = ready ? null : keylessFor(live);
  const copilot = held?.copilot ?? keyless;
  useEffect(() => held?.copilot.setCap(chosen.cap), [held, chosen.cap]);

  const state = useSyncExternalStore(copilot?.subscribe ?? still, copilot?.state ?? (() => NOTHING));
  const waiting = state.entries.find((entry) => (entry.kind === 'proposal' || entry.kind === 'plan') && entry.state === 'waiting');
  const idle = copilot !== null && !state.busy && !waiting;
  const [words, setWords] = useState('');

  // The newest of the conversation stays in sight, unless the visitor has scrolled back to read.
  const log = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  useEffect(() => {
    const element = log.current;
    if (element && atEnd.current) element.scrollTop = element.scrollHeight;
  }, [state]);

  const send = (): void => {
    const said = words.trim();
    if (!said || !idle || !copilot) return;
    setWords('');
    void copilot.ask(said, 'ask');
  };
  const onKey = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      send();
    }
  };
  const spent = visit ? visit.spent().usd : 0;
  const mainModel = modelById(chosen.main);

  return (
    <aside
      ref={root}
      tabIndex={-1}
      aria-label="Copilot"
      data-copilot=""
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClose();
      }}
      className={PANEL_PLACE}
    >
      <header className="flex shrink-0 items-start gap-3 px-5 pt-4 pb-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-title font-medium">Copilot</h2>
          <p className="text-small text-fg-2 tabular-nums">
            {held ? `${held.model}, from ${held.providerName}` : ready ? 'Connecting' : 'Without a key'}
            {held && chosen.provider !== 'local' && `. This visit: ${dollars(spent)} of ${dollars(chosen.cap)}`}
          </p>
        </div>
        <button type="button" className={BUTTON} onClick={() => setView(setup ? 'talk' : 'setup')}>
          {setup ? 'Done' : 'Set up'}
        </button>
        <button
          type="button"
          aria-label="Close the Copilot"
          onClick={onClose}
          className="grid size-11 shrink-0 place-items-center rounded-full bg-track hover:bg-track-raised"
        >
          <Icon as={X} />
        </button>
      </header>

      {setup ? (
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5" data-copilot-setup="">
          {firstNote && (
            <Aside more={WHAT_A_KEY_ADDS} about="About what a key adds" name="copilot-first-note">
              With a key of your own, the Copilot does more.
            </Aside>
          )}
          <Connect />
          {chosen.provider !== 'local' ? (
            <>
              <PickRow
                label="Model"
                does={`For what you ask. Quick explanations and dreams go to ${modelById(QUICK)!.name}. Prices as checked on ${CHECKED}.`}
                value={chosen.main}
                options={MAIN_MODELS.map((id) => ({ value: id, label: modelById(id)!.name }))}
                onChange={(model) => choices.set({ main: model })}
              />
              {mainModel && mainModel.notes.length > 0 && (
                // What it costs beside the default stays in view; what more there is to know is behind a question mark.
                <Aside more={mainModel.notes.slice(1).join(' ') || undefined} about={`About ${mainModel.name}`} name="copilot-model-note">
                  {mainModel.notes[0]}
                </Aside>
              )}
              <ChoiceRow
                label="Most a visit may spend"
                does="Before each call the most it could cost is counted, and a call that could pass this is not sent. Then the built-in explanations answer."
                value={String(chosen.cap)}
                options={CAPS.map((cap) => ({ value: String(cap), label: cap < 1 ? `$${cap.toFixed(2)}` : `$${cap}` }))}
                onChange={(cap) => choices.set({ cap: Number(cap) })}
              />
            </>
          ) : (
            <SwitchRow
              label="It can call tools"
              does="Off for a model that cannot. It then answers from what is sent with each question, and cannot move about the night or propose a change."
              checked={chosen.localTools}
              onChange={(on) => choices.set({ localTools: on })}
            />
          )}
        </div>
      ) : (
        <>
          <div
            ref={log}
            role="log"
            aria-label="The conversation"
            aria-busy={state.busy}
            onScroll={(event) => {
              const element = event.currentTarget;
              atEnd.current = element.scrollHeight - element.scrollTop - element.clientHeight < 24;
            }}
            // One column, never wider than the panel: what was sent, or a line of code, scrolls or wraps within it.
            className="grid min-h-0 flex-1 grid-cols-1 content-start gap-4 overflow-y-auto px-5 pb-4"
          >
            {failed && <p className="text-small text-amber-text">{failed}</p>}
            {keyless && firstNote && (
              <Aside more={WHAT_A_KEY_ADDS} about="About what a key adds" name="copilot-first-note">
                With a key of your own, the Copilot does more.
              </Aside>
            )}
            {state.entries.length === 0 && keyless && (
              <Aside look="text-small text-fg-2" more={KEYLESS_MORE} about="About the Copilot without a key" name="copilot-keyless-note">
                {KEYLESS_START}
              </Aside>
            )}
            {state.entries.length === 0 && !keyless && (
              <div className="grid gap-2 text-small text-fg-2">
                <p>
                  Ask about this night, or ask for another. The Copilot can explain what is in view, take you to what you ask for, and
                  propose a change, which is made only if you accept it.
                </p>
                <p>{NOT_A_DIAGNOSIS}</p>
              </div>
            )}
            {state.entries.map((entry) => (
              <EntryView
                key={entry.id}
                entry={entry}
                onDecide={(yes) => void copilot?.decide(entry.id, yes)}
                onUndo={(index) => copilot?.undo(entry.id, index)}
              />
            ))}
          </div>
          <form
            className="shrink-0 border-t border-line-subtle px-5 pt-3 pb-4"
            onSubmit={(event) => {
              event.preventDefault();
              send();
            }}
          >
            <div className="mb-2 flex flex-wrap gap-2">
              <button
                type="button"
                className={BUTTON}
                disabled={!idle}
                onClick={() => void copilot?.ask('Explain what is in view.', 'explain')}
              >
                Explain what’s in view
              </button>
              <button
                type="button"
                className={BUTTON}
                disabled={!idle}
                onClick={() => void copilot?.ask('Tell the last dream the sleeper was woken from, before this moment.', 'dream')}
              >
                Tell the last dream
              </button>
            </div>
            <label htmlFor="copilot-words" className="text-label text-fg-2">
              {keyless ? 'Say what to do' : 'Ask about this night'}
            </label>
            <div className="mt-1 flex items-end gap-2">
              <textarea
                id="copilot-words"
                rows={2}
                value={words}
                onChange={(event) => setWords(event.target.value)}
                onKeyDown={onKey}
                disabled={!copilot || waiting !== undefined}
                className="min-h-11 w-full resize-none rounded-2xl border border-line bg-track px-4 py-2.5 text-body text-fg"
              />
              {state.busy ? (
                <button type="button" className={BUTTON} onClick={() => copilot?.stop()}>
                  Stop
                </button>
              ) : (
                <button type="submit" className={BUTTON} disabled={!idle || !words.trim()}>
                  Send
                </button>
              )}
            </div>
            {waiting && (
              <p className="mt-2 text-label text-fg-2">{waiting.kind === 'plan' ? 'A plan' : 'A change'} waits for your answer above.</p>
            )}
            <p className="mt-2 text-label text-fg-2" data-sent-line="">
              {keyless ? NOTHING_SENT : SENT_LINE(held?.providerName ?? 'the provider')}
            </p>
          </form>
        </>
      )}
    </aside>
  );
}

function EntryView({ entry, onDecide, onUndo }: { entry: Entry; onDecide(yes: boolean): void; onUndo(index: number): void }) {
  if (entry.kind === 'asked')
    return (
      <p className="justify-self-end rounded-2xl bg-track px-4 py-2.5 text-body text-fg" data-asked="">
        {entry.words}
      </p>
    );
  if (entry.kind === 'proposal') return <ProposalCard change={entry.change} state={entry.state} onDecide={onDecide} />;
  if (entry.kind === 'plan')
    return <PlanCard plan={entry.plan} state={entry.state} steps={entry.steps} onDecide={onDecide} onUndo={onUndo} />;
  // An answer set aside is not shown at all, even the part that had passed: the simulator's own words stand in its place.
  const shown = entry.state !== 'set-aside' && entry.state !== 'failed' && entry.text !== '';
  return (
    <article className="grid gap-2" data-answer={entry.state}>
      {entry.story && <p className="text-label font-medium text-amber-text">An invented story, told in the sleeper’s voice</p>}
      {shown && <Words text={entry.text} />}
      {entry.state === 'streaming' && entry.text === '' && <p className="text-small text-fg-2">Working</p>}
      {entry.note && (
        <Aside look="text-small text-fg-2" more={entry.more} about="Why it was set aside" name="answer-note">
          {entry.note}
        </Aside>
      )}
      {entry.builtIn && (
        <div className="rounded-2xl border border-line px-4 py-3" data-built-in="">
          <p className="mb-1 text-label text-fg-2">The simulator’s own words</p>
          <Words text={entry.builtIn} />
        </div>
      )}
      {entry.state !== 'streaming' && entry.tokens > 0 && (
        <p className="text-label text-fg-2 tabular-nums">
          {entry.tokens.toLocaleString('en-GB')} tokens{entry.usd !== null && `, ${dollars(entry.usd)}`}
        </p>
      )}
      {entry.sent && <SentView sent={entry.sent} />}
    </article>
  );
}

/** What was sent for an answer, as it was sent: the instructions, the reference, the tools and every message. */
function SentView({ sent }: { sent: Disclosure }) {
  const text = useMemo(() => {
    const lines = [
      `To ${sent.provider}, for ${sent.model}.`,
      `The reference: ${sent.pack.name}, ${sent.pack.characters.toLocaleString('en-GB')} characters, the same with every question.`,
      `The tools: ${sent.tools.join(', ') || 'none'}.`,
      '',
      'The instructions:',
      sent.instructions,
      ''
    ];
    for (const message of sent.messages) {
      if (message.role === 'user') lines.push('You:', message.text, '');
      else if (message.role === 'assistant') {
        lines.push('The Copilot:', message.text || '(no words)');
        for (const call of message.calls) lines.push(`Asked for ${call.name}: ${JSON.stringify(call.input)}`);
        lines.push('');
      } else for (const result of message.results) lines.push(result.failed ? 'A tool refused:' : 'A tool answered:', result.content, '');
    }
    return lines.join('\n');
  }, [sent]);
  return (
    <details className="text-label text-fg-2">
      <summary className="inline-flex min-h-11 cursor-pointer items-center underline underline-offset-2">See what was sent</summary>
      <pre className="mt-1 max-h-72 overflow-auto rounded-xl bg-night p-3 font-mono text-caption whitespace-pre-wrap text-fg-soft [overflow-wrap:anywhere]">
        {text}
      </pre>
    </details>
  );
}
