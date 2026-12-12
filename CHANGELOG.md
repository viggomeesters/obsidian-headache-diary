# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- `headache_reported: true` without a pain value counts as a headache day with an unknown level (an overview base created earlier keeps its old formulas: delete it and run *Open overview*).
- Medication listed with a dose (`Rizatriptan 5mg`) matches its setting; setting *Properties for diary notes* for vault rules.
- Notes per day: timestamped lines under *Notes* in the day note, added from the quick log and shown in the dashboard.
- Preventive medication changes (start, dose, stop) as their own notes, shown in the dashboard header, calendar and monthly chart.
- Dashboard view (ribbon icon, command *Open dashboard*): *Log today* in the header, a month calendar with dots and a day panel, month cards with changes against the same days of the previous month, days since the last headache, pain-free streaks, headache days per month (severe and not severe) with average and three-month trend, headache by weekday, a month-by-month grid and a year-by-year table with changes, episodes, possible triggers, and a year grid.
- `headache-diary` code block to show the dashboard or chosen sections in a note.
- Four quick choices in the diary colours: 🟢 no pain, 🟠 pain present, 🔴 severe pain, 🔵 tension (stores `headache_type: tension`); links accept `pain=pain` and `pain=tension`.
- Status column with the same colours in every view of a newly created overview base (an existing base is never overwritten; delete it and run *Open overview* to get the new one).
- Quick log dialog: pain, medication and possible triggers, saved on every tap to one note per day.
- `obsidian://headache-diary` logging links.
- Settings for the folder, the medication list with classes, and the triggers.
- Overview base (command *Open overview*) with This month, Per month, Headache days and Medication days views.
- `medication_class` on every day note, kept in line with the settings (command *Update medication classes in all days*).
