# Activity-to-Pestec UX Copy Design

## Intent

Make the handoff from technician activity logging to supervisor review and Pestec delivery unmistakable. Staff should always know whether an action saves an internal record, prepares a request, or sends an email to Pestec.

## Why

The current Log activity screen uses “send” for saving map pins to the staff app, while the Review flow uses the same verb for the later external email. That makes `Send pin` sound as though a technician is contacting Pestec directly.

## Goals

- Give each stage one consistent verb: **log**, **save**, **review**, then **send to Pestec**.
- Explain the consequence of the next action before staff take it.
- State precisely when Pestec will see entered information.
- Keep critical instructions visible on phones instead of hiding them in hover tooltips.
- Preserve concise copy for staff who use the workflow repeatedly.

## Non-goals

- No workflow, permission, validation, database, email, or offline-sync behavior changes.
- No redesign of the page layout or navigation.
- No copy changes in the Pestec contractor app, emails, or unrelated staff workflows.
- No renaming of established domain terms in `CONTEXT.md`.

## Anti-goals

- Do not imply that saving activity emails Pestec.
- Do not use “send” for an internal save or sync.
- Do not hide information required to complete a task in a tooltip.
- Do not add onboarding prose that experienced staff must repeatedly read.

## Approaches considered

1. **Button-label cleanup:** Replace only ambiguous action labels. This is fast, but leaves nearby instructions and confirmations using the old mental model.
2. **End-to-end journey rewrite (selected):** Rewrite the directions, buttons, progress text, confirmations, and field hints across Log activity and Review so they use the same stage language. This resolves the ambiguity without changing behavior or layout.
3. **Numbered guided flow:** Show `1 Record → 2 Review → 3 Send` in the interface. This is clearest for onboarding but adds visual structure and unnecessary weight for frequent users.

## Copy design

### Vocabulary rules

- **Log activity:** the workflow and page name.
- **Save:** record or sync activity inside the staff app.
- **Review:** inspect and prepare selected locations before creating requests.
- **Send to Pestec:** reserved for the action that attempts external delivery.
- **Map pin:** the marker staff place on the map; do not call the underlying activity itself a pin.

### Log activity

- Keep the page title **Log activity**.
- Replace the opening direction with: **“Add one map pin for each place you checked. Saving records the activity in the staff app; it does not send a baiting request to Pestec.”**
- Rename the draft section from **“N pins to send”** to **“N map pins”**.
- Rename the primary button from **“Send N pins”** to **“Save activity”** and its progress state from **“Sending…”** to **“Saving…”**.
- Replace successful online feedback such as **“N pins sent”** with **“Activity saved.”**
- Use **save/sync** in offline, restored-draft, photo, partial-success, and error messages. For example: **“Activity saved on this phone. It will sync when signal returns.”**
- Change the mosquito note from **“Sending this emails…”** to **“Saving this emails the DPH mosquito alert list.”**
- For fields that may later be shared, use: **“Pestec will see this if a supervisor sends a baiting request.”** Follow it with any field-specific direction.
- For internal fields, use: **“Staff only. Pestec will not see this.”**

### Supervisor review and delivery

- Keep **Review activity** as the navigation/page name so it continues to match the project’s domain language.
- Replace the opening direction with: **“Select the locations that may need treatment. You can review each request before anything is sent to Pestec.”**
- Rename the selectable section from **“Ready to send”** to **“Ready to review”**.
- Rename **“Check and send (N locations)”** to **“Review N locations”**.
- On the request preparation screen, say: **“Review what Pestec will receive. Each location becomes a separate request and email. Nothing is sent until you press Send to Pestec.”**
- Rename the final button from **“Send N locations to Pestec”** to **“Send N requests to Pestec.”** Its progress state remains **“Sending…”** because external delivery is now being attempted.
- Change present-tense visibility hints such as **“Pestec sees…”** to conditional/future wording such as **“If you send this request, Pestec will receive…”**
- Keep explicit success and failure results such as **“Sent to Pestec”**, **“Saved, not sent”**, and retry guidance; those accurately describe delivery state.

### Hints and tooltips

- Keep action consequences, privacy, required inputs, and offline behavior as visible helper text or status messages.
- Reserve tooltips for optional definitions or extra context that is not needed to complete the task.
- Use the same visibility phrases throughout this workflow:
  - **“Pestec will see this if a supervisor sends a baiting request.”**
  - **“Staff only. Pestec will not see this.”**

## Constraints

- Copy must remain accurate for online, offline, partial-save, test-mode, no-recipient, and send-failure states.
- The technician save can also trigger the internal DPH mosquito alert; that exception must remain explicit.
- Button text must fit the existing phone-width fixed action bar.
- Existing accessible names and status announcements must remain meaningful after the wording changes.

## Verification

- Add or update focused tests for any copy-bearing helper with existing test coverage.
- Run affected unit tests, the staff-app type check, and its production build.
- Check Log activity and Review at phone and desktop widths with made-up data.
- Verify offline, saved, review, delivery, no-recipient, and send-failure copy states.
- Confirm there is no sideways overflow and the browser console is clean.

## Left to the implementation plan

- Enumerate every affected string in `LogActivityForm.tsx` and `ActivityReview.tsx`, including error and offline branches.
- Decide whether repeated visibility phrases should remain inline or be extracted to small copy constants.
- Identify the narrowest existing tests to update without coupling tests to incidental prose.
