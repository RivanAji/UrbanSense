import "./MetricCard.css";

type MetricCardProps = {
  label: string;
  value: string;
};

export function MetricCard({ label, value }: MetricCardProps) {
  return (
    <div className="metric-card">
      <strong className="metric-card__value">{value}</strong>
      <span className="metric-card__label">{label}</span>
    </div>
  );
}
