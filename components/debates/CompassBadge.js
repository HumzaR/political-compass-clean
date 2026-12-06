// components/debates/CompassBadge.js
// Small compass visuals for the debate pages.
import { COMPASS_SCALE, isValidCompass, quadrantLabel } from "@/lib/debates/compass";

const DOT_COLORS = ["#dc2626", "#2563eb"];

function toPercent(value) {
  const clamped = Math.max(-COMPASS_SCALE, Math.min(COMPASS_SCALE, Number(value)));
  return ((clamped + COMPASS_SCALE) / (2 * COMPASS_SCALE)) * 100;
}

/**
 * Mini political compass. `points` is [{ compass, label, color? }].
 * Economic runs left to right, authoritarian is at the top.
 */
export function MiniCompass({ points = [], size = 96, className = "" }) {
  const valid = points.filter((p) => isValidCompass(p?.compass));

  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      className={className}
      role="img"
      aria-label={
        valid.length
          ? valid
              .map((p) => `${p.label || "Debater"}: ${quadrantLabel(p.compass)}`)
              .join(", ")
          : "Compass position unknown"
      }
    >
      <rect x="0" y="0" width="50" height="50" fill="#fecaca" />
      <rect x="50" y="0" width="50" height="50" fill="#bfdbfe" />
      <rect x="0" y="50" width="50" height="50" fill="#bbf7d0" />
      <rect x="50" y="50" width="50" height="50" fill="#e9d5ff" />
      <line x1="50" y1="0" x2="50" y2="100" stroke="#475569" strokeWidth="0.75" />
      <line x1="0" y1="50" x2="100" y2="50" stroke="#475569" strokeWidth="0.75" />
      <rect
        x="0.5"
        y="0.5"
        width="99"
        height="99"
        fill="none"
        stroke="#475569"
        strokeWidth="1"
      />
      {valid.map((p, index) => (
        <circle
          key={`${p.label || "dot"}-${index}`}
          cx={toPercent(p.compass.economic)}
          cy={100 - toPercent(p.compass.social)}
          r="6"
          fill={p.color || DOT_COLORS[index % DOT_COLORS.length]}
          stroke="#fff"
          strokeWidth="2"
        >
          <title>{`${p.label || "Debater"}: ${quadrantLabel(p.compass)}`}</title>
        </circle>
      ))}
    </svg>
  );
}

/** One-line quadrant text, e.g. "Libertarian Left · E -2.4 / S -3.1". */
export function CompassText({ compass, showNumbers = false, className = "" }) {
  if (!isValidCompass(compass)) {
    return <span className={className}>No compass yet</span>;
  }

  const fmt = (n) => (Number(n) > 0 ? `+${Number(n).toFixed(1)}` : Number(n).toFixed(1));

  return (
    <span className={className}>
      {quadrantLabel(compass)}
      {showNumbers ? ` · E ${fmt(compass.economic)} / S ${fmt(compass.social)}` : ""}
    </span>
  );
}

export { DOT_COLORS };
