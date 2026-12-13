// The Settings sheet: how the app itself looks and behaves, apart from any one night.
import { MODEL_VERSION } from '@remulator/engine';
import { useEffect, useRef, useState } from 'react';
import {
  createConfirm,
  GlassDialog,
  GlassDialogClose,
  GlassDialogContent,
  GlassDialogDescription,
  GlassDialogFooter,
  GlassDialogTitle
} from '@/components/liquid-glass/glass-dialog';
import { choosePlainControls, glassCannotBeDrawn } from '@/lib/plain-look';
import { LICENCES, REPORT, SOURCE } from '@/lib/site';
import { keepTier, useKeptTier } from '@/lib/tier';
import { canRemember, forgetEverything, setSingleKeys, singleKeysOn } from '@/lib/visited';
import { useLevel, type Level } from '@/session/levels';
import { TIER_NAMES, TIER_WORDS } from '@/stage/tiers';
import { ChoiceRow, Row, SwitchRow } from '@/ui/controls';
import { Hint } from '@/ui/Hint';
import { More } from '@/ui/More';
import { Sheet } from '@/ui/Sheet';

interface SettingsSheetProps {
  open: boolean;
  onClose(): void;
  /** Asks the engine for its fingerprint. Left out while the engine is not there to ask. */
  fingerprint?: (() => Promise<string>) | undefined;
  /** Starts the guide through the night on show. Left out while there is no night to guide through, or one is being guided. */
  onGuide?: (() => void) | undefined;
  /** Sets how much is shown at first. */
  onLevel(level: Level): void;
  /** Opens the Copilot on how it is set up. Left out where there is no night to ask it about. */
  onCopilot?: (() => void) | undefined;
}

const LEVEL_CHOICES = [
  { value: 'beginner', label: 'Beginner' },
  { value: 'expert', label: 'Expert' }
] as const;

/** The ways out of the site that Settings ends with. */
const LINKS = [
  { name: 'Report a problem', to: REPORT },
  { name: 'Credits and licences', to: LICENCES },
  { name: 'The source', to: SOURCE }
] as const;

/**
 * The app's focus ring, on the buttons of a question asked in the kit's dialog: the kit gives them a ring with no
 * line style, so none shows.
 */
const RING = 'focus-visible:outline-solid! focus-visible:outline-accent! focus-visible:outline-offset-3!';

export function SettingsSheet({ open, onClose, fingerprint, onGuide, onLevel, onCopilot }: SettingsSheetProps) {
  // The look is decided once, as the page loads: the switch shows what it will be next time.
  const [plain, setPlain] = useState(() => document.documentElement.hasAttribute('data-plain'));
  const [changed, setChanged] = useState(false);
  const [remembers] = useState(canRemember);
  const level = useLevel();
  // Read as the sheet is drawn: single keys go with the level until they are set by hand, and the level may have been set since.
  const [, drawAgain] = useState(0);
  const keys = singleKeysOn();
  const [forgotten, setForgotten] = useState(false);
  // Forgetting cannot be undone, so it is asked first. Focus comes back to the button either way, which stays
  // focusable once it reads Forgotten.
  const [ask] = useState(() => createConfirm());
  const forget = useRef<HTMLButtonElement>(null);
  // Whether the moving scene could be drawn here: asked of the page each time the sheet is shown.
  const still = open && document.querySelector('[data-stage]')?.getAttribute('data-stage') === 'still';
  // How finely the scene is drawn: what this computer was measured for, until a visitor chooses.
  const tier = useKeptTier();
  // The engine checks itself when the sheet is first opened: it takes a moment, and is the same ever after.
  const [print, setPrint] = useState<string | null>(null);
  useEffect(() => {
    if (!open || print !== null || !fingerprint) return;
    let left = false;
    fingerprint().then(
      (found) => {
        if (!left) setPrint(found);
      },
      () => undefined
    );
    return () => {
      left = true;
    };
  }, [open, print, fingerprint]);
  return (
    <Sheet open={open} onClose={onClose} title="Settings" about="How the app looks and behaves, whatever the night.">
      <ChoiceRow<Level>
        label="Level"
        does="What you are shown first: plain words and fewer things, or a sleep laboratory’s conventions with everything in reach. Nothing is locked either way, and the night is the same."
        value={level}
        options={LEVEL_CHOICES}
        onChange={onLevel}
      />
      {glassCannotBeDrawn() ? (
        <p data-note="glass" className="rounded-tile bg-tile px-3 py-2.5 text-small text-fg-2">
          This browser cannot draw the glass, so the controls are plain ones. Everything works as it does anywhere.
        </p>
      ) : (
        <SwitchRow
          label="Plain controls"
          does="Draws the controls as plain shapes, with no glass. Easier on the eyes and on older computers."
          checked={plain}
          onChange={(next) => {
            setPlain(next);
            setChanged(true);
            choosePlainControls(next ? 'on' : 'off');
          }}
        />
      )}
      {changed && (
        <p className="mt-1 flex items-center justify-between gap-3 rounded-tile bg-tile px-3 py-2 text-small text-fg-2" role="status">
          <span>The look changes when the page is loaded again.</span>
          <button
            type="button"
            onClick={() => location.reload()}
            className="h-11 shrink-0 rounded-full bg-track px-4 font-medium text-fg hover:bg-track-raised sm:h-10"
          >
            Load it again
          </button>
        </p>
      )}
      <SwitchRow
        label="Single keys"
        does="A letter, a number or a sign pressed anywhere on the page does something: S, R, N, P, M, U, C, + and −, and while a night is scored W, 1, 2, 3, R, H, Z and G. Space, the arrows and Cmd-K work either way."
        checked={keys}
        onChange={(next) => {
          setSingleKeys(next);
          drawAgain((times) => times + 1);
        }}
      />
      {!remembers && (
        <p className="mt-1 rounded-tile bg-tile px-3 py-2 text-small text-fg-2" data-note="storage">
          This browser does not let the page keep anything. Every visit starts from the first steps, and a choice made here lasts until the
          page is closed.
        </p>
      )}
      {still && (
        <p className="mt-1 rounded-tile bg-tile px-3 py-2 text-small text-fg-2" data-note="scene">
          This browser cannot draw the moving scene, so a still picture stands in for it. The night, the traces and everything else work as
          they do anywhere.
        </p>
      )}
      {onGuide && (
        <Row label="The guided night" does="Stops at a few moments of this night and says what each one is.">
          <button
            type="button"
            onClick={onGuide}
            className="h-11 shrink-0 rounded-full bg-track px-4 text-small font-medium text-fg hover:bg-track-raised"
          >
            Take the guide
          </button>
        </Row>
      )}
      {/* What is set once and left: the Copilot, which also has a button of its own and a place in the search, how
          finely the scene is drawn, and what the page keeps. An expert has it open. */}
      {(onCopilot || remembers || (tier && !still)) && (
        <More>
          {onCopilot && (
            <Row
              label="Copilot"
              does="Answers questions about the night with a model you choose and a key of your own. It is set up in its panel."
            >
              <button
                type="button"
                onClick={onCopilot}
                className="h-11 shrink-0 rounded-full bg-track px-4 text-small font-medium text-fg hover:bg-track-raised"
              >
                Set up
              </button>
            </Row>
          )}
          {tier && !still && (
            <ChoiceRow
              label="The scene’s detail"
              does={
                tier.by === 'measured'
                  ? `How finely the sleeper and the room are drawn. ${TIER_WORDS[tier.tier]} was chosen for this computer by measuring it.`
                  : 'How finely the sleeper and the room are drawn. Less detail is easier on a computer that runs hot or slow.'
              }
              value={tier.tier}
              options={TIER_NAMES.map((name) => ({ value: name, label: TIER_WORDS[name] }))}
              onChange={(next) => keepTier({ tier: next, by: 'chosen' })}
            />
          )}
          {remembers && (
            <Row
              label="What this page keeps"
              does="That a night was started here, the night as it was left, that the guide was seen, a note that was closed, that something was asked about, what is chosen on this sheet, how the Copilot is set up, and a key only if you asked for it to be kept, locked. It stays on this computer."
            >
              <button
                ref={forget}
                type="button"
                aria-disabled={forgotten || undefined}
                onClick={async () => {
                  if (forgotten || !(await ask())) return;
                  forgetEverything();
                  setForgotten(true);
                }}
                className="h-11 shrink-0 rounded-full bg-track px-4 text-small font-medium text-fg hover:bg-track-raised aria-disabled:cursor-default aria-disabled:bg-track aria-disabled:opacity-50"
              >
                {forgotten ? 'Forgotten' : 'Forget it all'}
              </button>
            </Row>
          )}
          {remembers && (
            <GlassDialog alert controller={ask.controller}>
              {/* The page goes darker behind the question than the kit's own dim, which barely shows on a dark page. */}
              <GlassDialogContent dim={0.6} finalFocus={() => forget.current}>
                <GlassDialogTitle>Forget it all?</GlassDialogTitle>
                <GlassDialogDescription>
                  What this page keeps goes from this computer, the night as it was left and any key with it. It cannot be undone.
                </GlassDialogDescription>
                <GlassDialogFooter>
                  <GlassDialogClose className={RING}>Cancel</GlassDialogClose>
                  {/* The main action in the app's own colour. */}
                  <GlassDialogClose value="confirm" className={`bg-accent! text-on-accent! hover:bg-accent-hover! ${RING}`}>
                    Forget it all
                  </GlassDialogClose>
                </GlassDialogFooter>
              </GlassDialogContent>
            </GlassDialog>
          )}
          {forgotten && (
            <p className="mt-1 rounded-tile bg-tile px-3 py-2 text-small text-fg-2" role="status">
              The next visit starts from the first steps.
            </p>
          )}
        </More>
      )}
      <p className="mt-4 border-t border-line-subtle pt-4 text-label text-fg-2">
        Remulator is a simulator for education and research. Every signal in it is simulated. It is not a diagnostic tool, and nothing in it
        is medical advice. Model version {MODEL_VERSION}.
      </p>
      {/* Where a problem is reported, what the site is made with, and where its code is kept: each leads out of the page. */}
      <p className="mt-1 flex flex-wrap gap-x-5 text-label" data-links="">
        {LINKS.map(({ name, to }) => (
          <a
            key={name}
            href={to}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-11 items-center text-fg-soft underline underline-offset-2 hover:text-fg"
          >
            {name}
          </a>
        ))}
      </p>
      {print && (
        <p className="mt-2 flex items-center gap-1 text-label text-fg-2">
          <span>
            Fingerprint of this engine:{' '}
            <span className="font-medium text-fg-soft tabular-nums" data-fingerprint="">
              {print}
            </span>
          </span>
          <Hint about="About the fingerprint">Two computers that show the same fingerprint make the same nights, to the last sample.</Hint>
        </p>
      )}
    </Sheet>
  );
}
