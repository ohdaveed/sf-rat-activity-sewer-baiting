# Pest Activity and Sewer Baiting

How SFDPH Healthy Housing and Vector Control records pest activity, refers baiting work to Pestec, its pest control contractor, and tells Pestec when its catch basin treatment has failed.

## Language

**Activity**:
Pests, or signs of pests, seen at one point on one date.
_Avoid_: Activity area, spot, pin

**Rat Activity**:
Activity that includes rats or signs of rats. It is the only activity that can lead to a baiting request.
_Avoid_: Activity on its own, when only rats are meant

**Mosquito Report**:
Activity that includes mosquitoes.
_Avoid_: Mosquito survey

**Mosquito Check**:
A look at standing water that found no mosquitoes.
_Avoid_: Empty mosquito report

**PUR Log**:
The staff page that lists every **mosquito report**, with the pesticide staff still need to enter in the state Pesticide Use Report (PUR). A mosquito report with no pesticide is on it only when staff ask for those, or when nobody was emailed about it.
_Avoid_: Mosquito reports page

**Treatment Failure**:
Mosquito larvae or pupae in a public catch basin. Pestec treats every public catch basin monthly, so finding them means the treatment did not work, and Pestec must be told. An egg raft or adults alone are a mosquito report, not a failure.
_Avoid_: Using it for a baiting request Pestec could not complete

**Repeat Catch Basin**:
A public catch basin with treatment failures on 2 or more days in 12 months. It is the same catch basin when the corner matches and the pins are within about 100 feet.
_Avoid_: Hot spot, chronic site

**Complaint**:
A report from the public about rodents at a property or on a street. It is finished when the technician finishes the inspection, whether or not a baiting request is still open.

**Pin**:
The marker that shows a point on the map.
_Avoid_: Using it for the activity itself

**Grid Cell**:
A fixed six-sided piece of the Activity Map, about 3 blocks across, used to count records in a period. The same place is always in the same cell. A busy grid cell is one in the two darkest colors for the period.
_Avoid_: Hot spot, hex, zone

**Location**:
One saved property or one saved spot on a street, with its own Location ID. Complaints, visits and baiting requests are filed under it. Every location has one of four types: Private property, City-owned property, Street/Sidewalk or Tree well.
_Avoid_: Place

**Private Property**:
A location with a street address that the city does not own: a home, an apartment building (one location for the whole building) or a business.
_Avoid_: Property alone on screen, because a city-owned property is one too

**City-owned Property**:
A location with a street address or a name that the city owns, such as a library. A park counts as one.
_Avoid_: Public property, which could also mean the street

**Street/Sidewalk**:
A location on a street or sidewalk with no building of its own: a catch basin, a sewer manhole, a stretch of sidewalk. It can be linked to the addresses near it.
_Avoid_: Public street, street spot

**Tree Well**:
A location that is a street tree well. Like Street/Sidewalk, it has no building of its own and can be linked to the addresses near it. The database's names for the four types are edited by hand ("Treewell", "City Owned Property"), so the app goes by meaning, not by the exact name.
_Avoid_: Treewell, tree pit

**Location ID**:
The number the app gives a location when it is made: L- and a number, such as L-1027. Nobody types it and it never changes or gets reused.
_Avoid_: Using it for the number printed on a complaint

**Legacy ID**:
The Location ID printed on a complaint from the older system, such as 123951, kept on the location that complaint made. A new complaint with the same number and address links to that location by itself.
_Avoid_: Old ID, PDF ID

**Visit**:
One trip by a technician to one location. Two trips on the same day are two visits.
_Avoid_: Inspection

**Inspection**:
The official inspection record, which is kept in a separate system.
_Avoid_: Using it for a visit

**Baiting Request**:
A request for Pestec to treat one location, source or area, sent by a supervisor. It is only for rats and mice: larvae in a catch basin go in a Treatment Failure Notice. It is finished when the treatment is completed, separately from any complaint.
_Avoid_: Sewer Baiting Request, referral

**Overdue**:
A baiting request with no report from Pestec 14 days after it was sent. A closed request is never overdue.
_Avoid_: Past 14 days, late

**Not Confirmed**:
A baiting request Pestec has not confirmed receiving within 2 business days. It can be overdue too; a list with room for one word shows Overdue.
_Avoid_: Not acknowledged

**Queued with Pestec**:
A baiting request Pestec has confirmed receiving and not yet reported on, while it is still on time. The Requests list shows it in place of Awaiting Pestec. It is a word on the screen only: the saved Pestec Status stays Awaiting Pestec.
_Avoid_: Scheduled (no visit date is saved), acknowledged

**Update Pending**:
What the Requests list shows in place of Awaiting Pestec while a sent request has to be sent again, because it was edited or its link was revoked. The request is waiting on DPH, not on Pestec.
_Avoid_: Awaiting Pestec beside a resend pill

**Source**:
The sewer manhole, tree well burrow or area a baiting request asks Pestec to treat. Pestec does not bait catch basins: it treats those for mosquitoes. Requests and reports from before December 30, 2026 can still name one.
_Avoid_: Target, sewer entrance

**Node ID and PUC ID**:
The city's two numbers for one manhole. The node ID is digits. The PUC ID is SFPUC's Maximo asset ID and starts with "N-". Pestec's log sheet lists both, and either can be missing. The database field for the node ID is still named Structure ID.
_Avoid_: Structure ID, manhole number, asset ID

**Past Baiting**:
Visits to one manhole in the city's open data, found by its node ID. It is read from the city each time and never saved here. It runs months behind and doesn't have every manhole, so it isn't a Pestec report and doesn't count in results.
_Avoid_: Treatment visit, manhole history

**Supporting Activity**:
Activity near a source that shows why it needs treatment. The request does not treat it.
_Avoid_: Evidence, linked activity

**Covered**:
Supporting activity a supervisor has cleared from Review because a baiting request deals with it. It goes back to Review if that request fails.
_Avoid_: Sent, treated

**Treatment Failure Notice**:
A friendly FYI email a supervisor sends Pestec about one treatment failure. It doesn't ask Pestec to treat again and has no due date. It stays on the list until a supervisor settles it.
_Avoid_: Baiting request, complaint

**Pestec Activity Map**:
The read-only map Pestec opens with one shared link. It shows treatment failures and the baiting requests sent to Pestec. Staff use the Activity Map, which is a different page.
_Avoid_: Pestec portal, Pestec dashboard

**Pesticide Application**:
One use of one pesticide by a technician at one place, always because of mosquito activity there, whatever the water source. The technician who applied it records it, and every one is reported to the state.
_Avoid_: Treatment, which is Pestec's work

**Correction Reason**:
What was wrong with a saved pesticide application, picked from a short list when it is corrected: Wrong amount, Wrong product details, Wrong date or time, Duplicate entry, Nothing was applied, or Other. Duplicate entry and Nothing was applied take the application out of what is reported to the state. The others change it.
_Avoid_: Reason code

**Repeat Request**:
A new baiting request for locations Pestec did not bait, linked to the one before it.
_Avoid_: Resend, which emails the same request again

**Missed Location**:
One row of a baiting request's list to treat that Pestec reported on but did not bait. It is a spot to treat, not a saved Location with a Location ID. It stays on the list until a supervisor asks again or says no more treatment is needed.
_Avoid_: Missed place, and "place" for anything a person treats or visits: say location or site. Failed treatment, which can mean a treatment failure

**Treatment Visit**:
Pestec's trip to carry out a baiting request.
_Avoid_: Visit on its own

**Tree Well Burrow**:
A rodent burrow in a street tree well. It is the only kind of burrow Pestec treats, and Pestec baits one only when it connects to the sewer.
_Avoid_: Burrow, when it means something Pestec can treat

**Demo**:
The period before **go-live**, when no email reaches Pestec. Its records stay in the **staging database** and never move to the **live database**, even real ones: real work in this period is still handled outside the app.
_Avoid_: Test site, pilot

**Go-live**:
The single day the **demo** ends, email starts reaching Pestec and every technician starts using the app for real. It starts on the **live database**, with no complaints, activity, baiting requests, treatment visits or pesticide applications.
_Avoid_: Launch, publish

**Staging Database**:
The database for demo and test records, used before and after **go-live**. No email sent from it reaches Pestec.
_Avoid_: Live database, when this one is meant

**Live Database**:
The separate database that holds only real records, starting on **go-live** day.
_Avoid_: Production, real database

**Test Send**:
An email sent during the **demo**, or from the **staging database**, that goes to a test address instead of its real recipients. It never counts as sent to Pestec, whether email test mode held it back or a test address saved as the Pestec recipient did.
_Avoid_: Demo send, test email
