# EGM Lite Spec: Open Graph Image & Use-Case Metadata (`TagXY`)

* **Status:** Goldfish-Audited & Implemented
* **Branch:** `feat/og-image-usecase-metadata`

---

## 1. Goal & Scope
Align TagXY's social share previews (`og:*`, `twitter:*`), HTML `<title>` / `<meta name="description">`, PWA manifest metadata, and `package.json` description closely with TagXY's core offline use cases:
1. **Unexplored Trails / Trekking:** Marking **multiple sequential Checkpoints** (`CP 1 → CP 2 → CP 3`) with outdoor landmark photos where no defined path exists, then retracing back offline via live compass radar.
2. **Mega Exhibitions & Outdoor Grounds:** Storing **both parked car (`Parking`) and nearest exit (`Entry Gate`)** together with outdoor photos so exiting and returning to your vehicle works with zero cell signal.
3. **Shareable Paths & Venues:** Sharing custom trail routes or venue waypoint bundles offline phone-to-phone via encrypted LocQR / QR codes and `.tagxy` backups.

---

## 2. Social Preview Asset (`public/og-image.jpg`)
* **Dimensions:** `1200 × 630` px (`1.91:1` Open Graph / X `summary_large_image` standard).
* **Format & Size:** Progressive 8-bit RGB JPEG (`quality=90`), `152.1 KB` (well under WhatsApp's `300 KB` preview cap and LinkedIn/X `5 MB` caps).
* **Visual Composition:** Showcases a 3-checkpoint outdoor forest trail track (`CP 1 Entry → CP 2 Fork · Photo → CP 3 Ridge`), a Shareable Event & Trail QR card (`LOCQR1`, scan to see all checkpoints on the map), and a Live Offline Compass dial (`145 m · 221° SW`, `Car Lot B14 · Exit Gate 4`).
* **Workbox Handling:** `vite.config.ts` `globPatterns` (`**/*.{js,css,html,svg,png,ico,woff2}`) intentionally excludes `.jpg` so offline PWA precaching stays lean, while `navigateFallbackDenylist: [/\/og-image\.jpg(?:\?|$)/]` prevents the active service worker from hijacking direct top-level browser navigations to `/TagXY/og-image.jpg`.

![TagXY 1200x630 Open Graph Preview Image](../../public/og-image.jpg)

---

## 3. Metadata Contracts

### `index.html`
* `<title>`: `TagXY — Mark &amp; Share Custom Trails, Parked Cars &amp; Exits Offline` (`65` rendered chars)
* `<meta name="description">`: `Mark multi-checkpoint trails with outdoor photos, save parked cars &amp; nearest exits at expos, and share paths or venues offline via encrypted QR &amp; radar.` (`152` rendered chars)
* `<link rel="canonical" href="https://super-sam.github.io/TagXY/" />`
* Open Graph (`property="og:..."`): `og:type="website"`, `og:site_name="TagXY"`, `og:url="https://super-sam.github.io/TagXY/"`, `og:title`, `og:description`, `og:image="https://super-sam.github.io/TagXY/og-image.jpg"`, `og:image:secure_url="https://super-sam.github.io/TagXY/og-image.jpg"`, `og:image:type="image/jpeg"`, `og:image:width="1200"`, `og:image:height="630"`, `og:image:alt`.
* Twitter / X Card (`name="twitter:..."`): `twitter:card="summary_large_image"`, `twitter:title`, `twitter:description`, `twitter:image="https://super-sam.github.io/TagXY/og-image.jpg"`, `twitter:image:alt`.
* All ampersands in `index.html` `<title>` and `content="..."` attributes are escaped as `&amp;`.

### `vite.config.ts` & `package.json`
* `manifest.name`: `'TagXY — Offline Trail, Parking & Exit Waypoints'`
* `manifest.description`: `'100% offline, zero-knowledge PWA to mark multi-checkpoint trail paths, parked cars, nearest exits, and outdoor photos — navigate back or share routes & venues via encrypted QR.'`
* `package.json` `description`: `'Offline-first, zero-knowledge PWA to mark and share custom multi-checkpoint trail paths, parked cars, nearest exits, and outdoor photo waypoints.'`
