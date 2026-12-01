# Rules with an unknown verdict on row 4

## Signals

- `goal` — what the reviewer wants from the video
- `reviewed` — what was reviewed: `metadata`, `transcript` or `footage`
- `segment` — the relevant part, with `start` and `end` as `mm:ss`
- `reference` — a checked reference, with `url` and `supports`
- `addedValue` — what the video adds beyond the reference: `low` or `high`
- `offGoal` — `true` when the video wanders away from the goal

## Decision table

| Verdict | When | Reason |
|---|---|---|
| Not enough evidence | reviewed = metadata | Only metadata was reviewed for "{goal}". |
| Go to the source | reference has url AND addedValue = low | {reference.url} answers this; the video adds little. |
| Skim | segment has start AND offGoal = true | Watch {segment.start}–{segment.end} for "{goal}". |
| Maybe | addedValue = high | Useful throughout for "{goal}". |
| Skip | always | Little here for "{goal}". |
