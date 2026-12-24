"use client";

import { useState } from "react";

const dayLabel = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
const formatDay = (day: string) => dayLabel.format(new Date(`${day}T00:00:00Z`));

export default function AttendanceChart({ dailyVisits }: { dailyVisits: { day: string; visits: number }[] }) {
  const [selected, setSelected] = useState<number>();
  const weeks = Array.from({ length: Math.ceil(dailyVisits.length / 7) }, (_, index) => {
    const days = dailyVisits.slice(index * 7, index * 7 + 7);
    return { first: days[0].day, last: days[days.length - 1].day, count: days.reduce((sum, day) => sum + day.visits, 0) };
  });
  const max = Math.max(0, ...weeks.map((week) => week.count));
  if (!max) return <p className="analytics-empty">No recorded check-ins in this period.</p>;
  const index = selected ?? weeks.findIndex((week) => week.count === max);
  const week = weeks[index];
  return <>
    <p className="analytics-chart-detail" aria-live="polite"><strong>{week.count.toLocaleString("en-IN")}</strong> check-ins · {formatDay(week.first)} – {formatDay(week.last)}</p>
    <div className="analytics-week-chart" role="group" aria-label="Check-ins by week of the month">
      {weeks.map((item, position) => <button key={item.first} type="button" aria-pressed={position === index}
        aria-label={`${formatDay(item.first)} to ${formatDay(item.last)}, ${item.count} check-ins`} onClick={() => setSelected(position)}>
        <span className="analytics-week-track" aria-hidden="true"><span style={{ height: `${item.count / max * 100}%` }} /></span>
        <span>{Number(item.first.slice(-2))}–{Number(item.last.slice(-2))}</span>
      </button>)}
    </div>
  </>;
}
