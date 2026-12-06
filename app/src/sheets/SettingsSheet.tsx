// The Settings sheet: how the app itself looks and behaves, apart from any one night.
import { MODEL_VERSION } from '@remulator/engine';
import { useEffect, useState } from 'react';
import { choosePlainControls } from '@/lib/plain-look';
import { SwitchRow } from '@/ui/controls';
import { Sheet } from '@/ui/Sheet';

interface SettingsSheetProps {
  open: boolean;
  onClose(): void;
  /** Asks the engine for its fingerprint. Left out while the engine is not there to ask. */
  fingerprint?: (() => Promise<string>) | undefined;
}

export function SettingsSheet({ open, onClose, fingerprint }: SettingsSheetProps) {
  // The look is decided once, as the page loads: the switch shows what it will be next time.
  const [plain, setPlain] = useState(() => document.documentElement.hasAttribute('data-plain'));
  const [changed, setChanged] = useState(false);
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
      {changed && (
        <p className="mt-1 flex items-center justify-between gap-3 rounded-tile bg-tile px-3 py-2 text-small text-fg-2" role="status">
          <span>The look changes when the page is loaded again.</span>
          <button
            type="button"
            onClick={() => location.reload()}
            className="h-9 shrink-0 rounded-full bg-track px-3.5 font-medium text-fg hover:bg-track-raised"
          >
            Load it again
          </button>
        </p>
      )}
      <p className="mt-4 border-t border-line-subtle pt-4 text-label text-fg-2">
        Remulator is a simulator for education and research. Every signal in it is simulated. It is not a diagnostic tool, and nothing in it
        is medical advice. Model version {MODEL_VERSION}.
      </p>
      {print && (
        <p className="mt-2 text-label text-fg-2">
          Fingerprint of this engine:{' '}
          <span className="font-medium text-fg-soft tabular-nums" data-fingerprint="">
            {print}
          </span>
          . Two computers that show the same one make the same nights, to the last sample.
        </p>
      )}
    </Sheet>
  );
}
