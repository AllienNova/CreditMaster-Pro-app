/** One labelled figure. Colour follows the sign; the sign is also in the text. */

interface FigureCardProps {
  title: string;
  value: string;
  note?: string;
  trend?: number | null;
  valueTestId?: string;
}

function trendClass(trend: number | null | undefined): string {
  if (!trend) return "text-gray-900 dark:text-white";
  return trend > 0
    ? "text-green-600 dark:text-green-400"
    : "text-red-600 dark:text-red-400";
}

export function FigureCard({
  title,
  value,
  note,
  trend,
  valueTestId,
}: FigureCardProps) {
  return (
    <div
      className="bg-white dark:bg-slate-800 rounded-lg shadow p-6"
      data-testid="summary-card"
    >
      <p className="text-sm text-gray-500 dark:text-slate-400">{title}</p>
      <p
        className={`text-2xl font-bold mt-1 ${trendClass(trend)}`}
        data-testid={valueTestId}
      >
        {value}
      </p>
      {note && (
        <p className="text-sm mt-1 text-gray-500 dark:text-slate-400">{note}</p>
      )}
    </div>
  );
}
