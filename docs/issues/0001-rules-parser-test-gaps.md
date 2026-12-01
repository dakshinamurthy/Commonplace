# 0001. Rules parser: four untested checks

- Status: open
- Opened: 2026-12-02, during build (T-011)
- Fix after: this build completes
- Area: `src/rules/` (tests only), file `src/rules/parseRules.test.ts`

## Problem

A mutation check on T-011's tests showed 22 of 23 fail when the code they guard is broken. These checks are not guarded by any test: breaking them leaves the suite green.

1. **`!=` on an unset value is vacuous.** The test "applies >= and <= to the ordered added value, and != to an unset one" has no `!=` row. Mutating `holds` in `classify.ts` from `actual !== value` to `actual === value` fails nothing.
2. **Part validity.** Removing the `spec.parts.includes(value)` check in `parseCondition.ts` fails nothing.
3. **Placeholder needs its signal.** Removing the `!enabled.has(placeholder.needs)` check in `parseRules.ts#parseReason` fails nothing.
4. **Goal refused in a condition.** Removing the `'text'` branch of `problemWith` in `parseCondition.ts` fails nothing.

## Fix: four tests

Each must first fail under the mutation above, then pass on the real code.

1. A table with `| Watch | addedValue != high | w |` and `| Skip | always | other |`: an unset added value gives Watch, `low` gives Watch, `high` gives Skip.
2. `segment has middle` is refused: row 1, `"segment has middle" is not a part (expected: start, end)`.
3. A reason `See {reference.url}.` with Signals listing only `goal` is refused: row 1, `placeholder "{reference.url}" needs "reference" in the Signals section`.
4. `goal = x` is refused: row 1, `"goal" can be used in a reason but not in a condition`.

## Why it waited

Adding the tests was blocked by the Claude Code auto-mode permission check on edits to the test file. The user chose to ship T-011 with its tests as they are and fix this after the build. Editing `src/rules/parseRules.test.ts` needs an `Edit` permission rule for that file.
