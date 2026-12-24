# Correcting mosquito reports, and the wording of outgoing email

Approved by David on 2026-12-23.

## Why
Mosquito answers can't be changed after a report is sent. "Adults" logged for "Larvae" means a treatment failure never reaches Review or Pestec, and a wrong corner hides a repeat catch basin.

## What it does
- **Correct this report** on the Mosquito reports page, for the technician who logged it or a supervisor.
- Covers when they were seen, standing water and where, life stage, level and where exactly.
- Keeps the old value, name and time. It asked for a reason at first; David dropped that on 2026-12-23, because the change log is enough. Pesticide corrections still need one. Two people can't overwrite each other.
- Review, the map and repeat catch basins read the corrected answers. A new failure appears in Review as waiting.
- A notice already sent stays on the list, marked "Corrected after sending". If the answers no longer show a failure, it leaves the repeat counts and a supervisor closes it.
- A correction sends no email.
- Email wording was in this work at first. #85 covers it now, so this change leaves the emails alone.

## Not included
Rat answers, moving a pin, corrections with no signal, turning a report into "no mosquitoes", and the older survey app, which isn't live.

## Rules
- The corner can't change once the activity is on a baiting request, because Pestec has it. Other answers still can.
- The day the activity was observed follows the corrected date only when no rats were logged. The visit it is filed under doesn't move.
- The hidden "larvae in catch basin" tag is kept in step, and Mosquitoes is added to the pests of older records, so they are never taken for rat activity.

## Approaches
1. **History on the activity record (chosen).** One new long text field, Mosquito Corrections, like the one on pesticide records.
2. A separate corrections table. Easier to report on, but more to build and join for something read one record at a time.
3. Log a new report and void the old one. No new field, but it sends a second alert and can count one finding twice.
