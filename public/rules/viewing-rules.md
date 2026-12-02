# Viewing rules

These rules turn the reviewer's findings into a "Worth watching?" verdict. The first row whose
conditions all hold decides the verdict and its reason. The last row must be `always`.

## Signals

The findings a condition may look at (each is something the reviewer entered):

- `goal` — what the reviewer wants from the video
- `reviewed` — what was reviewed: `metadata`, `transcript` or `footage`
- `segment` — the relevant part, with `start` and `end` as `mm:ss`
- `reference` — a checked reference, with `url` and `supports`
- `addedValue` — what the video adds beyond the reference: `low` or `high`
- `offGoal` — `true` when the video wanders away from the goal

Conditions are joined with `AND` and written as `field = value`, `field != value`,
`addedValue >= high`, `addedValue <= low` or `field has part` (for example `segment has start`).
In a reason, `{goal}`, `{reviewed}`, `{addedValue}`, `{segment.start}`, `{segment.end}`,
`{reference.url}` and `{reference.supports}` are replaced by the reviewer's findings.
Verdicts: Not enough evidence, Go to the source, Skim, Watch, Skip.

## Decision table

| Verdict | When | Reason |
|---|---|---|
| Not enough evidence | reviewed = metadata | Only metadata was reviewed for "{goal}". |
| Go to the source | reference has url AND addedValue = low | {reference.url} answers this; the video adds little. |
| Skim | segment has start AND offGoal = true | Watch {segment.start}–{segment.end} for "{goal}". |
| Watch | addedValue = high | Useful throughout for "{goal}". |
| Skip | always | Little here for "{goal}". |
