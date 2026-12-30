# Treatment site follow-ups — Phase 5

Open More → Follow-ups in the staff app. Supervisors can also choose a physical site from More → Treatment sites, inspect recurring activity and history, and choose Assign a follow-up for this site.

## Workflow

- Supervisors explicitly choose a current (verified or provisional) physical site, staff member, reason, due date and priority. There are no preset answers to these questions.
- The assigned technician sees only their assignments. They start the visit and submit findings. A nonempty findings note on an In progress assignment is displayed as Ready for review; this is not a new stored status.
- Supervisors review the submitted findings and close the assignment. Completion records the supervisor and time. Supervisors may cancel an active assignment without deleting the record or notes. Completed and cancelled follow-ups are read-only.
- Active follow-ups with a due date before today's San Francisco calendar date are overdue. Existing registry signals (including repeated activity on distinct days) remain advisory and never create assignments automatically.
- No follow-up creates a Pestec request, mosquito activity notice, pesticide usage entry, or email. Staff still use the appropriate existing activity and treatment workflow to formally log any field work.

## Staging and checks

The schema is the existing Treatment Site Follow Ups table and single-site relationship. The new inverse relationship lets each treatment site have multiple follow-ups. Archive mode is explicitly unsupported. The earlier database schema change is reflected by generated schema and SDK files.

The server verifies supervisor permission, team membership, assignment ownership, current site identity and a fresh record fingerprint before writing. Exact matching active assignments are checked before a create to avoid ordinary sequential retry duplicates. Without a dedicated unique submission key or an atomic conditional write, concurrent identical creates or simultaneous state changes are not guaranteed to be conflict-free. Add and verify durable idempotency and atomic transition handling before go-live; schema changes require separate approval.

The approved schema has no dedicated submitted-at, cancellation-at, cancellation-by or return-for-correction fields. These are intentionally not invented. Completion metadata is reserved for reviewed and completed assignments. Test with explicitly approved staging-only assignments, verify the supervisor and technician workflow at 390 px, and review GitHub CI before any merge or publish.
