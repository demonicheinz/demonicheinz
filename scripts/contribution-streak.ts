const FIRST_YEAR = 2023;
const DAY = 86_400_000;
const isoDate = (time: number) => new Date(time).toISOString().slice(0, 10);

export function parseCalendar(html: string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const [, id, count] of html.matchAll(/<tool-tip\b[^>]*\bfor="([^"]+)"[^>]*>\s*(No|[\d,]+) contributions?\s+on\b/g)) {
    counts.set(id, count === "No" ? 0 : Number(count.replaceAll(",", "")));
  }
  const days = new Map<string, number>();
  for (const [cell] of html.matchAll(/<td\b[^>]*\bdata-date="\d{4}-\d{2}-\d{2}"[^>]*>/g)) {
    const date = cell.match(/\bdata-date="([^"]+)"/)![1];
    const id = cell.match(/\sid="([^"]+)"/)?.[1];
    const count = id && counts.get(id);
    if (typeof count === "number" && Number.isSafeInteger(count)) days.set(date, count);
  }
  return days;
}

export function summarizeStreak(days: Map<string, number>, since: string, today: string) {
  const first = Date.parse(since);
  const last = Date.parse(today);
  let total = 0;
  let run = 0;
  let current = 0;
  let longest = { count: 0, start: "", end: "" };
  for (let time = first; time <= last; time += DAY) {
    const date = isoDate(time);
    const count = days.get(date);
    if (count === undefined) throw new Error(`Missing contribution count for ${date}`);
    total += count;
    if (time === last && count === 0) current = run;
    run = count > 0 ? run + 1 : 0;
    if (time === last && count > 0) current = run;
    if (run > longest.count) {
      longest = { count: run, start: isoDate(time - (run - 1) * DAY), end: date };
    }
  }
  return { since, today, total, current, longest };
}

export async function fetchStreak(username: string) {
  const today = new Date().toISOString().slice(0, 10);
  const days = new Map<string, number>();
  // shortcut: reads GitHub's public calendar HTML, switch to GraphQL if the markup changes.
  for (let year = FIRST_YEAR; year <= Number(today.slice(0, 4)); year++) {
    const from = `${year}-01-01`;
    const to = `${year}-12-31`;
    const url = `https://github.com/users/${encodeURIComponent(username)}/contributions?from=${from}&to=${to < today ? to : today}`;
    const response = await fetch(url, { headers: { "Accept-Language": "en" }, signal: AbortSignal.timeout(15_000) });
    if (!response.ok) throw new Error(`GitHub contribution calendar HTTP ${response.status} for ${year}`);
    for (const [date, count] of parseCalendar(await response.text())) days.set(date, count);
  }
  return summarizeStreak(days, `${FIRST_YEAR}-01-01`, today);
}
