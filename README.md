# Headache Diary

A quick, private headache and migraine diary for Obsidian. Log a day in a few taps — on your phone during an attack, or later on your desktop — and keep every record as a plain Markdown note you own.

> Status: early development. The quick log, the logging links and the overview base work; a calendar view and a doctor export are next.

## What it does

- **Quick log.** Four large choices in one colour scheme — 🟢 no pain, 🟠 pain present, 🔴 severe pain, 🔵 tension headache — then your medication and possible triggers. Every tap saves; there is nothing to confirm. Tap a selected choice again to undo it.
- **One note per day.** `headache-diary/2026-03-14.md`, with the record in its properties. Use them in Bases, search or any other plugin, and they stay readable if you remove this plugin.
- **Honest records.** A day you did not log stays unknown. The plugin never fills in "no pain" or "no medication" for you, and it records which medication you took on a day, not doses.
- **Overview base** with your month at a glance and the counts a doctor asks for: headache days, severe days, medication days, triptan days and pain reliever days per month.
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
medication_class: [triptan]
triggers: [Sleep]
---
```

## Pain scale

| Choice | Stored as |
| --- | --- |
| 🟢 No pain | `pain: none` |
| 🟠 Pain present | `pain: moderate` (a `mild` you typed yourself is kept) |
| 🔴 Severe pain | `pain: severe` |
| 🔵 Tension | `pain: moderate` and `headache_type: tension` |

Choosing another option removes a tension marker; any other `headache_type` you set yourself stays. Tap a selected choice again to return the day to unknown.

## Overview

Run **Headache Diary: Open overview**. The first time it creates `headache-diary.base` in the diary folder (it never overwrites one); edit it like any base. Its views:

- **This month**: every day with its status (🟢 No pain, 🟠 Pain present, 🔴 Severe pain, 🔵 Tension, ◌ Not logged), medication and triggers, and the month's totals.
- **Per month**: one group per month with the number of logged days, headache days, severe days, medication days, triptan days and pain reliever days.
- **Headache days** and **Medication days**: just those days.

Every number counts days. A day without a pain entry counts as not logged, never as a day without pain. To count by class, each day note also gets a `medication_class` property. The plugin manages it from your medication settings, so edit the class in the settings, not in the note. After changing a medication's class, close the settings (or run **Update medication classes in all days**) and the existing days follow, also when the change arrives from another device.

The base looks at day notes (named `YYYY-MM-DD`) directly in the diary folder. If you change the folder later, run **Open overview** again: it creates a base in the new folder, and the old one keeps looking at the old folder.

## Logging links

Open these links from an iOS Shortcut, an Android launcher, Raycast or Alfred to log without opening the dialog:

```text
obsidian://headache-diary?pain=severe
obsidian://headache-diary?pain=tension
obsidian://headache-diary?pain=moderate&medication=Sumatriptan,Paracetamol&trigger=Sleep
obsidian://headache-diary?medication=none&date=2026-03-13
obsidian://headache-diary
```

`pain` is `none`, `pain` (pain present), `severe` or `tension`; `mild` and `moderate` also work and are kept as written. `medication` and `trigger` take comma-separated names; `medication=none` (on its own) records that you took nothing. `date` (YYYY-MM-DD, today by default) cannot be in the future. A link without anything to log opens the quick log. Adding the same medication twice records it once.

## Settings

- **Folder** for the day notes (default `headache-diary`).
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
