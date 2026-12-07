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

export const NY_SESSION_NAME: Record<NySession, string> = {
  regular: "Regular session",
  premarket: "Pre-market",
  afterhours: "After hours",
  overnight: "Overnight",
  closed: "Break",
};

// The session that comes next and how many minutes until it starts — e.g.
// Sunday 6 PM → overnight in 180 min. Steps minute by minute (at most a few
// thousand steps across a weekend), which keeps it obviously correct.
export function nextNySession(day: number, minutes: number): { session: NySession; minutes: number } {
  const now = nySessionAt(day, minutes);
  let d = day, m = minutes;
  for (let i = 1; i <= 4 * 24 * 60; i++) {
    m++;
    if (m === 24 * 60) { m = 0; d = (d + 1) % 7; }
    const s = nySessionAt(d, m);
    if (s !== now) return { session: s, minutes: i };
  }
  return { session: now, minutes: 0 };
}

// One line for the clock's status bar.
export function nyCountdownText(
  session: NySession,
  next: { session: NySession; minutes: number },
  fmt: (min: number) => string,
): string {
  if (session === "closed") return `${NY_SESSION_NAME[next.session]} opens in ${fmt(next.minutes)}`;
  if (session === "regular") return `NY closes in ${fmt(next.minutes)}`;
  if (next.session === "closed") return `${NY_SESSION_NAME[session]} · closes in ${fmt(next.minutes)}`;
  return `${NY_SESSION_NAME[session]} · ${NY_SESSION_NAME[next.session]} in ${fmt(next.minutes)}`;
}

// Trader sessions in ET (what futures day traders mean by "London" and
// "Asia"), not the stock exchanges' own hours.
//   Asia:   8:00 PM – 12:00 AM ET, Sunday–Thursday evenings
//   London: 2:00 AM – 5:00 AM ET, Monday–Friday
export function isAsiaSession(day: number, minutes: number): boolean {
  return day >= 0 && day <= 4 && minutes >= 20 * 60;
}
export function isLondonSession(day: number, minutes: number): boolean {
  return day >= 1 && day <= 5 && minutes >= 2 * 60 && minutes < 5 * 60;
}
