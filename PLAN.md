# Fix issue #50: dashboard review findings

Branch `fix/issue-50-dashboard`, from `main` at `760c7b9`. No database changes. Merging, copying to Zite and publishing each need a separate yes.

- [ ] Response time: lead with "Answered within 14 days". It counts every request whose 14 days are up, including unanswered ones. The median stays as a note that says it covers answered requests only.
- [ ] Response chart: weeks with requests still waiting are marked as incomplete.
- [ ] Request numbers open the request, and complaint numbers open the complaint, on every list.
- [ ] Phones: "New complaint" on the Complaint queue for everyone, and "Review" for supervisors (Review is supervisor-only on desktop too).
- [ ] Charts: each has a name for screen readers and a "Show as table" option anyone can open.
- [ ] Complaint queue: no "0 complaints" while loading or after an error.
- [ ] Sewer Baiting Queue: work lists come before the charts.
- [ ] Period wording: each number says what period it covers.
- [ ] Wire or PVC that Pestec replaced no longer counts as a sewer problem.
- [ ] Period buttons fit a 375 px phone.
- [ ] Checks: unit tests, dashboard queries on in-memory Postgres, typecheck, browser at 375, 768 and 1440 px
- [ ] Pull request for issue #50

Left for later: folding the phone filters (finding 10) and the four small polish items, apart from "1 requests", which is on a line being changed anyway.
