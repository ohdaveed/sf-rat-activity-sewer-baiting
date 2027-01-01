# SF Rat Activity and Pesticide Tracker

A private staff app for recording rat activity and pesticide applications. The staff screens are focused on field logging and the state Pesticide Use Report (PUR); baiting requests and the other retired workflows are no longer available here. Existing database records are kept.

## What staff can do

- Log rat signs with a mapped location, date, optional notes and photos.
- Log a pesticide application with its location, product, amount, unit and application date when it was backdated.
- Review and correct eligible pesticide records, use the monthly summary, and copy Cocobear Oil and FourStar Briquet application details into the state pesticide portal with entry status tracking.
- Save activity and photos on a phone when offline and sync them later.

For each new photo, the app reads all available EXIF locally before upload, including date/time, GPS, camera/device details and other embedded tags. When GPS and capture time are available, they fill the activity’s location and date/time for staff to check before saving. The capture timestamp is saved on the activity, and the full metadata is stored on the matching activity record in **Photo EXIF Metadata**, with the photo URL and filename. A photo without readable EXIF still uploads normally.

## Retired screens and records

Complaints, mosquito surveillance, Pestec requests and results, treatment-failure notices, follow-ups, settings and other unrelated screens redirect to activity logging. New Pestec baiting requests and treatment notices are blocked. Their saved database records are not deleted or changed by this app update.
