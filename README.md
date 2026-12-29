# EWPS Band 2027 Roster

A client-side React, TypeScript, and Vite test application for connecting to Google Drive, reading the shared **Master List 2027** spreadsheet (or another selected Drive spreadsheet), and visualizing student rosters across the **TB27**, **IB27**, and **SB27** band ensembles.

> **Status:** Test / prototype project originally scaffolded with Google AI Studio. All Google Drive and Google Sheets access is performed directly from the browser in **read-only** mode.

## Features

- **Google Sign-In (Read-Only):** Authenticates via Firebase Auth (`GoogleAuthProvider`) requesting only `drive.readonly` and `spreadsheets.readonly` scopes. OAuth access tokens are held in memory only and never stored in `localStorage` or `sessionStorage`.
- **Direct Master List Loading:** Automatically loads the shared `Master List 2027` spreadsheet (`1nMaG-LnondRRO2kXtCM9xbUDmW6eZmQ76h8OJhrYuT8`) on sign-in.
- **Flexible Drive File Selection:** Search accessible Google Drive spreadsheets (including Shared Drives and Drive shortcuts) or load any spreadsheet directly by Google Sheets URL or file ID.
- **Multi-Format & Multi-Layout Parsing:** Supports native Google Sheets, uploaded Excel workbooks (`.xlsx`, `.xls`), `.csv` files, and exported Google Docs text. Automatically detects and parses separate ensemble tabs, side-by-side columns, master table layouts, and stacked vertical sections.
- **Interactive Roster Workspace:**
  - Summary count strip for Total, `TB27`, `IB27`, and `SB27` members (click any ensemble card or nav tab to filter).
  - Toggle between a **3-Column Table** (`TB27 | IB27 | SB27`) and a **Unified List** (with optional `Instrument`, `Class`, and `Source Tab` columns when available).
  - Instant client-side search across name, ensemble, instrument, and class.
  - Sorting by Sheet Order, Name A–Z, or Name Z–A.
  - **Copy Names** to clipboard (grouped by ensemble in 3-column view, tab-separated in unified/single-band view).
  - **Export CSV** reflecting the active filter, view mode, search query, and sort order.
- **Session Expiry Handling:** Detects HTTP `401` responses from Google APIs, clears the in-memory token, and prompts the user to sign in again.

## Tech Stack

| Layer | Technology |
| --- | --- |
| UI Framework | React 19, TypeScript |
| Styling | Tailwind CSS v4 (`@tailwindcss/vite`), `lucide-react` icons |
| Fonts | Plus Jakarta Sans, Public Sans, IBM Plex Mono (Google Fonts) |
| Build Tool | Vite 8 |
| Authentication | Firebase Auth v13 (Google Sign-In popup) |
| Data Sources | Google Drive API v3, Google Sheets API v4 |
| File Parsing | SheetJS (`xlsx`) for `.xlsx`, `.xls`, `.csv`, and exported Doc text |

## Project Structure

```text
.
├── docs/
│   └── ARCHITECTURE.md          # Detailed architecture, API flow, parsing rules, and caveats
├── .env.example                 # Template env vars from AI Studio scaffolding (unused at runtime)
├── bun.lock                     # Bun lockfile
├── firebase-applet-config.json  # Firebase project and Google OAuth client configuration
├── index.html                   # App HTML entry point and Google Fonts links
├── metadata.json                # AI Studio applet metadata
├── package.json                 # Dependencies and scripts
├── tsconfig.json                # TypeScript configuration
├── vite.config.ts               # Vite configuration (Tailwind, React, asset copy plugin)
└── src/
    ├── main.tsx                 # React root mount
    ├── index.css                # Tailwind import, font tokens, Google Sign-In button styles
    ├── App.tsx                  # Auth state, roster loading callbacks, error/session orchestration
    ├── components/
    │   ├── SignedOutScreen.tsx       # Landing & Google Sign-In screen
    │   ├── BandRosterWorkspace.tsx   # Main workspace: KPI strip, filters, tables, copy & CSV export
    │   └── DriveFilePickerModal.tsx  # Modal for loading by URL/ID or searching Google Drive
    └── services/
        ├── googleAuth.ts             # Firebase Auth init, popup sign-in, in-memory token cache
        └── bandRosterService.ts      # Drive/Sheets API client, Excel/CSV loader, multi-layout parser
```

## Getting Started

### Prerequisites

- Node.js (v20+ recommended) or [Bun](https://bun.sh/) (the repository includes `bun.lock`)
- A Google account with **view permission** on the target spreadsheet (e.g., `Master List 2027`)

### Install & Run Locally

Using Bun:

```bash
bun install
bun run dev
```

Or using npm:

```bash
npm install
npm run dev
```

The dev server starts on `http://localhost:3000` (`vite --port=3000 --host=0.0.0.0`).

### Available Scripts

| Command | Description |
| --- | --- |
| `dev` | Start Vite development server on port `3000` |
| `build` | Build production bundle into `dist/` |
| `preview` | Preview the production build locally |
| `lint` | Type-check with TypeScript (`tsc --noEmit`) |
| `clean` | Remove `dist` and `server.js` |

### Environment Variables & Configuration

- **`firebase-applet-config.json`**: Contains the Firebase web configuration (`projectId`, `appId`, `apiKey`, `authDomain`, `storageBucket`, `messagingSenderId`, `oAuthClientId`) used by `src/services/googleAuth.ts`. If running against your own Google Cloud / Firebase project:
  1. Enable **Google Sign-In** in Firebase Authentication.
  2. Enable the **Google Drive API** and **Google Sheets API** in Google Cloud Console.
  3. Add the required read-only scopes (`drive.readonly` and `spreadsheets.readonly`) to your OAuth consent screen.
  4. Add your local/deployed origin (e.g., `http://localhost:3000`) to Firebase Authorized Domains and Google Cloud OAuth authorized JavaScript origins.
  5. Replace `firebase-applet-config.json` with your project's credentials.
- **`.env.example`**: Lists `GEMINI_API_KEY` and `APP_URL`. These are leftover from the Google AI Studio template and are **not** read by the current client-side application.

## Using the Application

1. Open the app in your browser and click **Sign in with Google**.
2. Choose a Google account that has view access to the shared **EWPS Band / EWPS Band 2027 / Master List 2027** spreadsheet and approve the read-only Drive and Sheets permissions.
3. On sign-in, the app automatically loads the default `Master List 2027` file and displays the roster.
4. Use the top navigation bar or summary cards to filter by `TB27`, `IB27`, or `SB27`.
5. Click **Select File** to open another spreadsheet by URL, spreadsheet ID, or Google Drive search (defaults to searching for `"Master List"`).
6. Use **Search**, **Sort**, **3-Column Table / Unified List**, **Copy Names**, **Export CSV**, or **Refresh** to inspect and export the data.

## Documentation

For a deep dive into the authentication lifecycle, Google Drive/Sheets API integration, spreadsheet layout detection algorithm, CSV/clipboard output formats, and known limitations, see [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).
