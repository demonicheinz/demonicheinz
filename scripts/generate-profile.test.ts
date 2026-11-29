import assert from "node:assert/strict";
import { test } from "node:test";
import { parseCalendar, summarizeStreak } from "./contribution-streak.ts";
import { fetchLanguages, renderDailyQuote, renderStack, renderStreak } from "./generate-profile.ts";

test("collects every page and calculates shares from public non-fork repos", async (t) => {
  const repo = { name: "one", fork: false, private: false };
  const paths = new Map<string, unknown>([
    ["/users/heinz/repos?type=owner&per_page=100&page=1", [
      repo, { ...repo, name: "private", private: true },
      ...Array.from({ length: 98 }, () => ({ ...repo, fork: true })),
    ]],
    ["/users/heinz/repos?type=owner&per_page=100&page=2", [{ ...repo, name: "two" }]],
    ["/repos/heinz/one/languages", { TypeScript: 25, CSS: 20 }],
    ["/repos/heinz/two/languages", { TypeScript: 55 }],
  ]);
  t.mock.method(globalThis, "fetch", async (url: string) => {
    const { pathname, search } = new URL(url);
    const path = pathname + search;
    assert.ok(paths.has(path), `Unexpected API request: ${path}`);
    return Response.json(paths.get(path));
  });
  assert.deepEqual(await fetchLanguages("heinz"), [
    { name: "TypeScript", percent: 80 }, { name: "CSS", percent: 20 },
  ]);
});

test("rejects empty language data before generating cards", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json([]));
  await assert.rejects(fetchLanguages("heinz"), /No language data/);
});

test("reads dated tooltips and counts streaks across a year boundary", () => {
  const days = parseCalendar(`
    <td id="day2" data-date="2024-01-01">
    <td data-date="2023-12-31" id="day1">
    <td data-date="2024-01-02" id="day3">
    <tool-tip for="day3">No contributions on January 2nd.</tool-tip>
    <tool-tip for="day2">1 contribution on January 1st.</tool-tip>
    <tool-tip for="day1">1,234 contributions on December 31st.</tool-tip>
  `);
  const result = summarizeStreak(days, "2023-12-31", "2024-01-02");
  assert.equal(result.total, 1235);
  assert.equal(result.current, 2);
  assert.deepEqual(result.longest, { count: 2, start: "2023-12-31", end: "2024-01-01" });
  assert.throws(() => summarizeStreak(days, "2023-12-31", "2024-01-03"), /Missing contribution count/);
  days.set("2024-01-03", 0);
  assert.equal(summarizeStreak(days, "2023-12-31", "2024-01-03").current, 0);
});

test("renders continuously animated cards with support for reduced motion", () => {
  const languages = [{ name: "A & B", percent: 75 }, { name: "TypeScript", percent: 20 }, { name: "CSS", percent: 5 }];
  const stack = renderStack(languages);
  const streak = renderStreak(summarizeStreak(new Map([["2024-01-01", 1]]), "2024-01-01", "2024-01-01"));
  assert.match(stack, /A &amp; B/);
  assert.match(stack, />TS<\/text>/);
  assert.match(stack, /class="bar"[^>]+width="402\.00"/);
  assert.match(stack, /class="bar"[^>]+fill="#a78bfa"/);
  assert.match(streak, /class="ring-orbit"/);
  assert.match(streak, /Longest streak/);
  for (const card of [stack, streak]) {
    assert.match(card, /<animateMotion[^>]+repeatCount="indefinite"/);
    assert.match(card, /prefers-reduced-motion: reduce[^}]+animation: none/);
    assert.match(card, /\.frame-signal \{ display: none; \}/);
  }
});

test("rotates quotes at UTC midnight and escapes SVG text", () => {
  const quotes = [{ text: "Less & better.", author: "A < B" }, { text: "Test the smallest change.", author: "B" }];
  const start = new Date("2026-11-29T00:00:00Z");
  const first = renderDailyQuote(quotes, start);
  assert.equal(first, renderDailyQuote(quotes, new Date("2026-11-29T23:59:59Z")));
  const next = renderDailyQuote(quotes, new Date("2026-11-30T00:00:00Z"));
  assert.notEqual(first, next);
  assert.match(first + next, /Less &amp; better/);
  assert.match(first + next, /A &lt; B/);
  assert.doesNotMatch(first, /<title>/);
  assert.match(first, /<text x="300" y="50" text-anchor="middle"/);
  assert.match(first, /<text x="568" y="91" text-anchor="end"/);
});
