// How the Copilot reaches a model: the visitor's own key for Anthropic or OpenRouter, or a server on
// their own computer. A key is held in memory for the visit, and kept in this browser only if they
// ask, locked under a passphrase. What each provider keeps of a conversation is behind a question
// mark beside where it says so, with when it was read; and so are the limits of a key in a browser,
// whose one rule stays in view.

import { useState, useSyncExternalStore } from 'react';
import { ChoiceRow, PickRow, Row, SwitchRow } from '@/ui/controls';
import { Aside } from '@/ui/Hint';
import { choices } from './choices.ts';
import { keys, shapeOf, type ProviderId } from './key/keys.ts';
import { MIN_PASSPHRASE, WrongPassphrase } from './key/vault.ts';
import { KNOWN_SERVERS, browserNote, checkServer, onThisComputer, type Checked } from './local.ts';

export const SOURCES: readonly { value: ProviderId; label: string }[] = [
  { value: 'anthropic', label: 'Anthropic' },
  { value: 'openrouter', label: 'OpenRouter' },
  { value: 'local', label: 'This computer' }
];

/** When what each provider keeps was read at its own pages. */
const READ = '6 December 2026';

/** What each provider keeps of what it is sent, and where that is said. */
const KEEPS: Record<ProviderId, { says: string; page: { name: string; about: string; to: string } | null }> = {
  anthropic: {
    says: 'Anthropic does not keep conversations by default. Claude Fable 5.2 is the exception: it is served only to an organization that keeps them for 30 days.',
    page: {
      name: 'What Anthropic keeps',
      about: 'About what Anthropic keeps',
      to: 'https://platform.claude.com/docs/en/manage-claude/api-and-data-retention'
    }
  },
  openrouter: {
    says: 'OpenRouter does not store prompts or answers unless logging is turned on in the account. It does keep token counts and timings.',
    page: {
      name: 'What OpenRouter keeps',
      about: 'About what OpenRouter keeps',
      to: 'https://openrouter.ai/docs/guides/privacy/data-collection'
    }
  },
  local: { says: 'A server on this computer: nothing leaves the machine.', page: null }
};

const FIELD = 'h-11 w-full min-w-0 rounded-full border border-line bg-track px-4 text-body text-fg';
const BUTTON = 'h-11 shrink-0 rounded-full bg-track px-4 text-small font-medium text-fg hover:bg-track-raised disabled:opacity-40';
const LINK = 'inline-flex min-h-11 items-center text-fg-soft underline underline-offset-2 hover:text-fg';

export function Connect() {
  const chosen = useSyncExternalStore(choices.subscribe, choices.get);
  const { provider } = chosen;
  const status = useSyncExternalStore(keys.subscribe, () => keys.status(provider));
  const [typed, setTyped] = useState('');
  const [keep, setKeep] = useState(false);
  const [passphrase, setPassphrase] = useState('');
  const [said, setSaid] = useState<string | null>(null);
  const [checked, setChecked] = useState<Checked | null>(null);
  const [checking, setChecking] = useState(false);
  const keeps = KEEPS[provider];
  const local = provider === 'local';
  const note = local ? browserNote(navigator.userAgent) : null;

  async function use(): Promise<void> {
    const value = typed.trim();
    if (!local && shapeOf(value) !== provider) {
      setSaid(
        provider === 'anthropic'
          ? 'That does not look like an Anthropic key: one begins sk-ant-.'
          : 'That does not look like an OpenRouter key: one begins sk-or-v1-.'
      );
      return;
    }
    if (keep && passphrase.length < MIN_PASSPHRASE) {
      setSaid(`A passphrase needs ${MIN_PASSPHRASE} characters or more.`);
      return;
    }
    await keys.use(provider, value, keep ? passphrase : undefined);
    setTyped('');
    setPassphrase('');
    setKeep(false);
    setSaid(keep ? 'The key is in use, and kept in this browser, locked.' : 'The key is in use for this visit only.');
  }

  async function unlock(): Promise<void> {
    try {
      await keys.unlock(provider, passphrase);
      setPassphrase('');
      setSaid('Unlocked for this visit.');
    } catch (error) {
      setSaid(error instanceof WrongPassphrase ? 'That passphrase does not open it.' : 'It could not be opened.');
    }
  }

  async function check(): Promise<void> {
    setChecking(true);
    const found = await checkServer(chosen.endpoint, { key: keys.get('local'), origin: location.origin });
    setChecking(false);
    setChecked(found);
    if (found.ok && !found.models.includes(chosen.localModel)) choices.set({ localModel: found.models[0]! });
  }

  return (
    <div data-copilot-connect="">
      <ChoiceRow
        label="Answers from"
        does="Where the Copilot’s answers come from. Each needs a key of your own, except a server on this computer."
        value={provider}
        options={SOURCES}
        onChange={(next) => {
          choices.set({ provider: next });
          setSaid(null);
          setTyped('');
        }}
      />
      {keeps.page ? (
        <Aside more={`${keeps.says} As read on ${READ}.`} about={keeps.page.about} name="copilot-keeps">
          <a href={keeps.page.to} target="_blank" rel="noreferrer" className={LINK}>
            {keeps.page.name}
          </a>
        </Aside>
      ) : (
        <Aside name="copilot-keeps">{keeps.says}</Aside>
      )}

      {local && (
        <>
          <Row
            label="Address"
            does={`Where the server answers, ending in /v1. ${KNOWN_SERVERS.map((server) => `${server.name} answers at ${server.address}`).join('; ')}.`}
          >
            <div className="flex w-full gap-2">
              <input
                aria-label="Address"
                className={FIELD}
                value={chosen.endpoint}
                spellCheck={false}
                onChange={(event) => {
                  choices.set({ endpoint: event.target.value.trim() });
                  setChecked(null);
                }}
              />
              <button type="button" className={BUTTON} disabled={!chosen.endpoint || checking} onClick={() => void check()}>
                {checking ? 'Checking' : 'Check'}
              </button>
            </div>
          </Row>
          {chosen.endpoint && !onThisComputer(chosen.endpoint) && (
            <p className="text-small text-amber-text">
              The address must be on this computer: http://localhost or http://127.0.0.1, and a port.
            </p>
          )}
          {checked && !checked.ok && (
            <p className="text-small text-amber-text" role="status">
              {checked.why}
            </p>
          )}
          {checked?.ok ? (
            <PickRow
              label="Model"
              does="One of the models the server offers. It answers every question, the quick ones too."
              value={chosen.localModel}
              options={checked.models.map((model) => ({ value: model, label: model }))}
              onChange={(model) => choices.set({ localModel: model })}
            />
          ) : (
            <Row label="Model" does="The name the server knows its model by. Check the address to choose from what it offers.">
              <input
                aria-label="Model"
                className={FIELD}
                value={chosen.localModel}
                spellCheck={false}
                onChange={(event) => choices.set({ localModel: event.target.value.trim() })}
              />
            </Row>
          )}
          {note && (
            <Aside more={note.more} about="About this browser and this computer">
              {note.line}
            </Aside>
          )}
        </>
      )}

      {status === 'locked' ? (
        <Row label="Kept key" does="A key kept in this browser, locked. Your passphrase opens it for this visit.">
          <div className="flex w-full gap-2">
            <input
              type="password"
              aria-label="Passphrase"
              autoComplete="off"
              className={FIELD}
              value={passphrase}
              onChange={(event) => setPassphrase(event.target.value)}
            />
            <button type="button" disabled={!passphrase} onClick={() => void unlock()} className={BUTTON}>
              Unlock
            </button>
          </div>
        </Row>
      ) : (
        <Row
          label={status === 'ready' ? 'Another key' : 'Key'}
          does={
            local
              ? 'Only if the server was started with one.'
              : status === 'ready'
                ? 'A key is in use. One pasted here takes its place.'
                : 'Held in memory, and sent to this provider alone.'
          }
        >
          <div className="flex w-full gap-2">
            <input
              type="password"
              aria-label={status === 'ready' ? 'Another key' : 'Key'}
              autoComplete="off"
              spellCheck={false}
              className={FIELD}
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
            />
            <button type="button" disabled={!typed.trim()} onClick={() => void use()} className={BUTTON}>
              Use
            </button>
          </div>
        </Row>
      )}
      {status !== 'locked' && typed.trim() !== '' && (
        <SwitchRow
          label="Keep it in this browser"
          does="Locked under a passphrase of yours, and opened by it on another visit. Only the locked form is stored."
          checked={keep}
          onChange={setKeep}
        />
      )}
      {keep && status !== 'locked' && typed.trim() !== '' && (
        // That a lost passphrase loses the kept key is not left behind a question mark.
        <Row
          label="Passphrase"
          stays
          does={`${MIN_PASSPHRASE} characters or more. It is never stored: without it, the kept key cannot be opened.`}
        >
          <input
            type="password"
            aria-label="Passphrase"
            autoComplete="new-password"
            className={FIELD}
            value={passphrase}
            onChange={(event) => setPassphrase(event.target.value)}
          />
        </Row>
      )}
      {status !== 'none' && (
        <Row label="Forget the key" does="Takes it out of memory, and out of this browser if it was kept.">
          <button
            type="button"
            className={BUTTON}
            onClick={() => {
              keys.forget(provider);
              setSaid('Forgotten.');
            }}
          >
            Forget
          </button>
        </Row>
      )}
      {said && (
        <p className="pt-2 text-small text-fg-soft" role="status">
          {said}
        </p>
      )}
      {!local && (
        <Aside
          more="A key in a browser can be read by anything else running in this page or in this browser profile. A limit set at the provider caps what it can spend."
          about="About a key in a browser"
          name="copilot-key-rule"
        >
          Use a key with a spending limit.
        </Aside>
      )}
    </div>
  );
}
