# Architecture & Technical Reference

This document details how **EWPS Band 2027 Roster** authenticates users, retrieves files from Google Drive and Google Sheets, parses varied spreadsheet layouts, and presents student roster data.

## Table of Contents

- [System Overview](#system-overview)
- [Authentication & Session Lifecycle](#authentication--session-lifecycle)
- [Data Retrieval (Drive & Sheets APIs)](#data-retrieval-drive--sheets-apis)
- [Spreadsheet Parsing Engine](#spreadsheet-parsing-engine)
- [UI State, Filtering & Export](#ui-state-filtering--export)
- [Configuration & Template Artifacts](#configuration--template-artifacts)
- [Known Limitations & Notes](#known-limitations--notes)
- [Privacy & Security Considerations](#privacy--security-considerations)

---

## System Overview

The application is a pure client-side Single Page Application (SPA). There is no backend server at runtime: the browser authenticates directly with Firebase Auth to obtain a Google OAuth access token, calls the Google Drive v3 and Google Sheets v4 REST APIs directly, parses spreadsheet grids in memory, and renders the roster.

```mermaid
flowchart TD
    User["User Browser"] --> Auth["Firebase Auth (Google Sign-In Popup)"]
    Auth -->|"OAuth accessToken (in-memory only)"| App["App.tsx"]
    App --> Service["bandRosterService.ts"]
    Service -->|"Metadata & batchGet values"| SheetsAPI["Google Sheets API v4"]
    Service -->|"Search, shortcuts & binary export"| DriveAPI["Google Drive API v3"]
    DriveAPI -->|".xlsx / .xls / .csv / Doc text"| SheetJS["SheetJS (xlsx)"]
    SheetsAPI --> Parser["parseBandGrids()"]
    SheetJS --> Parser
    Parser -->|"ResolvedRosterResult"| Workspace["BandRosterWorkspace.tsx"]
    Workspace --> Export["Clipboard Copy / CSV Download"]
```

### Target Ensembles & Default Source

Defined in [`src/services/bandRosterService.ts`](../src/services/bandRosterService.ts):

- **Ensembles (`BAND_CODES`):** `TB27`, `IB27`, `SB27`
- **Default spreadsheet ID (`MASTER_LIST_SPREADSHEET_ID`):** `1nMaG-LnondRRO2kXtCM9xbUDmW6eZmQ76h8OJhrYuT8`
- **Default spreadsheet URL (`MASTER_LIST_SPREADSHEET_URL`):** `https://docs.google.com/spreadsheets/d/1nMaG-LnondRRO2kXtCM9xbUDmW6eZmQ76h8OJhrYuT8/edit?usp=sharing`

---

## Authentication & Session Lifecycle

Implemented in [`src/services/googleAuth.ts`](../src/services/googleAuth.ts) and orchestrated by [`src/App.tsx`](../src/App.tsx).

### OAuth Scopes

`GoogleAuthProvider` requests strictly read-only scopes with `prompt: 'select_account'`:

- `https://www.googleapis.com/auth/drive.readonly`
- `https://www.googleapis.com/auth/spreadsheets.readonly`

### In-Memory Token Handling

```mermaid
sequenceDiagram
    participant U as User
    participant App as App.tsx
    participant GA as googleAuth.ts
    participant FB as Firebase / Google OAuth
    participant API as Drive / Sheets API

    App->>GA: initAuth() via onAuthStateChanged
    GA-->>App: No cachedAccessToken → show SignedOutScreen
    U->>App: Click "Sign in with Google"
    App->>GA: googleSignIn()
    GA->>FB: signInWithPopup(auth, provider)
    FB-->>GA: user + credential.accessToken
    GA->>GA: Store token in module variable (cachedAccessToken)
    GA-->>App: { user, accessToken }
    App->>API: loadMasterListBandRoster(accessToken)
    alt HTTP 401
        API-->>App: AuthExpiredError
        App->>GA: clearAccessToken()
        App-->>U: Show SignedOutScreen with expiry notice
    else HTTP 200
        API-->>App: ResolvedRosterResult
        App-->>U: Render BandRosterWorkspace
    end
```

Key behavioral details:

- **No browser persistence for tokens:** `cachedAccessToken` is a module-level variable. A full page refresh clears it, causing `initAuth` to report failure and show the sign-in screen even if Firebase Auth still holds a cached user session.
- **Account switching:** `prompt: 'select_account'` lets users pick the Google account that has view permission for the shared folder/spreadsheet.
- **Sign-out:** `logout()` clears `cachedAccessToken` and calls `auth.signOut()`, clearing all in-memory roster state in `App.tsx`.

---

## Data Retrieval (Drive & Sheets APIs)

All API interactions live in [`src/services/bandRosterService.ts`](../src/services/bandRosterService.ts) and pass `Authorization: Bearer <accessToken>` on every request.

### API Endpoints Used

| Operation | Endpoint | Purpose |
| --- | --- | --- |
| Search files | `GET https://www.googleapis.com/drive/v3/files` | Queries accessible spreadsheets (`pageSize=30`, `corpora=allDrives`, `includeItemsFromAllDrives=true`, `supportsAllDrives=true`) |
| Resolve shortcut / file metadata | `GET https://www.googleapis.com/drive/v3/files/{id}?supportsAllDrives=true` | Follows `shortcutDetails.targetId` or fetches metadata for Excel fallback |
| Download binary/CSV | `GET https://www.googleapis.com/drive/v3/files/{id}?alt=media&supportsAllDrives=true` | Downloads `.xlsx`, `.xls`, or `.csv` files for client-side parsing with `xlsx` |
| Export Google Doc | `GET https://www.googleapis.com/drive/v3/files/{id}/export?mimeType=text/plain` | Exports a Google Doc to plain text and passes it through `XLSX.read` |
| Sheet metadata | `GET https://sheets.googleapis.com/v4/spreadsheets/{id}` | Fetches `properties.title`, `spreadsheetUrl`, and tab names/hidden flags |
| Sheet cell values | `GET https://sheets.googleapis.com/v4/spreadsheets/{id}/values:batchGet` | Fetches all target tabs with `majorDimension=ROWS` and `valueRenderOption=FORMATTED_VALUE` |

### Supported MIME Types in Drive Search

- `application/vnd.google-apps.spreadsheet` (Google Sheets)
- `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` (`.xlsx`)
- `application/vnd.ms-excel` (`.xls`)
- `text/csv` (`.csv`)
- `application/vnd.google-apps.shortcut` (resolved to its target; folders and inaccessible targets are skipped)

### Sheet Loading & Fallback Behavior

1. **`loadMasterListBandRoster(token)`** calls `loadSpreadsheetById` with `MASTER_LIST_SPREADSHEET_ID` and breadcrumb path `['EWPS Band', 'EWPS Band 2027', 'Master List 2027']`.
2. **`fetchGoogleSheetWithMeta`** prefers **visible** tabs (`!hidden`). If every tab is hidden, it falls back to inspecting all tabs.
3. **Excel fallback:** If `loadSpreadsheetById` receives HTTP `400` with a message containing `"not supported for this document"` (which occurs when an uploaded `.xlsx`/`.xls` file is addressed via the Sheets API), it fetches Drive metadata and downloads the binary via `fetchSheetGridsFromBinaryOrText`, parsing sheets client-side via SheetJS.
4. **URL / ID extraction (`extractSpreadsheetId`):** Accepts full Google Sheets URLs (`/spreadsheets/d/<id>`), Drive file URLs (`/file/d/<id>`), or raw IDs matching `/^[a-zA-Z0-9-_]{20,}$/`.
5. **Error mapping:**
   - `401` → throws `AuthExpiredError` (triggers session reset and sign-in notice).
   - `403` → permission error message advising sign-in with an account that has view access.
   - `404` → not-found / no-access error message.

---

## Spreadsheet Parsing Engine

`parseBandGrids(grids)` converts raw `SheetGrid[]` (`{ title, rows }`) into `{ membersByBand, allMembers, detectedLayout }`.

### Band Code Detection

`detectBandCode(raw)` uppercases the input, strips all non-alphanumeric characters, and checks whether the result contains `TB27`, `IB27`, or `SB27`.

### Layout Strategies

Strategies execute in two passes. The parser records which strategies produced rows and sets `detectedLayout` to that strategy's name, or `'mixed'` if more than one strategy contributed (defaulting to `'master-column'` if none matched).

#### Pass 1 — `separate-tabs`

- Selects tabs whose title matches `detectBandCode(grid.title)`.
- Scans the first 15 rows (`findHeaderColumns`) for known column headers:
  - **Name:** `name`, `full name`, `student name`, `student's name`, `member name`, `pupil name`, `pupil's name`, `child name`, `child's name`, `english name`, `student`, `member`, `pupil` (plus partial matches for `student name`, `full name`, `pupil name`).
  - **Split Name:** `first name` / `given name` / `firstname` + `last name` / `surname` / `family name` / `lastname`.
  - **Band:** `band`, `ensemble`, `group`, `squad`, `band 2027`, `2027 band`, `division`.
  - **Instrument:** `instrument`, `section`, `part`.
  - **Class:** `class`, `form`, `level`, `grade`.
  - **Notes:** `notes`, `remarks`, `comment`.
- A header row is accepted if it has `nameCol`, both `firstNameCol` and `lastNameCol`, or `bandCol`.
- If no name columns are detected, `guessPrimaryNameColumn` scores the next 40 rows to pick the most likely column of names (preferring multi-word alphabetic strings).

#### Pass 2 — Fallback on Non-Band Tabs

Pass 2 runs only if at least one of `TB27`, `IB27`, or `SB27` still has `0` members after Pass 1. Tabs whose titles already matched a band code are skipped.

1. **`side-by-side-columns` (2A):** Scans the first 15 rows for a row containing at least 2 distinct band codes in different columns (e.g., `TB27 | IB27 | SB27`). Reads names below each band column. *(Does not extract instrument, class, or notes.)*
2. **`master-column` (2B):** If a header row is found, reads each subsequent row and resolves its band from `bandCol` (or by scanning any non-name cell in the row for a band code). Extracts name, instrument, class, and notes.
3. **`stacked-sections` (2C):** Only runs if 2B added no members for that tab. Tracks section headings where a row has `<= 2` non-empty cells containing a band code (with any companion cell `<= 25` characters), then assigns names from `guessPrimaryNameColumn(grid.rows, 0)` to the active section.

### Normalization, Noise Filtering & Deduplication

- **Whitespace & deduplication:** Collapses consecutive whitespace and deduplicates per `${band}::${cleanName.toLowerCase()}`.
- **Noise filtering (`isLikelyHeaderOrNoise`):** Drops empty strings, pure digits (`/^\d+$/`), known header/label words (`name`, `s/n`, `no.`, `#`, `band`, `ensemble`, `instrument`, `class`, `total`, `subtotal`, `count`, `tb27`, `ib27`, `sb27`, etc.), and strings starting with `total`, `count`, or `subtotal`.

### Output Data Model

```ts
export interface BandMember {
  id: string;
  name: string;
  band: 'TB27' | 'IB27' | 'SB27';
  instrument?: string;
  className?: string;
  notes?: string;
  sourceTab: string;
  rowNumber: number;
}
```

---

## UI State, Filtering & Export

Implemented across [`src/components/BandRosterWorkspace.tsx`](../src/components/BandRosterWorkspace.tsx), [`src/components/DriveFilePickerModal.tsx`](../src/components/DriveFilePickerModal.tsx), and [`src/components/SignedOutScreen.tsx`](../src/components/SignedOutScreen.tsx).

- **Ensemble filter (`activeBand`):** `'ALL' | 'TB27' | 'IB27' | 'SB27'`. Controllable via top navigation tabs (desktop), segmented row (mobile), or clicking any ensemble count card in the 4-column summary strip.
- **View mode (`viewMode`):**
  - **3-Column Table** (`columns`): Available when `activeBand === 'ALL'`. Displays `TB27`, `IB27`, and `SB27` side-by-side with inline `instrument · className` metadata when present.
  - **Unified List** (`unified`): Single table showing `#`, `Name`, `Ensemble`, conditional `Instrument` and `Class` columns (shown only if any visible row has a value), and `Source Tab`. Always used when a single ensemble is filtered.
- **Search (`searchQuery`):** Case-insensitive substring match against `name`, `band`, `instrument`, and `className`.
- **Sort (`sortOrder`):** `sheet` (preserves parsed row order), `asc` (`localeCompare` A–Z), or `desc` (Z–A).
- **Clipboard copy (`handleCopyNames`):**
  - In `ALL` + `columns` view: plain text grouped by band (`TB27 (N)\nName 1\nName 2...`).
  - Otherwise: tab-separated `Name\tBand` lines.
- **CSV export (`handleExportCsv`):**
  - RFC-4180 double-quote escaping on text values.
  - Filename: `ewps-band-2027-roster.csv` (All) or `ewps-band-2027-{band}.csv` (single ensemble).
  - Columns: `#,TB27,IB27,SB27` in `ALL` + `columns` view; `#,Name,Ensemble[,Instrument][,Class]` otherwise.
- **Drive File Picker Modal:**
  - Opens from **Select File** (or **Browse Drive** on errors).
  - Supports direct URL/ID loading and debounced (`250 ms`) Drive search initialized with query `"Master List"`.
  - Dismissible via close button or `Escape` key.

---

## Configuration & Template Artifacts

Because the project was initialized from a Google AI Studio template, several files and dependencies exist in the repository that are not used by the runtime SPA:

- **Unused dependencies in `package.json`:** `@google/genai`, `express`, `dotenv`, `tsx`, `@types/express`.
- **Unused env vars in `.env.example`:** `GEMINI_API_KEY` and `APP_URL`.
- **`metadata.json`:** Declares `MAJOR_CAPABILITY_SERVER_SIDE_GEMINI_API`, although no server or Gemini API calls exist in `src/`.
- **`vite.config.ts`:**
  - Honors `DISABLE_HMR=true` to disable HMR and file watching (AI Studio convention).
  - Includes a `copy-unbundled-src-assets` build plugin that copies `src/assets/` into `dist/src/assets/` if that directory exists.

---

## Known Limitations & Notes

1. **No silent session restore:** Reloading the browser discards the in-memory OAuth access token and requires clicking **Sign in with Google** again.
2. **Extracted fields not surfaced in UI:** `BandMember.notes` and `ResolvedRosterResult.detectedLayout` are computed by `bandRosterService.ts` but are not currently rendered in the table, tooltips, or CSV export.
3. **Summary counts ignore search filter:** The 4-column summary strip always reflects total loaded members from `roster`, while the table footer (`Showing X of Y members`) reflects the active search/filter.
4. **Side-by-side & stacked layouts omit extra columns:** Only `separate-tabs` and `master-column` layouts capture `instrument`, `className`, and `notes`.
5. **Default breadcrumb on ID loads:** `loadSpreadsheetById` defaults the breadcrumb path to `['EWPS Band', 'EWPS Band 2027', title]` even when a user pastes an unrelated spreadsheet URL/ID in the picker modal.
6. **Hardcoded search query escaping & pagination:** `searchDriveSpreadsheets` requests `pageSize=30` without pagination (`nextPageToken`), so Drive searches return at most 30 matching files before shortcut resolution.

---

## Privacy & Security Considerations

- **Student data (PII):** The app displays student names (and potentially class names/instruments) from the school's shared Google Drive spreadsheet. Data is processed strictly in browser memory and is never sent to any third-party backend or persisted in browser storage.
- **Read-only OAuth scopes:** Only `drive.readonly` and `spreadsheets.readonly` are requested; the app cannot create, modify, or delete Drive files.
- **Firebase client config:** `firebase-applet-config.json` is committed in the repository. While Firebase web API keys and OAuth client IDs are client-side identifiers rather than private secrets, the associated Google Cloud project should enforce HTTP referrer restrictions, authorized JavaScript origins, and Drive sharing permissions on the spreadsheet itself.
- **Do not commit real student exports:** Avoid committing downloaded CSV files or test spreadsheets containing student details to version control.
