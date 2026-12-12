# Headache Diary

A quick, private headache and migraine diary for Obsidian. Log a day in a few taps — on your phone during an attack, or later on your desktop — and keep every record as a plain Markdown note you own.

> Status: early development. The quick log and the logging link work; the calendar, the monthly medication count and the doctor export are next.

## What it does

- **Quick log.** Four large pain buttons (no pain, mild, moderate, severe), then your medication and possible triggers. Every tap saves; there is nothing to confirm. Tap a selected choice again to undo it.
- **One note per day.** `Headache Diary/2026-03-14.md`, with the record in its properties. Use them in Bases, search or any other plugin, and they stay readable if you remove this plugin.
- **Honest records.** A day you did not log stays unknown. The plugin never fills in "no pain" or "no medication" for you, and it records which medication you took on a day, not doses.
- **Logging links** for phone shortcuts and launchers (see below).
- **Private.** No network access, no telemetry. Your diary never leaves your vault.

Headache Diary is a record-keeping tool. It does not diagnose and gives no medical advice.

## Use

Click the brain icon in the ribbon or run **Headache Diary: Log today**. Use the arrows to log an earlier day.

A day note looks like this:

```yaml
---
date: 2026-03-14
pain: severe
medication_status: taken
medication: [Sumatriptan]
triggers: [Sleep]
---
```

## Logging links

Open these links from an iOS Shortcut, an Android launcher, Raycast or Alfred to log without opening the dialog:

```text
obsidian://headache-diary?pain=severe
obsidian://headache-diary?pain=moderate&medication=Sumatriptan,Paracetamol&trigger=Sleep
obsidian://headache-diary?medication=none&date=2026-03-13
obsidian://headache-diary
```

`pain` is `none`, `mild`, `moderate` or `severe`. `medication` and `trigger` take comma-separated names; `medication=none` (on its own) records that you took nothing. `date` (YYYY-MM-DD, today by default) cannot be in the future. A link without anything to log opens the quick log. Adding the same medication twice records it once.

## Settings

- **Folder** for the day notes (default `Headache Diary`).
- **Medication**: the choices in the quick log, each with a class (triptan, simple pain reliever, other) for the monthly medication count.
- **Possible triggers**: comma-separated.

## Development

```bash
npm ci
./scripts/check.sh
```

See [CONTRIBUTING.md](CONTRIBUTING.md). Tests and screenshots use synthetic data only.

## License

[MIT](LICENSE)
