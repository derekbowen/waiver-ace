# First-load HTML for public pages (2026-12-06)

Crawlability change, not a ranking promise. Compare the same URLs over a comparable 28-day Search Console period after publication.

## Before (live site) and after (production build), raw HTML without JavaScript

| URL | Title before | Title after | Canonical before → after | h1 | Words | Internal links |
| --- | --- | --- | --- | --- | --- | --- |
| /p/rental-liability-waiver | homepage title | Rental Liability Waiver Template (Free PDF) + Sample Clauses | / → self | 0 → 1 | 0 → 1,420 | 0 → 71 |
| /waivers/bounce-house-rental-waivers | homepage title | Bounce House Waiver — Free Template, Parents Sign by Phone | / → self | 0 → 1 | 0 → 1,443 | 0 → 68 |
| /waiver-templates/boat-rental-waiver-template | homepage title | Free Boat Rental Waiver Template — Marina Liability Protection | / → self | 0 → 1 | 0 → 1,084 | 0 → 68 |
| /waiver-templates/hot-tub-waiver-template | homepage title | Free Hot Tub & Spa Waiver Template — Guest Liability Release | / → self | 0 → 1 | 0 → 1,136 | 0 → 68 |
| /waiver-templates | homepage title | Free Waiver Templates for Rentals — Kayak, Boat, ATV & More | / → self | 0 → 1 | 0 → 1,320 | 0 → 96 |

All 1,130 sitemap pages except the homepage: unique title, unique description, self canonical, exactly one h1, a /signup link.

## Search Console baseline (2026-11-06 to 2026-12-03)

| URL | Clicks | Impressions | Avg position |
| --- | --- | --- | --- |
| /p/rental-liability-waiver | 26 | 493 | 9.8 |
| /waivers/bounce-house-rental-waivers | 2 | 191 | 17.1 |
| /waiver-templates/boat-rental-waiver-template | 2 | 130 | 52.6 |
| /waiver-templates/hot-tub-waiver-template | 4 | 53 | 7.4 |
| /waiver-templates | not in the top-page rows returned | | |
| Whole site | 62 | 4,603 | 23.1 |

Also covered: 28 help articles under /docs, /free-liability-waiver and /free-waiver-template (canonical to /free-waiver-generator), and the homepage's heading, text and links inside noscript (its file is also the fallback for signed-in and signing routes). Left as the plain shell: /signup, /login and other app screens.

## Search Console stored inspection (read 2026-12-06, before Google re-crawled)

All five priority URLs: Submitted and indexed, fetch successful, Google-selected canonical equals the page's own URL. Last crawl: rental liability 2026-12-04, bounce house 2026-11-02, boat rental 2026-10-10, hot tub 2026-10-17, template library 2026-11-13. These predate the change; the live test and Request indexing are only available inside Search Console.
