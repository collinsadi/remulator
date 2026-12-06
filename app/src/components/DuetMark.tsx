// The Duet mark: the mask, with its strap in clay, on a rounded tile.
const MASK =
  'M0.545455 5.72727C0.545455 2.93182 5.45454 1.22727 12 1.22727C18.5455 1.22727 23.4545 2.93182 23.4545 5.72727C23.4545 10.3636 20.7273 13.7727 17.0455 13.7727C14.7955 13.7727 13.5682 11.9318 12 10.5682C10.4318 11.9318 9.20455 13.7727 6.95455 13.7727C3.27273 13.7727 0.545455 10.3636 0.545455 5.72727Z';
const STRAP = 'M3.40909 5.25C6.88636 3.75 17.1136 3.75 20.5909 5.25';

export function DuetMark({ size = 32 }: { size?: number }) {
  const scale = size / 30;
  return (
    <span className="relative inline-block flex-none bg-white" style={{ width: size, height: size, borderRadius: 8 * scale }} aria-hidden>
      <svg
        className="absolute"
        viewBox="0 0 24 15"
        fill="none"
        style={{ left: 3 * scale, top: 8 * scale, width: 24 * scale, height: 15 * scale }}
      >
        <path d={MASK} className="fill-screen" />
        <path d={STRAP} className="stroke-accent" strokeWidth="1.36364" strokeLinecap="round" />
      </svg>
    </span>
  );
}
