# Go-live starts with no records

**Status:** Partly replaced by [ADR 0002](0002-live-data-gets-its-own-database.md) on 2026-12-29. Go-live still starts with no records, but in a new database. The demo records are no longer cleared.

Before go-live the database held demo and trial records, most labelled DEMO or TEST and some not, and David confirmed on 2026-12-24 that none of them are real. We decided to clear every complaint, activity record, baiting request, treatment visit and pesticide application before go-live instead of keeping or hiding any. Records from the demo can pass for real work: a test send lets activity be marked as covered, and the monthly pesticide report would count a leftover pesticide application. Real work done before go-live stays outside the app.

## Considered Options

- Keep the demo records and filter them out by their DEMO or TEST label. Dropped because the label is typed by hand and 19 records didn't have one, and every map, queue and report would need the filter for good.
