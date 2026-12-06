// US stock sessions (ET). Stocks now trade about 23 hours a day on weekdays:
//   pre-market  4:00 AM – 9:30 AM
//   regular     9:30 AM – 4:00 PM
//   after hours 4:00 PM – 8:00 PM
//   closed      8:00 PM – 9:00 PM (daily one-hour break)
//   overnight   9:00 PM – 4:00 AM (Sunday night through Friday morning)
// The weekend closure runs from Friday 8:00 PM to Sunday 9:00 PM.
export type NySession = "regular" | "premarket" | "afterhours" | "overnight" | "closed";

// day: 0 = Sunday … 6 = Saturday, in New York time. minutes: since midnight ET.
export function nySessionAt(day: number, minutes: number): NySession {
  const weekday = day >= 1 && day <= 5;
  if ((day >= 0 && day <= 4 && minutes >= 21 * 60) || (weekday && minutes < 4 * 60)) return "overnight";
  if (!weekday) return "closed";
  if (minutes < 9 * 60 + 30) return "premarket";
  if (minutes < 16 * 60) return "regular";
  if (minutes < 20 * 60) return "afterhours";
  return "closed";
}

export const NY_SESSION_LABEL: Record<NySession, { text: string; className: string }> = {
  regular: { text: "● OPEN", className: "text-green-400" },
  premarket: { text: "● PRE-MARKET", className: "text-amber-400" },
  afterhours: { text: "● AFTER HOURS", className: "text-amber-400" },
  overnight: { text: "● OVERNIGHT", className: "text-indigo-300" },
  closed: { text: "● CLOSED", className: "text-gray-600" },
};
