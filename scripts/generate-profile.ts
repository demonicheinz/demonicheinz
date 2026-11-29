import { mkdir, writeFile } from "node:fs/promises";
import { fetchStreak } from "./contribution-streak.ts";

const WIDTH = 600;
const COLORS = new Map([
  ["TypeScript", "#3178c6"], ["JavaScript", "#f1e05a"], ["CSS", "#663399"],
  ["PHP", "#777bb4"], ["HTML", "#e34c26"], ["Python", "#3572a5"],
  ["Shell", "#89e051"], ["Dart", "#00b4ab"], ["Java", "#b07219"],
]);
const LANGUAGE_BADGES = new Map([
  ["TypeScript", "TS"], ["JavaScript", "JS"], ["CSS", "CSS"], ["PHP", "PHP"],
  ["HTML", "HTML"], ["Python", "PY"], ["Shell", "$_"], ["Dart", "D"], ["Java", "JV"],
]);

type Repo = { name: string; fork: boolean; private: boolean };
type Language = { name: string; percent: number };
type Quote = { text: string; author: string };

async function github<T>(path: string): Promise<T> {
  const token = process.env.GH_STATS_TOKEN;
  const response = await fetch(`https://api.github.com${path}`, {
    headers: {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`GitHub API ${response.status} for ${path}`);
  return response.json();
}

export async function fetchLanguages(username: string): Promise<Language[]> {
  const user = encodeURIComponent(username);

  const repos: Repo[] = [];
  for (let page = 1; ; page++) {
    const batch = await github<Repo[]>(`/users/${user}/repos?type=owner&per_page=100&page=${page}`);
    repos.push(...batch.filter((repo) => repo.fork === false && repo.private === false));
    if (batch.length < 100) break;
  }

  const bytes = new Map<string, number>();
  for (const repo of repos) {
    const sizes = await github<Record<string, number>>(`/repos/${user}/${encodeURIComponent(repo.name)}/languages`);
    for (const [name, size] of Object.entries(sizes)) {
      if (!Number.isSafeInteger(size) || size < 0) throw new Error("Invalid language size");
      if (size > 0) bytes.set(name, (bytes.get(name) ?? 0) + size);
    }
  }

  const total = [...bytes.values()].reduce((sum, size) => sum + size, 0);
  if (!total) throw new Error("No language data for public non-fork repositories");
  return [...bytes]
    .sort(([a, sizeA], [b, sizeB]) => sizeB - sizeA || a.localeCompare(b, "en"))
    .slice(0, 5)
    .map(([name, size]) => ({ name, percent: (size / total) * 100 }));
}

const escapeXml = (value: string) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

function card(title: string, subtitle: string, height: number, body: string): string {
  const header = title ? `  <g clip-path="url(#panel-clip)" aria-hidden="true">
    <path d="M24 81H${WIDTH - 24}" stroke="#304463"/>
    <rect class="sweep" x="0" y="80" width="240" height="2" fill="url(#signal)"/>
  </g>
  <text x="32" y="40" class="heading" font-size="26">${title}</text>
  <text x="32" y="63" class="muted" font-size="13">${subtitle}</text>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${height}" viewBox="0 0 ${WIDTH} ${height}" role="img"${title ? "" : ' aria-label="Daily programming quote" aria-describedby="quote-description"'}>
${title ? `  <title>${title}</title>` : ""}
  <defs>
    <linearGradient id="signal">
      <stop stop-color="#7df9ff" stop-opacity="0"/>
      <stop offset=".5" stop-color="#7df9ff"/>
      <stop offset="1" stop-color="#7df9ff" stop-opacity="0"/>
    </linearGradient>
    <pattern id="grid" width="32" height="32" patternUnits="userSpaceOnUse">
      <path d="M32 0H0V32" fill="none" stroke="#8a9bb9" stroke-opacity=".08"/>
    </pattern>
    <clipPath id="panel-clip"><rect x="1" y="1" width="${WIDTH - 2}" height="${height - 2}" rx="23"/></clipPath>
  </defs>
  <style>
    text { font-family: ui-monospace, Consolas, monospace; fill: #edf4ff; }
    .heading { font-family: system-ui, sans-serif; font-weight: 700; }
    .muted { fill: #aebed7; }
    .neon { fill: #7df9ff; }
    .bar { transform-box: fill-box; transform-origin: left center; animation: grow .95s cubic-bezier(.16, 1, .3, 1) var(--delay, 0s) backwards; }
    .sweep { opacity: 0; animation: sweep 7s ease-in-out infinite; }
    .ring-orbit { transform-origin: 300px 140px; animation: orbit 5.5s linear infinite; }
    @keyframes grow { from { transform: scaleX(0); } }
    @keyframes sweep {
      0% { opacity: 0; transform: translateX(-250px); }
      25%, 65% { opacity: .9; }
      100% { opacity: 0; transform: translateX(590px); }
    }
    @keyframes orbit { from { transform: rotate(-360deg); } }
    @media (prefers-reduced-motion: reduce) {
      .bar, .sweep, .ring-orbit { animation: none; }
      .frame-signal { display: none; }
    }
  </style>
  <rect width="${WIDTH}" height="${height}" rx="24" fill="#080c18"/>
  <rect x="1" y="1" width="${WIDTH - 2}" height="${height - 2}" rx="23" fill="url(#grid)" stroke="#3178c6" stroke-opacity=".3"/>
  <g class="frame-signal" aria-hidden="true">
    <circle r="5" fill="#7df9ff" opacity=".24"/>
    <circle r="2" fill="#7df9ff"/>
    <animateMotion dur="15s" repeatCount="indefinite"
      path="M${WIDTH - 24} 1 A23 23 0 0 1 ${WIDTH - 1} 24 V${height - 24} A23 23 0 0 1 ${WIDTH - 24} ${height - 1} H24 A23 23 0 0 1 1 ${height - 24} V24 A23 23 0 0 1 24 1 Z"/>
  </g>
${header}
${body}
</svg>
`;
}

export function renderStack(languages: Language[]): string {
  const rows = languages.map(({ name, percent }, index) => {
    const y = 115 + index * 43;
    const color = COLORS.get(name) ?? "#7df9ff";
    const barColor = name === "CSS" ? "#a78bfa" : color;
    const badge = LANGUAGE_BADGES.get(name);
    return `  <g>
    <g transform="translate(32 ${y - 14})" aria-hidden="true">
      <rect width="28" height="18" rx="4" fill="${color}" fill-opacity=".22" stroke="${color}" stroke-opacity=".85"/>
      ${badge
        ? `<text x="14" y="12" text-anchor="middle" font-size="9" font-weight="700">${badge}</text>`
        : '<path d="M11 6l-3 3 3 3m6-6 3 3-3 3" fill="none" stroke="#edf4ff" stroke-linecap="round" stroke-linejoin="round"/>'}
    </g>
    <text x="70" y="${y}" font-size="15">${escapeXml(name)}</text>
    <text x="568" y="${y}" class="neon" text-anchor="end" font-size="14">${percent.toFixed(1)}%</text>
    <rect x="32" y="${y + 10}" width="536" height="5" rx="2.5" fill="#26334e"/>
    <rect class="bar" x="32" y="${y + 10}" width="${(536 * percent / 100).toFixed(2)}" height="5" rx="2.5" fill="${barColor}" style="--delay: ${index * 90}ms"/>
  </g>`;
  });
  return card("Top languages", "Share of code in public non-fork repositories", 112 + languages.length * 43, rows.join("\n"));
}

const number = new Intl.NumberFormat("en-US");
const date = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const formatDate = (day: string) => date.format(new Date(day));

export function renderStreak({ since, today, total, current, longest }: Awaited<ReturnType<typeof fetchStreak>>): string {
  return card("Contribution streak", "GitHub contribution calendar", 247, `  <g text-anchor="middle">
    <path d="M202 105v117m196-117v117" fill="none" stroke="#304463"/>
    <circle cx="300" cy="140" r="33" fill="#080c18" stroke="#944b94" stroke-width="2"/>
    <g class="ring-orbit" aria-hidden="true">
      <path d="M300 107a33 33 0 0 1 33 33" fill="none" stroke="#ff6cba" stroke-width="2.5" stroke-linecap="round"/>
      <circle cx="333" cy="140" r="3.5" fill="#ff91ce"/>
    </g>
    <g aria-hidden="true">
      <circle cx="300" cy="107" r="9" fill="#080c18" stroke="#944b94"/>
      <path d="M300 100c2 3 0 4 2 6l1-2c3 4 0 8-3 8a4 4 0 0 1-4-4c0-3 3-4 4-8z" fill="#ff91ce"/>
    </g>
    <text x="104" y="140" dominant-baseline="central" class="neon" font-size="28" font-weight="700">${number.format(total)}</text>
    <text x="300" y="140" dominant-baseline="central" font-size="25" font-weight="700" style="fill:#ffaad7">${number.format(current)}</text>
    <text x="492" y="140" dominant-baseline="central" class="neon" font-size="28" font-weight="700">${number.format(longest.count)}</text>
    <text x="104" y="198" font-size="13">Total contributions</text>
    <text x="300" y="198" font-size="13">Current streak</text>
    <text x="492" y="198" font-size="13">Longest streak</text>
    <text x="104" y="220" class="muted" font-size="10.5">Since ${formatDate(since)}</text>
    <text x="300" y="220" class="muted" font-size="10.5">As of ${formatDate(today)}</text>
    <text x="492" y="220" class="muted" font-size="10.5">${longest.count ? `${formatDate(longest.start)} – ${formatDate(longest.end)}` : "—"}</text>
  </g>`);
}

export function renderDailyQuote(quotes: Quote[], now = new Date()): string {
  if (!quotes.length) throw new Error("No quotes configured");
  const day = Math.floor(now.getTime() / 86_400_000);
  const quote = quotes[day % quotes.length];
  const lines: string[] = [];
  let line = "";
  for (const word of `“${quote.text}”`.split(/\s+/)) {
    if (line && line.length + word.length + 1 > 43) {
      lines.push(line);
      line = "";
    }
    line = line ? `${line} ${word}` : word;
  }
  lines.push(line);
  const height = 116 + (lines.length - 1) * 27;
  const text = lines.map((line, index) =>
    `  <text x="${WIDTH / 2}" y="${50 + index * 27}" text-anchor="middle" font-size="19" style="fill:#dfd3ff">${escapeXml(line)}</text>`).join("\n");
  return card("", "", height, `  <desc id="quote-description">${escapeXml(quote.text)} — ${escapeXml(quote.author)}</desc>
${text}
  <text x="${WIDTH - 32}" y="${height - 25}" text-anchor="end" font-size="13" style="fill:#7df9ff">— ${escapeXml(quote.author)}</text>`);
}

if (import.meta.main) {
  const username = process.env.GH_USERNAME ?? "demonicheinz";
  const target = process.argv[2];
  if (target && !["streak", "stack", "quote"].includes(target)) throw new Error("Expected streak, stack, or quote");
  await mkdir("assets", { recursive: true });
  if (!target || target === "quote") {
    const { default: quotes } = await import("./quotes.json", { with: { type: "json" } });
    await writeFile("assets/quote.svg", renderDailyQuote(quotes));
  }
  if (!target || target === "streak") await writeFile("assets/streak.svg", renderStreak(await fetchStreak(username)));
  if (!target || target === "stack") await writeFile("assets/stack.svg", renderStack(await fetchLanguages(username)));
}
