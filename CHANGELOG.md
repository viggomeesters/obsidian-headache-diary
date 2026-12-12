# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- Four quick choices in the diary colours: 🟢 no pain, 🟠 pain present, 🔴 severe pain, 🔵 tension (stores `headache_type: tension`); links accept `pain=pain` and `pain=tension`.
- Status column with the same colours in every view of a newly created overview base (an existing base is never overwritten; delete it and run *Open overview* to get the new one).
- Quick log dialog: pain, medication and possible triggers, saved on every tap to one note per day.
- `obsidian://headache-diary` logging links.
- Settings for the folder, the medication list with classes, and the triggers.
- Overview base (command *Open overview*) with This month, Per month, Headache days and Medication days views.
- `medication_class` on every day note, kept in line with the settings (command *Update medication classes in all days*).
