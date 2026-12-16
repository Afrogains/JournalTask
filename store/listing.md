# Note Sync store listing

Package name: `com.afrogains.folio`
App name: Note Sync
Version: 1.12 (version code 13)
Category: Productivity
Price: Free
Ads: No
Account required: No
Designed for children: No. Set the target age to 18 and older.

## Short description

Personal and Work notes by quarter, with a link others can keep editing.

## Full description

Note Sync keeps two workspaces, Personal and Work, and groups every note by year and quarter.

Write with headings, lists, checklists, underline, and font color. Undo is on the note toolbar. Attach a photo or a file, or scan a page with the camera. Pin a note and open the Pinned section to see every favorite from Personal and Work. Search both workspaces.

Share a note through WhatsApp, Telegram, email, Messages, or X. Anyone with the link can update that note, and those changes come back to the other copies.

A PIN can lock a note or a whole workspace. Clean Desk hides Personal notes while the screen is shared.

Notes you have not shared stay on the device.

## Graphics

- App icon, 512×512: `store/graphics/icon-512.png`
- Feature graphic, 1024×500: `store/graphics/feature-1024x500.png`
- Phone screenshot, notes list, 900×1600: `store/graphics/phone-notes.png`
- Phone screenshot, open note, 900×1600: `store/graphics/phone-note.png`

## Privacy policy

The page is `privacy.html` in this project. Host it on the same HostAfrica account as the other Afrogains apps (account IP `102.68.98.148`, database `afroclov_NoteSync`). The Play Console privacy policy address is that site’s address followed by `/privacy.html`. Setup is in `infra/hostafrica/README.md`.

## Data safety

Answer that the app collects the following only when someone shares a note:

- Name. Optional. The name typed on edits. Collected for app functionality, stored while the note is shared, not shared with third parties.
- Other user content. The shared note’s title, writing, date, and Personal or Work section. Collected for app functionality, stored while the note is shared, not shared with third parties.

Photos, files, and notes that were not shared stay on the device, so they are not collected. The camera is used to scan a page and the picture stays on the device. Text recognition may download its program from a public content network. The scanned page is not sent there.

Data is encrypted in transit. Users can delete a shared copy with Stop sharing, and they can delete a note on the device. There is no account. The app does not sell data and does not use it for advertising.

## User content

A shared note is a private link, not a public feed. The share screen can report the note as Spam or Not appropriate, and Stop sharing deletes the shared copy. There are no accounts to block.

## Content rating

The app does not contain violence, sexual content, or gambling. People can type their own notes and send a private link. Use those facts in the questionnaire.

## Permissions

- Internet: shared notes, and the first download of text recognition.
- Camera: scanning a page. The camera is optional, so phones without one can still install Note Sync.
- Photos and files are chosen through the system picker. The app does not ask for broad photo or storage access.

## Files to upload

- Google Play: `releases/note-sync.aab`
- Amazon Appstore, Samsung Galaxy Store, Huawei AppGallery, and direct install: `releases/note-sync.apk`

Both are signed with the Note Sync upload key. The key file and its password are not in git. Keep the key that was generated with this release. Future updates have to be signed with the same key. In Play Console, enroll in Play App Signing and upload the app bundle.

The debug file `releases/folio-debug.apk` is version 1.12 for the phone that already has the test build. It uses the debug signature, so it can replace that test install. Do not upload the debug file to a store. The store build uses a different signature, so uninstall the test build before installing `note-sync.apk` or the Play release.

A new install has no sample notes. Notes saved in version 1.9, 1.10, or 1.11 stay. A phone that still has the older sample set opens empty.

Minimum Android version: 8. Target version: API 37.
