# Pest Activity and Sewer Baiting

How SFDPH Healthy Housing and Vector Control records pest activity and the pesticide its technicians apply. Only its own staff use the app. Pestec, the city's pest control contractor, stopped using it on January 1, 2027. Words about Pestec are kept under [Past records](#past-records), because the database still holds those records.

## Language

**Activity**:
Pests, or signs of pests, seen at one point on one date.
_Avoid_: Activity area, spot, pin

**Rat Activity**:
Activity that includes rats or signs of rats.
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
Mosquito larvae or pupae in a public catch basin. Every public catch basin is treated monthly, so finding them means the treatment did not work. An egg raft or adults alone are a mosquito report, not a failure.
_Avoid_: Failed treatment

**Repeat Catch Basin**:
A public catch basin with treatment failures on 2 or more days in 12 months. It is the same catch basin when the corner matches and the pins are within about 100 feet.
_Avoid_: Hot spot, chronic site

**Complaint**:
A report from the public about rodents at a property or on a street. It is finished when the technician finishes the inspection.

**Pin**:
The marker that shows a point on the map.
_Avoid_: Using it for the activity itself

**Grid Cell**:
A fixed six-sided piece of the Activity Map, about 3 blocks across, used to count records in a period. The same place is always in the same cell. A busy grid cell is one in the two darkest colors for the period.
_Avoid_: Hot spot, hex, zone

**Location**:
One saved property or one saved spot on a street, with its own Location ID. Complaints, visits and activity are filed under it. Every location has one of four types: Private property, City-owned property, Street/Sidewalk or Tree well.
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

**Node ID and PUC ID**:
The city's two numbers for one manhole. The node ID is digits. The PUC ID is SFPUC's Maximo asset ID and starts with "N-". Either can be missing. The database field for the node ID is still named Structure ID.
_Avoid_: Structure ID, manhole number, asset ID

**Past Baiting**:
Visits to one manhole in the city's open data, found by its node ID. It is read from the city each time and never saved here. It runs months behind and doesn't have every manhole, so finding nothing there doesn't prove the manhole was never baited.
_Avoid_: Treatment visit, manhole history

**Pesticide Application**:
One use of one pesticide by a technician at one place, always because of mosquito activity there, whatever the water source. The technician who applied it records it, and every one is reported to the state.
_Avoid_: Treatment

**Correction Reason**:
What was wrong with a saved pesticide application, picked from a short list when it is corrected: Wrong amount, Wrong product details, Wrong date or time, Duplicate entry, Nothing was applied, or Other. Duplicate entry and Nothing was applied take the application out of what is reported to the state. The others change it.
_Avoid_: Reason code

**Tree Well Burrow**:
A rodent burrow in a street tree well.
_Avoid_: Burrow on its own

**Demo**:
The period before **go-live**, when every email goes to a test address. Its records stay in the **staging database** and never move to the **live database**, even real ones: real work in this period is still handled outside the app.
_Avoid_: Test site, pilot

**Go-live**:
The single day the **demo** ends, email starts reaching its real recipients and every technician starts using the app for real. It starts on the **live database**, with no records.
_Avoid_: Launch, publish

**Staging Database**:
The database for demo and test records, used before and after **go-live**. Every email sent from it goes to a test address.
_Avoid_: Live database, when this one is meant

**Live Database**:
The separate database that holds only real records, starting on **go-live** day.
_Avoid_: Production, real database

**Test Send**:
An email sent during the **demo**, or from the **staging database**, that goes to a test address instead of its real recipients.
_Avoid_: Demo send, test email

## Past records

Nothing new is saved under these words.

**Baiting Request**:
A request that asked Pestec to treat one location, source or area for rats or mice.
_Avoid_: Sewer Baiting Request, referral

**Overdue**:
A baiting request with no report from Pestec 30 days after it was sent.
_Avoid_: Past 30 days, late

**Not Confirmed**:
A baiting request Pestec did not confirm within 2 business days.
_Avoid_: Not acknowledged

**Source**:
The sewer manhole, tree well burrow or area a baiting request asked Pestec to treat. Some older ones name a catch basin.
_Avoid_: Target, sewer entrance

**Supporting Activity**:
Activity near a source that showed why it needed treatment.
_Avoid_: Evidence, linked activity

**Covered**:
Supporting activity a supervisor cleared because a baiting request dealt with it.
_Avoid_: Sent, treated

**Treatment Failure Notice**:
An email that told Pestec about one treatment failure.
_Avoid_: Baiting request, complaint

**Repeat Request**:
A baiting request for locations Pestec did not bait the first time, linked to the one before it.
_Avoid_: Resend

**Treatment Visit**:
Pestec's trip to carry out a baiting request.
_Avoid_: Visit on its own
