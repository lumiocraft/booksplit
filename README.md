# Booksplit

Give it a reading list and a deadline. It splits the pages over the days you actually have, skips your days off, and tells you what to read each day. One HTML page, no install, nothing uploaded.

![Booksplit splitting four readings over two weeks](docs/plan.svg)

## Why this exists

A GitHub search for reading planners finds a handful of tiny repos with no stars and no tests, and none that handles several readings of different difficulty with days off and a calendar export. Booksplit does that. It is a small tool, and it does one job.

## Use it

1. Open `index.html` in a browser.
2. Press **Load example**, then replace it with your readings.
3. Set the start date, deadline and days off.
4. Read the plan, print it, or press **Download .ics** to get one all-day event per study day.

### Line format

```
Title | pages | effort (optional) | pages already done (optional)
Intro to Psychology, ch. 1-4 | 96
Statistics textbook, ch. 5-7 | 70 | 2
Case study pack | 45 | 1.5 | 10
```

- **effort** is a multiplier from 0.25 to 5. 1 is a normal page. 2 means a page takes you twice as long, so you get fewer of them per day.
- **pages already done**: those pages are left out. Change the number and the start date to re-plan from today when you fall behind.
- Lines starting with `#` or `//` are ignored. Bad lines are reported with their line number and skipped.

## How the plan is made

Readings are scheduled in the order you list them. The remaining effort is divided evenly over the study days, and pages are handed out in whole numbers, so a day may be a page or two off. A reading can be split over several days. Every page is scheduled exactly once, and the last study day takes whatever is left.

If you set a daily limit and the plan needs more, it shows a warning. It does not cut your readings.

![Bad input and a date range that is too long](docs/errors.svg)

## Tests

```
node --test
```

Needs Node 20 or newer. 15 tests cover parsing, every page scheduled exactly once and in order, even spread, days off, effort, progress, the daily limit, bad dates, the date limit and the `.ics` text.

## Honest limits

- It plans by pages and a simple effort multiplier. It does not know how fast you read or how hard a text is.
- The even spread is a simple rule. It does not put harder readings first or leave a buffer before the deadline. Set your deadline a day early if you want one.
- Readings are in list order. It does not reorder them.
- Up to 200 readings and 366 days. Pages go up to 100,000 per reading.
- The `.ics` file is all-day events with plain text titles. It has not been tested in real calendar apps.
- Dates are plain calendar dates, no time zones. The default start is today's date on your device.
- Tested in desktop Chrome (headless) and Node. Not tested on phones or screen readers. Print layout was not checked in a real printer.
- Your last input is saved in this browser (localStorage) after a successful plan. Nothing leaves your device.

## Design

Amber accent: amber means steady focus and pacing. Warm charcoal background, solid fills, no gradients or glows.

## License

MIT, see `LICENSE`.

---

Made by Lumiocraft - https://github.com/lumiocraft
