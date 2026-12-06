import type { LucideIcon } from 'lucide-react';

/** The one way an icon is drawn: Lucide, at one stroke, and silent to a screen reader, whose words come from the control. */
export function Icon({ as: Glyph, size = 20, className }: { as: LucideIcon; size?: number; className?: string }) {
  return <Glyph size={size} strokeWidth={1.7} aria-hidden className={className} />;
}
