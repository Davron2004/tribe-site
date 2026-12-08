# The Tribe website

A static site for The Tribe, an Ottawa B2B networking community. It shows the members and upcoming events from a Google Sheet. Members add events through a passcode-protected Google Form.

No server, no database, no build step: plain HTML/CSS/JS on GitHub Pages.

| File | What it is |
|---|---|
| `config.js` | The only place with Sheet and Form URLs |
| `app.js` | Fetches the published CSVs and fills the Members and Events sections |
| `assets/` | The [Hyperspace](https://html5up.net/hyperspace) template by HTML5 UP (CC BY 3.0), unchanged: its stylesheet, colours, icon font and scripts |
| `style.css` | The Tribe's additions to Hyperspace (member cards, event blocks, pop-ups), in Hyperspace's own colours |
| `index.html` | The site: one page with Welcome, About, Members and Events sections. A member can be linked to directly as `ottawatribe.ca/#their-name`, e.g. `#vivyen-du` |
| `members/`, `events/` | Old addresses; they forward to the Members and Events sections |
| `images/` | The emblem (`logo.webp`, 480×480; replace it with a new square image of the same name to change the logo), the browser-tab icon (`icon.svg`), and stock photos in `photos/` (see [Photos](#photos)) |
| `test-data/` | Sample CSVs, handy for local testing or for importing into a new Sheet |
| `apps-script/member-names.gs` | Google Apps Script for the Sheet (not part of the website): fills the Form's "Your name" dropdown from the Members tab |

## Photos

Free photos from [Unsplash](https://unsplash.com/license) (no attribution required; credited in the footer and here). Each is saved as `<name>-1600.webp` in `images/photos/`. The About section names three of them in `index.html`; events take one each, in turn, from the `eventPhotos` list in `app.js`.

| Name | Photo | By |
|---|---|---|
| `mixer` | [Five people talking at an evening event](https://unsplash.com/photos/five-person-standing-while-talking-each-other-ZDN-G1xBWHY) | Antenna |
| `crowd` | [People mingling at an indoor event](https://unsplash.com/photos/people-mingling-at-an-indoor-event-with-warm-lighting-OsuDfn4vtLA) | Olena Kholina |
| `conversation` | [Two business people conversing](https://unsplash.com/photos/two-business-people-conversing-others-observing-w94BC3z_dVY) | Vitaly Gariev |
| `coffee` | [Three people talking over coffee](https://unsplash.com/photos/two-men-and-a-woman-sitting-at-a-table-having-a-conversation-yQhNMgl5Lag) | Vitaly Gariev |
| `mingling` | [A group of people standing in a room](https://unsplash.com/photos/a-group-of-people-standing-in-a-room-yTsy3PYFPtc) | M ACCELERATOR |
| `handshake` | [Two people shaking hands](https://unsplash.com/photos/two-people-shaking-hands-n95VMLxqM2I) | Cytonn Photography |

## How the data flows

- **Members** tab: typed by hand. Rows with `active` = `no` or an empty `name` are hidden. An optional `photo_url` column (a Google Drive share link or any image URL) shows a photo instead of the initials.
- **Form Responses 1** tab: filled by the Google Form (timestamp, passcode, name, date, event name, description, event link). Never published.
- **Events** tab: row 1 holds the headers `event_name`, `date`, `description`, `submitted_by`, `link`, and A2 holds this formula, which keeps only today and future events, in date order, without the passcode:

  ```
  =IFERROR(QUERY('Form Responses 1'!A:G, "select E, D, F, C, G where E is not null and D >= date '"&TEXT(TODAY(),"yyyy-mm-dd")&"' order by D asc format D 'yyyy-mm-dd'", 0), "")
  ```

  `IFERROR` keeps the tab empty when there are no upcoming events; without it the Sheet publishes `#N/A`, which the site would show as an event. Column B (`date`) must stay at Format > Number > Automatic; a number format set by hand shows dates as serial numbers like `46338`. An event with a `link` gets an "Event link" button.

Only the Members and Events tabs are published (File > Share > Publish to web > Published content & settings: Members, Events). Changes show on the site within a few minutes.

## Everyday tasks for the organizer

- **Add a member:** add a row to Members. Their name shows up in the Form's "Your name" dropdown a few seconds later (see [Member names in the Form](#member-names-in-the-form)).
- **Hide a member:** set `active` to `no`.
- **Add a member photo:** upload it to Google Drive, share it as "Anyone with the link", and paste that share link into the member's `photo_url` cell. Easiest: share one "Member photos" folder that way once, and every photo uploaded into it is ready to use. Square photos look best; without a photo, the member's initials show instead.
- **Remove an event:** delete its row in Form Responses 1.
- **Change the passcode:** in the Form, open the Passcode question's ⋮ > Response validation and change the pattern, e.g. `^NewPasscode$` (case sensitive).

The passcode is light protection that keeps random visitors out; it is not real security.

## Member names in the Form

The Form's "Your name" dropdown is filled from the Members tab by `apps-script/member-names.gs`. It lists the same people the website shows (a name, and `active` not `no`), A–Z. Adding, renaming or hiding a member updates the dropdown a few seconds later. Past responses keep the name they were sent with.

One-time setup, by someone who can edit both the Sheet and the Form:

1. In the Sheet: Extensions > Apps Script. Replace the contents of `Code.gs` with `apps-script/member-names.gs` and save.
2. In the toolbar, choose `setup` and click Run. Allow access when asked (if Google says the app isn't verified: Advanced > Go to … (unsafe); it's your own script).
3. Check the Form: the dropdown now lists the members. The Sheet also gets a **Tribe > Update member names in the Form** menu for updating by hand.

The automatic update runs under the account that ran `setup`. If that person loses access, or after moving to the client's account, run `setup` again from an account that has access. If the dropdown question is ever renamed, change `QUESTION_TITLE` at the top of the script to match.

## Moving to the client's Google account

1. In the Sheet: File > Make a copy (the linked Form is copied with it), or transfer ownership of both files.
2. In the new Form: Publish, with responders set to "Anyone with the link".
3. In the new Sheet: Publish to web with only Members and Events selected, then copy each tab's CSV link (Link tab > pick the tab > "Comma-separated values").
4. Paste the two CSV links and the Form's responder link into `config.js`.
5. In the new Sheet, set up [Member names in the Form](#member-names-in-the-form) again (copies don't bring their triggers along).

## Custom domain

The site lives at https://ottawatribe.ca (registered at GoDaddy, on the client's account). Its DNS records there:

| Type | Name | Value |
|---|---|---|
| A | `@` | `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153` (four records) |
| CNAME | `www` | `davron2004.github.io` |

The `CNAME` file in this repo and the custom domain under Settings > Pages both say `ottawatribe.ca`; `www` redirects to it. If the repository moves to another GitHub account, change the `www` CNAME to that account's `<user>.github.io` ([GitHub's instructions](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site)). All links are relative, so nothing else changes.

"Enforce HTTPS" is on in Settings > Pages. If browsers ever call the site "not secure" (it is serving GitHub's `*.github.io` certificate), GitHub's certificate request for the domain got stuck, usually because the domain was saved before DNS pointed at GitHub. Remove the custom domain there and save `ottawatribe.ca` again to request a new certificate; GitHub commits a "Delete CNAME" and a "Create CNAME" to `main` when you do, so pull afterwards.

## Local testing

```sh
python3 -m http.server 8000
```

Then open http://localhost:8000. To test without the live Sheet, point `config.js` at `/test-data/members.csv` and `/test-data/events.csv` (don't commit that change).
