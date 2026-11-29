# Fridge — Pantry & Refrigerator Manager

A small installable PWA for keeping track of food and non-fridge items. Everything is stored locally in IndexedDB — no account, no server, works offline.

## Layout

| Path | Purpose |
| --- | --- |
| `source/` | Readable, unminified source (HTML, CSS, JS, service worker, manifest, icon generator). |
| `scripts/` | Build, icon and local-server scripts. |
| `docs/` | Generated, uglified/minified deployable PWA (ready for GitHub Pages). |

## Build

```sh
npm install
npm run build      # regenerate /docs from /source
npm run serve      # serve /docs at http://localhost:8080
npm run icons      # regenerate the PNG icons (requires Pillow)
```

`npm run build` walks `source/` recursively and mirrors it into `docs/`, minifying HTML (`html-minifier-terser`), CSS (`clean-css`) and JS (`terser`, with variable mangling), writing a minified web manifest, and tying the service-worker cache name to `SW_VERSION` plus a hash of the built assets so updates always refresh the offline cache. Bump `SW_VERSION` in `source/sw.js` when service-worker behaviour changes. `docs/` is cleaned on every build.

### Routing

Following the same convention as `pwa-player` (needed by Cloudflare Pages), every non-root HTML page is emitted as a directory route: `source/help/index.html` → `docs/help/index.html` (served at `/help/`), `source/settings/index.html` → `docs/settings/index.html` (served at `/settings/`), and `source/buy/index.html` → `docs/buy/index.html` (served at `/buy/`). An HTML file named `xxx.html` would likewise become `docs/xxx/index.html`. Links use directory URLs (`./help/`, `./settings/`, `./buy/`), and subpages reference assets with `../` plus a `meta[name="app-root"]` hint for the service worker and notification icons, so they work both at a domain root and under a subpath. The root `index.html` stays at `docs/index.html`.

To deploy on GitHub Pages, publish the `/docs` directory from the `main` branch. Service workers require a secure context (HTTPS or localhost).

## Features

- **Quick entry** — name, amount, unit, price, dates and storage location; nothing else. Fields have sensible defaults and "Now" / "+7d" shortcut buttons.
- **Dates** — the Added and Expires fields accept either **ISO 8601** strings or **Unix timestamps** (seconds or milliseconds). Both default to the current time; expiry defaults to exactly **7 days**. The `ISO`/`UNIX` button switches how all dates are entered and displayed.
- **Price with currency** — ISO 4217 currency selector; values are formatted with `Intl.NumberFormat`.
- **SI units only** — `kg`, `g`, `mg`, `L`, `mL`, plus a dimensionless count (`pcs`). Sorting is by **price per kilogram**; litres and counts are normalised at 1 L ≈ 1 kg, which is noted in the UI.
- **Groups / packages** — mark an item as a group and add individual members inside it. The package price counts once in totals; members with no price are estimated proportionally by weight from the package price. Members can also be added later from the group card.
- **Sorting & filtering** — price/kg ascending (default) or descending, soonest expiry, name, newest; plus free-text search and storage filters.
- **More than a fridge** — every item has a storage location: Fridge, Freezer, Pantry or Other.
- **Expiry alerts** — requesting notification permission enables local notifications for items expiring within 24 hours or already expired. Each item notifies once per state. The service worker also registers Periodic Background Sync (`expiry-check`, 12 h) where supported and handles push messages and notification clicks.
- **Settings** (`/settings/`) — theme (system / light / dark), language (English / 简体中文 for the whole UI and notifications), a **default currency** used by every new item (no more resetting it each time), and independent profiles that each keep their own items.
- **Backup & restore** — export every profile, item, setting and screenshot as one JSON file with the File System Access API (with a plain download fallback), and restore from a file the same way. "Share backup" and per-item share use the Web Share API with files, so Bluetooth and other system share targets appear where the OS supports them.
- **Photos** — the item form has two buttons: **Take photo** opens a live camera view (rear camera preferred, via `getUserMedia`), and **Use local image** opens the file picker. Attach up to 8 compressed photos per item, preview/remove them in the form, and open them in a lightbox from the item card.
- **Totals** — stats show the value of items currently in storage, the accumulated value of every item ever recorded, and the total money wasted (grouped per currency, since currencies are not mixed).
- **Take off** — a toggle marks an item as removed from storage **without deleting it**. It leaves the normal list, appears under the "Taken off" filter, and opens a warning not to put it back (bacteria risk) with a toggle to mark it as wasted. The item stays in history so waste can be measured. Taken-off items no longer trigger expiry alerts.
- **To buy** (`/buy/`) — a shopping list scoped to the active profile. Each row has two actions: tick to open the live camera, or the image button to use a local file. The item is only marked "in the bag" once a photo is captured or chosen, so goods cannot be silently lost. Photos can be viewed in a lightbox, retaken, or cleared with **Undo**. Progress shows how many items are in the bag. Camera capture needs a secure context (HTTPS/localhost) and permission.
- **Offline-first** — the service worker precaches the app shell (including Help and Settings), uses network-first for navigation and cache-first for assets, and falls back to the cached page when offline.

## Notes

- Items are private to this browser and to the selected app profile. Clearing site data removes them, so export a backup first.
- Notification permission is required and is only requested when you press **Enable alerts**. Background delivery depends on browser/OS support for periodic sync or push.
