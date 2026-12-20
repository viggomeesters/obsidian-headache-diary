# Headache Diary

A quick, private headache and migraine diary for Obsidian. Log a day in a few taps and keep every record as a plain Markdown note you own. A dashboard shows your month, how it compares with the month before, and your patterns over the years.

![The dashboard in a dark theme: month calendar with a coloured dot per day, the selected day, month cards and the month-by-month grid](docs/images/dashboard-dark.png)

> In the [Obsidian community directory](https://community.obsidian.md/plugins/headache-diary). Tested on desktop (macOS); the phone layout was last tested at 0.1.1. A doctor export is next; changes are in the [changelog](CHANGELOG.md). Screenshots use made-up data.

## What it does

- **Dashboard.** Click the brain icon and see your diary at a glance: a month calendar with a coloured dot per day and the selected day's notes, this month compared with the same days of last month, a month-by-month grid with changes, headache days per month (severe and not severe), headache by weekday, episodes, possible triggers, and a year of dots to compare years.
- **A log per day.** Each time you log, the day note gets a timestamped entry with the pain level, medication, triggers and your note, so a quiet morning and a bad afternoon both stay visible.
- **Preventive medication.** Record when you start, change or stop a preventive; the dashboard shows what you take now and marks changes in the calendar and the monthly chart.
- **Quick log.** Four large choices in one colour scheme — 🟢 no pain, 🟠 pain present, 🔴 severe pain, 🔵 tension headache — then your medication and possible triggers. Every tap saves; there is nothing to confirm. Tap a selected choice again to undo it.
- **One note per day.** `headache-diary/2026-03-14.md`, with the record in its properties. Use them in Bases, search or any other plugin, and they stay readable if you remove this plugin.
- **Honest records.** A day you did not log stays unknown. The plugin never fills in "no pain" or "no medication" for you, and it records which medication you took on a day, not doses.
- **Overview base** with your month at a glance and the counts a doctor asks for: headache days, severe days, medication days, triptan days and pain reliever days per month.
- **Logging links** for phone shortcuts and launchers (see below).
- **Private.** No network access, no telemetry. Your diary never leaves your vault (see *Privacy and access* below).

Headache Diary is a record-keeping tool. It does not diagnose and gives no medical advice.

## Install

In Obsidian, open **Settings → Community plugins** (turn community plugins on if they are off), choose **Browse**, search for **Headache Diary**, then **Install** and **Enable**. Updates arrive through Obsidian. The plugin's page: [community.obsidian.md/plugins/headache-diary](https://community.obsidian.md/plugins/headache-diary).

## Use

Click the brain icon in the ribbon (or run **Headache Diary: Open dashboard**) to open the dashboard. **Log today** in its header opens the quick log for today; tap a day in the calendar to see it and *Edit day* to log it. **Headache Diary: Log today** opens the full quick log directly; use its arrows for an earlier day.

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

A day can also carry `headache_reported: true` without a pain value (for example from an import): it shows as 🟠 *Headache, level unknown* and counts as a headache day, never as severe; choosing a level replaces it.

Choosing another option removes a tension marker; any other `headache_type` you set yourself stays. Tap a selected choice again to return the day to unknown.

## Dashboard

The dashboard has a header and seven sections:

- **Header**: how many days of this month you logged, **Log today**, the overview base, and *Record a preventive medication change*. Below it, the preventive medication you take now.
- **Month calendar**: one dot per day in the diary colours; small marks for medication, notes and a preventive change; a dashed ring for a day you did not log; a ring around today. Tap a day to show it below the calendar with its medication, triggers and notes, and *Edit day* to log it.
- **Month cards**: headache, severe, medication and triptan days, each with the change against the same days of the previous month (for a past month, the whole previous month); days since the last headache; your current and longest pain-free streak.
- **Month by month**: a grid of the last 12 or 24 months with logged, headache, severe, not severe, medication and triptan days, each with the change against the month before (▲ more, ▼ fewer); a darker cell means more days.
- **Year by year**: the same columns per year, plus headache days a month (per logged day, so a partly logged year is not pulled down); this year is compared with the same days of last year. A change is shown only when both periods were logged about equally well.
- **Statistics**: headache days per month, split into severe and not severe, with the average and markers for preventive changes; the last three months against the three before; the share of logged days with a headache per weekday.
- **Patterns**: episodes (headache days in a row count as one) with their number, average length and the longest; possible triggers with their share of headache days and the headache rate on days with and without them.
- **Year**: one dot per day for a whole year, like a habit tracker.

A day you did not log is never counted as pain-free. The triptan reference (10 days a month, from the ICHD-3 criteria for medication overuse) is shown for orientation only; it is not advice.

### In a note

Show the dashboard, or some sections of it, in any note:

````markdown
```headache-diary
show: months, calendar
```
````

Sections: `calendar`, `months`, `grid`, `years`, `stats`, `patterns`, `year`. Without a `show` line you get the whole dashboard, including its header with *Log today*.

## The day's log

Each time you log, the day note gets one entry under `## Activity`: the time, the day as it stands (pain level, medication, triggers) and what you typed. Taps save the day's properties at once; the entry is written when you press **Enter** or **Save** in the note field, **Done**, or close the quick log. Shift+Enter adds a line. Opening and closing without a change writes nothing, and typed text is never dropped.

```markdown
## Activity

> [!activity-day|2026-03-14] Saturday 14 March 2026

> [!activity-message|human] Me
> 🟢 No pain · Medication: none
>
> *08:10 · Me · Headache Diary*

> [!activity-message|human] Me
> 🟠 Pain present · Medication: Rizatriptan · Triggers: Stress
>
> Started behind the left eye
>
> *14:32 · Me · Headache Diary*
```

The entries use the format of [Bubble Vault](https://github.com/viggomeesters/obsidian-bubble-vault). With Bubble Vault they show as chat bubbles, and the heading, callout names, language of the day line and author come from `.bubble-vault/profile.toml`; without it they are ordinary callouts with the author "Me". A link that logs a day (see below) adds an entry too.

### Day notes as Bubble Vault events

With Bubble Vault installed (setting *Note format*: Automatic, the default), each logged day is an event package such as `dossiers/headache-diary/20261213-headache-day/20261213-headache-day.md`, made by Bubble Vault itself through its [plugin API](https://github.com/viggomeesters/obsidian-bubble-vault/blob/main/docs/plugin-api.md), so it follows your vault's profile exactly: event properties, title, Back and Finder buttons and owner block, with the diary properties next to them. Notes and link-logged entries become Activity bubbles. The days go in the dossier of *Event folder*; leave it empty and the first day makes a *Headache diary* dossier (or uses one you already have) and fills it in. Diary days stay out of Bubble Vault's unprocessed events and AI prompt; a day with a typed note is opened for processing, so the note can be worked into the dossier. In a vault with a Bubble Vault profile but without the plugin, the diary writes the same packages itself. **Headache Diary: Move day notes into Bubble Vault events** moves plain day notes into packages; Obsidian updates links to them. Choose *Plain notes* to keep `YYYY-MM-DD.md`; without Bubble Vault that is what you get, in the folder `headache-diary`.

Day notes from version 0.1 keep their `## Notes` list and still show in the quick log and dashboard. **Headache Diary: Move day notes to the Activity format** converts them: one entry with the day's properties, with `—` as the time because that time is not known, and one entry per old note with its own time. Notes whose *Notes* section holds anything but a list are left alone and listed in the developer console. Other text in the note stays as it is.

## Preventive medication

Run **Headache Diary: Record a preventive medication change** (or the pill bottle in the dashboard header) and choose start, dose change or stop, the medication and the dose. Each change is its own Bubble Vault event in the event folder (`YYYYMMDD-headache-regimen/YYYYMMDD-headache-regimen.md`, category `headache-regimen`); one change per date. Notes that earlier versions wrote in `preventive/YYYY-MM-DD.md` are still read. A change is not a daily intake and never counts as a medication day.

## Export for a doctor visit

Run **Headache Diary: Export diary for a period** and choose the first and last day (the last three months by default). The plugin writes two new files to `headache-diary/exports/` and opens the summary:

- `headache-diary-<from>-to-<to>.md`: days logged and not logged, pain-free, headache and severe days, medication days per class and per month with the ICHD-3 reference (triptans on 10 or more days a month, simple pain relievers on 15 or more) as neutral information, triggers, and the days one by one.
- `headache-diary-<from>-to-<to>.csv`: one row per day with the date, whether it was logged, status, pain, medication status, medication, medication classes, the effect of acute medication (the property `acute_effect`, which you add by hand: `stayed-away`, `came-back` or `did-not-ease`; empty on days without medication) and triggers. The file is UTF-8 with a byte order mark and comma-separated; with a Dutch or other comma-decimal locale, import it in your spreadsheet rather than double-clicking it.

A day without a pain entry is exported as *not logged*, never as a day without pain; a day without a medication entry is *unknown*, never "no medication". Medication counts days, not doses. The export makes no diagnosis and gives no advice. It never overwrites a file: a second export of the same period gets a number (`… 2.md`).

## Overview base

The overview base needs Obsidian 1.9.10 or later with the core plugin Bases turned on; the dashboard and quick log work without it.

Run **Headache Diary: Open overview**. The first time it creates `headache-diary.base` in the diary folder (it never overwrites one); edit it like any base. Its views:

- **This month**: every day with its status (🟢 No pain, 🟠 Pain present, 🔴 Severe pain, 🔵 Tension, 🟠 Headache, level unknown, ◌ Not logged), medication and triggers, and the month's totals.
- **Per month**: one group per month with the number of logged days, headache days, severe days, medication days, triptan days and pain reliever days.
- **Headache days** and **Medication days**: just those days.

Every number counts days. A day without a pain entry (or `headache_reported`) counts as not logged, never as a day without pain. To count by class, each day note also gets a `medication_class` property. The plugin manages it from your medication settings, so edit the class in the settings, not in the note. After changing a medication's class, close the settings (or run **Update medication classes in all days**) and the existing days follow, also when the change arrives from another device.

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
- **Properties for diary notes**: `key: value` lines added to every note the plugin writes, when missing — for vaults with rules on other properties. Day and preventive events always get `type: event` and their own `category`; those two keys are not taken from here. Empty by default.

A medication you list with a dose (`Sumatriptan 50mg`) counts as the medication in your settings (`Sumatriptan`).

## Screenshots

| Statistics, patterns and the year | Light theme |
| --- | --- |
| ![Headache days per month, headache by weekday, episodes, possible triggers and a year of dots](docs/images/statistics-dark.png) | ![The dashboard in a light theme](docs/images/dashboard-light.png) |

## Privacy and access

- **Network:** none. The plugin makes no requests and sends nothing anywhere.
- **Vault access:** to find your day notes, the plugin lists the vault's Markdown files and keeps the ones directly in the diary folder named `YYYY-MM-DD.md`, plus the regimen events (category `headache-regimen`) and `preventive/` inside it. It reads their properties through Obsidian's metadata cache, and reads a note's text only to show or add log entries. It reads `.bubble-vault/profile.toml` when it exists, for the format of those entries.
- **Writes:** only notes in the diary folder and the event folder (day notes and preventive notes) and, when you ask for it, the overview base and new export files in `exports/` inside the diary folder. It changes only its own properties, adds entries at the end of the `## Activity` section and, when you run the move command, turns the *Notes* list into entries; also automatically after you change a medication's class, and never deletes a note.
- **Clipboard, shell, files outside the vault:** not used.

## Release files

Releases are built from a clean checkout of the tagged commit and include `SHA256SUMS.txt`. GitHub Actions is not available for this repository at the moment, so there is no GitHub build attestation yet; check the files with `shasum -a 256 -c SHA256SUMS.txt`.

## Development

```bash
npm ci
./scripts/check.sh
```

See [CONTRIBUTING.md](CONTRIBUTING.md). Tests and screenshots use synthetic data only.

## License

[MIT](LICENSE)
