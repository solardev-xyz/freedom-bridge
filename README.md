# freedom-bridge

The wallet bridge page for [Freedom browser](https://github.com/solardev-xyz/freedom-browser)'s
phone signing.

Freedom desktop shows a dual-purpose QR for every remote-signing
request: `https://<bridge-origin>/#openlv://<session>`. Phones running
freedom mobile claim the session natively (via QR scan in the app, the
page's "Open in Freedom app" button, or — once deployed — a universal
link). Every other phone lands here: the page joins the
[openlv](https://github.com/open-lavatory/open-lavatory) session encoded in
the URL fragment and forwards the browser's JSON-RPC signing requests
to whatever wallet opened the page (`window.ethereum` — MetaMask,
Rainbow, Trust, … in-app browsers), behind a strict method allowlist.

Static and self-contained: no backend, no analytics, no external
requests beyond the signaling relay named in the session code
(ciphertext only) and WebRTC. The session secret lives in
`location.hash`, which browsers do not send to any server.

## Files

- `index.html`, `bridge.js` — the page.
- `openlv.esm.js` — vendored bundle of the `@openlv/*` SDK
  (LGPL-3.0-only, [open-lavatory/open-lavatory](https://github.com/open-lavatory/open-lavatory)).
  **Generated — do not edit.** Regenerate from a sibling
  `freedom-browser` checkout with `npm run vendor:openlv`, which syncs
  this repo's copy (and freedom-browser's renderer copy) from one
  build so they can never drift.

### `openlv.esm.js` provenance

The page and Freedom must speak the same openlv wire version: 0.1.0
changed the handshake, so a 0.0.x peer cannot pair with a 0.1+ one.
Bump this copy whenever freedom-browser bumps `@openlv/*`.

- Source: `@openlv/session@0.2.0` with `@openlv/core`,
  `@openlv/signaling` and `@openlv/transport` 0.2.0 (registry
  tarballs, sha512 as locked in freedom-browser's `package-lock.json`):

  | package | integrity |
  | --- | --- |
  | `@openlv/session@0.2.0` | `sha512-PRAXw5ZnpFqdY84rH3zqqVL8r/DCb6iW64lYF07wGRdIJRjuTYM7h5Y5H0b0e5zfTvt1/lyE4mC/iuIW/1kr0A==` |
  | `@openlv/core@0.2.0` | `sha512-6PIePyktLl3pr62sFnMs6MWD2Xul+Hg7hOWdb8yQaQ8dhnj4SQ7eX1WVCOzXXP8yOb+MedQCDBeWP1eagGO/xw==` |
  | `@openlv/signaling@0.2.0` | `sha512-0/KyI/NznUAbeKCWY1C6sG9SmGR1w11P/Yt/7yyhZngi339XmQZFtYLtBHAH7KWuz0jjuANQZ6yjuhNnfEQl7w==` |
  | `@openlv/transport@0.2.0` | `sha512-vRrYrAM17W5aTsfowb2vJaKu50hPHTZhw3UaIAHMLL6syNcKS022HDaqIkpZuABjgwrW6C9UWd+YqQC9ggslOw==` |
  | `esbuild@0.28.2` (bundler) | `sha512-HKVLS8dvII+xoKW9kmqxbRKrnWEXfJJr/FZhhJmiqIB0e053QNYFqOBouTMO/k5sID4MvCiUCvv8b9M4h32wIA==` |

- Build: freedom-browser's `scripts/bundle-openlv.js`
  (`npm run vendor:openlv`), at freedom-browser `main` and
  `integration/rust-core` as of 2026-11-29 (the script is unchanged
  since freedom-browser 2a18e27e, whose build gave the same bytes): in
  a freedom-browser checkout with this repo next to it as
  `../freedom-bridge`,

  ```sh
  npm ci && npm run vendor:openlv
  ```

  which writes this repo's `openlv.esm.js` from the same build as
  freedom-browser's `src/renderer/vendor/openlv.esm.js`.
- Result: byte-identical to freedom-browser's
  `src/renderer/vendor/openlv.esm.js`, 81697 bytes,
  `sha256 987bbb2af1971b569db6d2fd42858c3ef58da061821c51ff87ad46bdd58a875d`.
  The bundle's own header names the source version and the generator
  script; nothing is added to it by hand, so `sha256sum openlv.esm.js`
  checks a rebuild.

## Development

Serve locally from a sibling `freedom-browser` checkout:
`npm run bridge:serve` (port 8797). The remote-signing E2E there
drives this page in Chromium with a fake `window.ethereum` as the
"phone".

## Deployment

The live page is **https://bridge.freedom.baby**: freedom desktop's QR
points at this origin (`BRIDGE_ORIGIN` in freedom-browser's
`src/renderer/lib/wallet/remote-session.js`). Redeploy all three files
there whenever any of them changes. (An interim origin,
`freedom.florianglatz.eth.limo`, served earlier versions; it is not
what the QR opens.)

Extracted from `freedom-browser` (branch `feature/openlv`, PR #159),
where the page originally lived under `bridge/`.
