# QRclip

QRclip scans a QR code with a camera or from an image. It displays the decoded text for review and copies it only when you choose **Copy text**. A link stays plain text.

## Download

Get the installers from the [latest GitHub release](https://github.com/Svovoniks/qrclip/releases/latest).

| Platform | Choose the file ending in | Install |
| --- | --- | --- |
| macOS, Apple silicon | `mac-arm64.dmg` | Drag QRclip into Applications. |
| macOS, Intel | `mac-x64.dmg` | Drag QRclip into Applications. |
| Windows x64 | `win-x64.exe` | Run the setup wizard. |
| Debian or Ubuntu x64 | `linux-amd64.deb` | Open with the system package installer. |
| Other Linux x64 | `linux-x86_64.AppImage` | Mark executable and launch. |

The Mac builds have ad hoc signatures without Apple notarization. Windows builds have no publisher signature. Your operating system may warn you or block installation. For a smaller download without installation, use [QRclip.html](https://github.com/Svovoniks/qrclip/releases/latest/download/QRclip.html). Checksums are included in each release.

## Try it

1. Launch QRclip or open the downloaded `QRclip.html` in a desktop browser. Both work offline.
2. Select **Start camera**, allow camera access, and hold the entire QR code in the frame. Use the switch button if your browser exposes multiple cameras.
3. Choose **Copy text** and paste the result where you need it. **Scan again** reuses the selected camera. The close button clears the result.

For a quick test, scan the artwork on another device’s QRclip start screen. It reads `Hello, QRclip!`. You can also take a screenshot of the artwork and select **Choose image**, drop the screenshot on the start screen, or paste it with Ctrl+V or Command+V.

Some browsers block cameras on local files or inside embedded viewers. Open the file in a full browser tab or use the hosted version below. If camera access was denied, allow it in the browser’s site settings and in the operating system’s camera settings. If copying is blocked, QRclip selects the text so you can use the system Copy command.

## Install on phones and desktops

Extract [QRclip-web.zip](https://github.com/Svovoniks/qrclip/releases/latest/download/QRclip-web.zip) to an HTTPS static website and open the directory URL. The files work at the site root or under a subdirectory. Keep the directory structure intact and serve JavaScript with a JavaScript MIME type. No application server or API keys are needed.

- On iPhone and iPad, open the URL in Safari and use **Share → Add to Home Screen**.
- On Android, open it in Chrome and use **Install app** or **Add to Home screen**.
- On desktop browsers with app installation support, use the browser’s install command.

The hosted version caches its app files on the first successful load for offline use. The camera requires a secure context. A computer’s plain HTTP LAN address does not qualify when opened on a phone. Localhost works on the same device.

## Privacy and scope

The browser decodes frames and images locally using jsQR in a worker. QRclip requests video only. It stops the stream after a scan, on cancellation, when you switch cameras, or when the app goes into the background. It saves the theme preference and keeps no scan history. Text you copy remains subject to your system’s clipboard settings.

QRclip is intended for QR codes containing text, including URLs, Wi-Fi details, contact records, and multiline Unicode text. It reads one code at a time. Binary file extraction and other barcode formats are outside its scope.

## Development

Use Node.js 22.12 or newer and npm. From the project folder run

```sh
npm ci
npm run dev
```

Open the localhost URL printed by Vite. To build and serve the production app locally, run

```sh
npm run build
npm run preview
```

The build produces the static site in `dist/`, the self-contained `release/QRclip.html`, and the deployable `release/QRclip-web.zip`. Production files include the licenses for jsQR and DM Sans. Run `npm run artwork` to regenerate the app icons and sample QR after changing the artwork generator.

## Desktop builds and releases

The Electron shell packages the same self-contained scanner. After building the web app, run these commands on your target platform to generate a desktop package in `desktop/out/`.

```sh
npm ci --prefix desktop --ignore-scripts
npm run package --prefix desktop
```

For a release, set the same version in both package manifests and update their lockfiles. Run **Release QRclip** from GitHub Actions on `main`, or push a matching version tag such as `v1.0.0`. The workflow runs the browser tests, packages the tested HTML on hosted runners, and exercises the packaged Linux app with a virtual webcam and the runner’s clipboard. Only the final publish job has permission to create a release. It verifies all expected downloads and adds SHA-256 checksums.

## Checks

```sh
npx playwright install --only-shell chromium webkit
npm test
```

The suite builds the app, opens the packaged file and hosted build, and exercises synthetic camera streams, image decoding, clipboard success and fallback, cancellation, keyboard navigation, automated accessibility checks, and offline reload after stopping a temporary test site. Tests use an isolated clipboard substitute and do not request the physical camera. An additional Firefox project is available with `npx playwright install firefox` and `npm run test:firefox`.
