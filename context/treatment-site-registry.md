# Treatment site registry (staging)

The shared Treatment Sites table is the canonical list of physical points, separate from addresses, activity, requests and contractor visits. Each site has an immutable reference, a recorded structure type and location, and an identity status. Relationships show its staff activity, Pestec treatment locations and explicit baiting request targets. A site's identity is not proof of treatment.

## Matching rules

- Create or reuse a provisional physical site only for a typed structure, a usable pin, and either an explicit single labelled point (for example, NW corner or point 1) or a recorded node ID (External Structure ID). A PUC ID alone does not make or match a site. A supplied GPS accuracy over 20 m prevents automatic matching.
- Normalize whitespace and case in the key, retain the recorded description, and round coordinates to six decimal places for exact matching. Never infer an external structure ID from an address or monthly DOT reference.
- Only one exact, active match is accepted. Nearby points of the same type within 20 m (without distinct explicit IDs) are possible duplicates, not matches. Retired identities and conflicting or multi-point answers require staff review. Do not assign area requests to a fabricated physical point.
- Original activity, visit and pesticide facts are not changed. A correction to the identity-bearing fields clears a stale relationship if it cannot be safely resolved; the original site stays in the registry. An unavailable registry must not prevent submitting a report.
- All automated identities are **Provisional**, never Verified. Staff review the physical evidence before marking Verified, recording Verified At and Verified By. Never merge or delete a site without a separate approval.

## Staging backfill (2026-12-29)

All records in this workspace are demonstration or test data. This pass created 191 distinct provisional sites and linked 151 of 287 activity records, 52 of 62 Pestec treatment-location records and 2 of 57 requests. Twenty eligible links (7 activity, 10 contractor, 3 requests) in 14 ambiguous identity groups were deliberately left unlinked. Other records did not meet the single-point evidence rule or were requests without an explicit source. Existing records and non-link values were preserved. Do not copy these records into the future live database.

## Supervisor review

1. Open Treatment Sites in the staging database and filter Identity Status to Provisional. Inspect the recorded type, address/description, GPS pin and linked activity and treatment rows. Compare with the actual structure identifier or a field observation.
2. In Activity Areas and Pestec Treatment Locations filter Treatment Site to empty. Review only physical-point records (not general activity). In Sewer Baiting Requests filter Target Sites to empty and review explicitly placed physical targets.
3. If a physical point is confirmed, link the relevant record(s) to the correct existing site, or create a new site only with approval. Do not attach a multi-point record to a single site. Mark the site Verified only after confirmation; retain the existing historical reports.
4. If two sites may be the same, review them individually. No automatic merge, retirement or deletion is performed.

The review is in the existing database, not a new app dashboard. No change to the email test mode or external-facing request contract. The legacy archive tables do not contain the new links: automatic site enrichment is disabled while that switch is active. Before any future archive cutover, extend its data model and migration to preserve these relationships. Before live rollout, add a supervisor review screen and test duplicate races and GPS quality on real devices.