# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.4.0] - 2026-12-20

### Changed

- Records follow Bubble Vault's event shape (#54). A day event is always `type: event`: the setting *Properties for diary notes* can no longer set `type` or `category` on an event, and a day note that had `type: entry` is corrected the next time the plugin writes to it. A preventive medication change is now an event package `YYYYMMDD-headache-regimen/YYYYMMDD-headache-regimen.md` with `category: headache-regimen`, the event header and the change under `## Change`; it is recognized by its category, and loose notes in `preventive/` are still read. Exports are derived files and no longer take `type` or `category` from that setting.

## [0.3.0] - 2026-12-17

### Added

- **Export diary for a period** writes a Markdown summary and a CSV with one row per day for a doctor visit, as new files in the diary's `exports` folder. Days without a pain entry are exported as not logged, never as pain-free; medication counts days per class and month, with the ICHD-3 reference thresholds as neutral information. It never overwrites a file (#51).

## [0.2.0] - 2026-12-16

### Changed

- With Bubble Vault installed, each logged day is an event package made through Bubble Vault's plugin API (Bubble Vault with API 1.x), so it follows the vault's profile exactly; notes and link-logged entries become Activity bubbles through it. Day events go in the dossier of *Event folder*; empty, the first day makes a *Headache diary* dossier (or reuses one) and fills the setting in. Days are marked as needing no wiki processing until a note is typed, so they stay out of Bubble Vault's unprocessed events and AI prompt. The setting *Day notes* is now *Note format* (Automatic, Plain notes, Bubble Vault); Automatic uses events when Bubble Vault is installed or the vault has its profile. A diary whose day events already sit in the diary folder (no *Event folder* set) keeps writing them there until you choose a dossier, so its history stays together. With Bubble Vault installed but no profile, Automatic now means events: earlier plain days stay where they are and are still read. Without Bubble Vault nothing changes (#4).

## [0.1.4] - 2026-12-15

### Fixed

- The settings tab no longer calls the deprecated `display()` to redraw itself on Obsidian before 1.13, which the community review flagged; it draws the same rows through its own method. Nothing changes in use (#42).

## [0.1.3] - 2026-12-14

### Fixed

- The settings tab's redraw guard is now written so the community review recognises it: `requireApiVersion("1.13.0")` with the version as a literal. Nothing changes in use (#38).

## [0.1.2] - 2026-12-13

### Fixed

- Text typed in the quick log was lost when you pressed **Done** or closed it without **Add note**. Done, closing, Enter and **Save** now all save it; Shift+Enter adds a line (#26).

### Changed

- Every registration becomes an entry under `## Activity` in the day note (Bubble Vault format): time, pain level, medication, triggers and the note. Taps still save the properties immediately; a link that logs a day adds an entry too (#26).
- New command **Move day notes to the Activity format** for day notes with a `## Notes` list or only properties (#26).
- In a vault with a Bubble Vault profile each day is an event package, `YYYYMMDD-headache-day/YYYYMMDD-headache-day.md`, with the event properties, title, Back and Finder buttons and the owner block with its processing status. A day without a typed note counts as processed into the dossier; a typed note opens it again. Settings *Day notes*, *Event folder* and *Event name*; command **Move day notes into Bubble Vault events** (#30).

## [0.1.1] - 2026-12-12

### Fixed

- The dashboard in a note (`headache-diary` code block) looks like the dashboard tab: the same font size, cards and tables, without the tab's title (#21).
- After a redraw (month or year arrows, the 12/24 toggle, a day) keyboard focus stays on the same control; when that arrow is now disabled, it moves to the next control in its group (#10).
- In narrow panels and on phones the chart of headache days per month keeps readable text: it draws at the panel's width and shows fewer month labels, and value labels only where they fit (#10).

## [0.1.0] - 2026-12-12

First release.

### Added

- Dashboard view (ribbon icon, command *Open dashboard*): *Log today*, a month calendar with a dot per day and a day panel, month cards compared with the same days of the previous month, days since the last headache, pain-free streaks, month-by-month and year-by-year tables, headache days per month (severe and not severe) with average and trend, headache by weekday, episodes, possible triggers and a year of dots.
- `headache-diary` code block to show the dashboard or chosen sections in a note.
- Quick log with four choices in the diary colours (🟢 no pain, 🟠 pain present, 🔴 severe pain, 🔵 tension), medication and possible triggers, saved on every tap to one note per day.
- Notes per day: timestamped lines under *Notes* in the day note.
- Preventive medication changes (start, dose, stop) as their own notes, shown in the dashboard.
- `obsidian://headache-diary` logging links.
- Overview base (command *Open overview*) with This month, Per month, Headache days and Medication days views.
- `medication_class` on every day note, kept in line with the settings; a medication listed with a dose (`Rizatriptan 5mg`) counts as the medication in your settings.
- `headache_reported: true` without a pain value counts as a headache day with an unknown level.
- Settings for the folder, the medication list with classes, the triggers and properties for diary notes.
