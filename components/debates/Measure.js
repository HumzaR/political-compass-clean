/** "Measured by median wealth", under a motion. Nothing if there is no measure. */
export default function Measure({ debate, className = "" }) {
  if (!debate?.measureOfSuccess) return null;

  return (
    <p className={`break-words text-sm font-semibold text-foreground ${className}`}>
      <span className="font-medium text-muted-foreground">Measured by </span>
      {debate.measureOfSuccess}
    </p>
  );
}
