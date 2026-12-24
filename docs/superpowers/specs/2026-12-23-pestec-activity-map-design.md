# Pestec activity map: design

Approved by David on 2026-12-23: one shared map link, build it.

**Why:** Pestec crews need one map of catch basins where DPH found mosquito larvae and of sites waiting for sewer baiting, to plan routes and see where monthly treatment isn't holding. The staff map needs a DPH sign-in, so Pestec can't open it.

## Approaches
| Approach | Trade-off |
|---|---|
| **One shared map link (picked)** | Crews can bookmark it and a supervisor can turn it off. Anyone it's forwarded to can see the map. |
| Open the map from each request's email link | Nothing new to manage, but crews need a recent email, and each forwarded request link would show the whole city. |
| Pestec accounts | Strongest control, but it's the later email-code sign-in and isn't needed for this. |

## What Pestec sees (`/map` in the Pestec Treatment Report app)
- **Mosquito pins:** larvae or pupae in public catch basins in the last 12 months (the Treatment Failure rule), whether or not a notice was sent. "Not a failure" findings are left out. Repeat Catch Basins show how many times.
- **Baiting pins:** requests sent to Pestec: waiting, treated, could not treat. Unsent and closed requests are left out. Each place to treat gets its own pin. A request for an area, or with no place marked, gets one pin. While emails are test sends, test-sent requests show too.
- **Details:** address, corner, date, what was found, level, directions. Baiting also shows the request number, status and due date.
- **Controls:** a switch for each kind, a date range (30 days, 90 days, 12 months), and a list under the map. The list works when the map doesn't load. Baiting still waiting shows whatever the range.
- **Never sent to the page:** complaints, resident details, technician names, staff notes, resolution notes, close reasons, photos.
- Pestec reports treatment from each request's email, as before.

## The link
- `/map?v=<version>&sig=<HMAC>`, signed with `ZITE_PESTEC_LINK_SECRET` over a different message from request links, so neither opens the other. It has no expiry.
- Supervisors create, copy, replace and turn it off in Settings. Replacing or turning off stops the old link at once, for good.
- State is one Pestec Options row: Label "Pestec map link", no List, Active = on, Sort Order = version. This needs no database change, and the bait product lists filter by List, so they never show it.

## Not included
Pin clustering, "you are here", reporting from the map, putting the link in emails.
