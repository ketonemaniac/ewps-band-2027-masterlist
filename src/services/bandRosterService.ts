import * as XLSX from 'xlsx';

export type BandCode = 'TB27' | 'IB27' | 'SB27';

export const BAND_CODES: BandCode[] = ['TB27', 'IB27', 'SB27'];

export const MASTER_LIST_SPREADSHEET_ID =
  '1nMaG-LnondRRO2kXtCM9xbUDmW6eZmQ76h8OJhrYuT8';
export const MASTER_LIST_SPREADSHEET_URL =
  'https://docs.google.com/spreadsheets/d/1nMaG-LnondRRO2kXtCM9xbUDmW6eZmQ76h8OJhrYuT8/edit?usp=sharing';

export interface BandMember {
  id: string;
  name: string;
  band: BandCode;
  instrument?: string;
  className?: string;
  notes?: string;
  sourceTab: string;
  rowNumber: number;
}

export interface DriveFileSummary {
  id: string;
  name: string;
  mimeType: string;
  webViewLink?: string;
  modifiedTime?: string;
  parents?: string[];
  driveId?: string;
  shortcutDetails?: {
    targetId: string;
    targetMimeType: string;
  };
}

export interface ResolvedRosterResult {
  file: DriveFileSummary;
  resolvedPath: string[];
  detectedLayout:
    | 'separate-tabs'
    | 'side-by-side-columns'
    | 'master-column'
    | 'stacked-sections'
    | 'mixed';
  tabsInspected: string[];
  membersByBand: Record<BandCode, BandMember[]>;
  allMembers: BandMember[];
  candidateFiles?: DriveFileSummary[];
}

export class AuthExpiredError extends Error {
  constructor(
    message = 'Your Google Drive session expired. Please sign in again.'
  ) {
    super(message);
    this.name = 'AuthExpiredError';
  }
}

interface SheetGrid {
  title: string;
  rows: string[][];
}

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const SHEETS_API = 'https://sheets.googleapis.com/v4/spreadsheets';

const FOLDER_MIME = 'application/vnd.google-apps.folder';
const SHORTCUT_MIME = 'application/vnd.google-apps.shortcut';
const GOOGLE_SHEET_MIME = 'application/vnd.google-apps.spreadsheet';
const GOOGLE_DOC_MIME = 'application/vnd.google-apps.document';
const EXCEL_XLSX_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const EXCEL_XLS_MIME = 'application/vnd.ms-excel';

export function extractSpreadsheetId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match?.[1]) return match[1];
  const driveFileMatch = trimmed.match(/\/file\/d\/([a-zA-Z0-9-_]+)/);
  if (driveFileMatch?.[1]) return driveFileMatch[1];
  if (/^[a-zA-Z0-9-_]{20,}$/.test(trimmed)) return trimmed;
  return null;
}

async function googleApiFetchJson<T>(
  url: string,
  accessToken: string
): Promise<T> {
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (res.status === 401) {
    throw new AuthExpiredError();
  }

  if (!res.ok) {
    let detail = `Google API request failed (${res.status})`;
    try {
      const body = await res.json();
      if (body?.error?.message) {
        detail = body.error.message;
      }
    } catch {
      // Ignore JSON parse failures
    }
    const err = new Error(detail) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }

  return res.json() as Promise<T>;
}

function escapeDriveQuery(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

async function resolveShortcutIfNeeded(
  file: DriveFileSummary,
  accessToken: string
): Promise<DriveFileSummary> {
  if (file.mimeType !== SHORTCUT_MIME || !file.shortcutDetails?.targetId) {
    return file;
  }
  const fields = encodeURIComponent(
    'id,name,mimeType,webViewLink,modifiedTime,parents,driveId'
  );
  return googleApiFetchJson<DriveFileSummary>(
    `${DRIVE_API}/files/${encodeURIComponent(
      file.shortcutDetails.targetId
    )}?supportsAllDrives=true&fields=${fields}`,
    accessToken
  );
}

export async function searchDriveSpreadsheets(
  accessToken: string,
  searchTerm: string
): Promise<DriveFileSummary[]> {
  const escaped = escapeDriveQuery(searchTerm.trim());
  const mimeClause = `(mimeType = '${GOOGLE_SHEET_MIME}' or mimeType = '${EXCEL_XLSX_MIME}' or mimeType = '${EXCEL_XLS_MIME}' or mimeType = 'text/csv' or mimeType = '${SHORTCUT_MIME}')`;
  const q = escaped
    ? `name contains '${escaped}' and trashed = false and ${mimeClause}`
    : `trashed = false and ${mimeClause}`;

  const params = new URLSearchParams({
    q,
    pageSize: '30',
    includeItemsFromAllDrives: 'true',
    supportsAllDrives: 'true',
    corpora: 'allDrives',
    fields:
      'files(id,name,mimeType,webViewLink,modifiedTime,parents,driveId,shortcutDetails)',
  });

  const data = await googleApiFetchJson<{ files?: DriveFileSummary[] }>(
    `${DRIVE_API}/files?${params.toString()}`,
    accessToken
  );

  const raw = data.files ?? [];
  const resolvedList: DriveFileSummary[] = [];
  const seen = new Set<string>();

  for (const f of raw) {
    try {
      const resolved = await resolveShortcutIfNeeded(f, accessToken);
      if (resolved.mimeType !== FOLDER_MIME && !seen.has(resolved.id)) {
        seen.add(resolved.id);
        resolvedList.push(resolved);
      }
    } catch {
      // Skip inaccessible shortcut targets
    }
  }

  return resolvedList;
}

async function fetchGoogleSheetWithMeta(
  spreadsheetId: string,
  accessToken: string
): Promise<{
  title: string;
  spreadsheetUrl: string;
  grids: SheetGrid[];
}> {
  const meta = await googleApiFetchJson<{
    properties?: { title?: string };
    spreadsheetUrl?: string;
    sheets?: Array<{
      properties?: { title?: string; hidden?: boolean };
    }>;
  }>(
    `${SHEETS_API}/${encodeURIComponent(
      spreadsheetId
    )}?fields=properties.title,spreadsheetUrl,sheets.properties(title,hidden)`,
    accessToken
  );

  const visibleTitles = (meta.sheets ?? [])
    .filter((s) => s.properties?.title && !s.properties?.hidden)
    .map((s) => s.properties!.title!);

  const targetTitles =
    visibleTitles.length > 0
      ? visibleTitles
      : (meta.sheets ?? [])
          .map((s) => s.properties?.title)
          .filter((t): t is string => Boolean(t));

  if (targetTitles.length === 0) {
    return {
      title: meta.properties?.title ?? 'Master List 2027',
      spreadsheetUrl:
        meta.spreadsheetUrl ??
        `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
      grids: [],
    };
  }

  const params = new URLSearchParams();
  targetTitles.forEach((title) => {
    const escapedTitle = title.replace(/'/g, "''");
    params.append('ranges', `'${escapedTitle}'`);
  });
  params.set('majorDimension', 'ROWS');
  params.set('valueRenderOption', 'FORMATTED_VALUE');

  const batchData = await googleApiFetchJson<{
    valueRanges?: Array<{
      range?: string;
      values?: string[][];
    }>;
  }>(
    `${SHEETS_API}/${encodeURIComponent(
      spreadsheetId
    )}/values:batchGet?${params.toString()}`,
    accessToken
  );

  const grids = targetTitles.map((title, idx) => ({
    title,
    rows: (batchData.valueRanges?.[idx]?.values ?? []).map((row) =>
      row.map((cell) => (cell == null ? '' : String(cell).trim()))
    ),
  }));

  return {
    title: meta.properties?.title ?? 'Master List 2027',
    spreadsheetUrl:
      meta.spreadsheetUrl ??
      `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
    grids,
  };
}

async function fetchSheetGridsFromBinaryOrText(
  fileId: string,
  mimeType: string,
  accessToken: string
): Promise<SheetGrid[]> {
  const url =
    mimeType === GOOGLE_DOC_MIME
      ? `${DRIVE_API}/files/${encodeURIComponent(
          fileId
        )}/export?mimeType=text/plain`
      : `${DRIVE_API}/files/${encodeURIComponent(
          fileId
        )}?alt=media&supportsAllDrives=true`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (res.status === 401) {
    throw new AuthExpiredError();
  }
  if (!res.ok) {
    throw new Error(`Failed to read file content (${res.status}).`);
  }

  if (mimeType === GOOGLE_DOC_MIME || mimeType === 'text/csv') {
    const text = await res.text();
    const workbook = XLSX.read(text, { type: 'string' });
    return workbook.SheetNames.map((name) => {
      const ws = workbook.Sheets[name];
      const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, {
        header: 1,
        defval: '',
      });
      return {
        title: name,
        rows: rows.map((r) => r.map((c) => (c == null ? '' : String(c).trim()))),
      };
    });
  }

  const buffer = await res.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  return workbook.SheetNames.map((name) => {
    const ws = workbook.Sheets[name];
    const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      defval: '',
    });
    return {
      title: name,
      rows: rows.map((r) => r.map((c) => (c == null ? '' : String(c).trim()))),
    };
  });
}

function detectBandCode(raw: string): BandCode | null {
  const compact = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!compact) return null;
  if (compact === 'TB27' || compact.includes('TB27')) return 'TB27';
  if (compact === 'IB27' || compact.includes('IB27')) return 'IB27';
  if (compact === 'SB27' || compact.includes('SB27')) return 'SB27';
  return null;
}

function isLikelyHeaderOrNoise(value: string): boolean {
  const norm = value.trim().toLowerCase();
  if (!norm) return true;
  if (/^\d+$/.test(norm)) return true;
  const noiseSet = new Set([
    'name',
    'student name',
    "student's name",
    'full name',
    'member name',
    'pupil name',
    "pupil's name",
    'child name',
    "child's name",
    'english name',
    'student',
    'member',
    'pupil',
    'first name',
    'last name',
    's/n',
    'sn',
    'no',
    'no.',
    '#',
    'band',
    'ensemble',
    'group',
    'instrument',
    'class',
    'total',
    'subtotal',
    'count',
    'tb27',
    'ib27',
    'sb27',
  ]);
  if (noiseSet.has(norm)) return true;
  if (/^(total|count|subtotal)\b/i.test(norm)) return true;
  return false;
}

function findHeaderColumns(rows: string[][]): {
  headerRowIdx: number;
  nameCol: number;
  firstNameCol: number;
  lastNameCol: number;
  bandCol: number;
  instrumentCol: number;
  classCol: number;
  notesCol: number;
} | null {
  const limit = Math.min(rows.length, 15);
  for (let r = 0; r < limit; r++) {
    const row = rows[r];
    if (!row || row.length === 0) continue;

    let nameCol = -1;
    let firstNameCol = -1;
    let lastNameCol = -1;
    let bandCol = -1;
    let instrumentCol = -1;
    let classCol = -1;
    let notesCol = -1;

    for (let c = 0; c < row.length; c++) {
      const cell = (row[c] ?? '').trim().toLowerCase();
      if (!cell) continue;

      if (
        nameCol === -1 &&
        (cell === 'name' ||
          cell === 'full name' ||
          cell === 'student name' ||
          cell === "student's name" ||
          cell === 'member name' ||
          cell === 'pupil name' ||
          cell === "pupil's name" ||
          cell === 'child name' ||
          cell === "child's name" ||
          cell === 'english name' ||
          cell === 'student' ||
          cell === 'member' ||
          cell === 'pupil' ||
          cell.includes('student name') ||
          cell.includes('full name') ||
          cell.includes('pupil name'))
      ) {
        nameCol = c;
      } else if (
        firstNameCol === -1 &&
        (cell === 'first name' || cell === 'given name' || cell === 'firstname')
      ) {
        firstNameCol = c;
      } else if (
        lastNameCol === -1 &&
        (cell === 'last name' ||
          cell === 'surname' ||
          cell === 'family name' ||
          cell === 'lastname')
      ) {
        lastNameCol = c;
      } else if (
        bandCol === -1 &&
        (cell === 'band' ||
          cell === 'ensemble' ||
          cell === 'group' ||
          cell === 'squad' ||
          cell === 'band 2027' ||
          cell === '2027 band' ||
          cell === 'division')
      ) {
        bandCol = c;
      } else if (
        instrumentCol === -1 &&
        (cell === 'instrument' || cell === 'section' || cell === 'part')
      ) {
        instrumentCol = c;
      } else if (
        classCol === -1 &&
        (cell === 'class' || cell === 'form' || cell === 'level' || cell === 'grade')
      ) {
        classCol = c;
      } else if (
        notesCol === -1 &&
        (cell === 'notes' || cell === 'remarks' || cell === 'comment')
      ) {
        notesCol = c;
      }
    }

    if (nameCol !== -1 || (firstNameCol !== -1 && lastNameCol !== -1) || bandCol !== -1) {
      return {
        headerRowIdx: r,
        nameCol,
        firstNameCol,
        lastNameCol,
        bandCol,
        instrumentCol,
        classCol,
        notesCol,
      };
    }
  }
  return null;
}

function guessPrimaryNameColumn(rows: string[][], startRow: number): number {
  const colScores = new Map<number, number>();
  const sampleEnd = Math.min(rows.length, startRow + 40);

  for (let r = startRow; r < sampleEnd; r++) {
    const row = rows[r] ?? [];
    for (let c = 0; c < row.length; c++) {
      const val = (row[c] ?? '').trim();
      if (!val || isLikelyHeaderOrNoise(val)) continue;
      const letterCount = val.match(/[A-Za-z]/g)?.length ?? 0;
      if (
        letterCount >= 3 &&
        /^[A-Za-z][A-Za-z0-9\s.,'()/&-]{1,80}$/.test(val) &&
        !detectBandCode(val)
      ) {
        const words = val.split(/\s+/).length;
        colScores.set(c, (colScores.get(c) ?? 0) + (words >= 2 ? 3 : 1));
      }
    }
  }

  let bestCol = 0;
  let bestScore = -1;
  for (const [col, score] of colScores.entries()) {
    if (score > bestScore) {
      bestScore = score;
      bestCol = col;
    }
  }
  return bestCol;
}

function extractNameFromRow(
  row: string[],
  nameCol: number,
  firstNameCol: number,
  lastNameCol: number
): string {
  if (nameCol >= 0) {
    return (row[nameCol] ?? '').trim();
  }
  if (firstNameCol >= 0 || lastNameCol >= 0) {
    const first = firstNameCol >= 0 ? (row[firstNameCol] ?? '').trim() : '';
    const last = lastNameCol >= 0 ? (row[lastNameCol] ?? '').trim() : '';
    return [first, last].filter(Boolean).join(' ').trim();
  }
  return '';
}

export function parseBandGrids(grids: SheetGrid[]): {
  membersByBand: Record<BandCode, BandMember[]>;
  allMembers: BandMember[];
  detectedLayout:
    | 'separate-tabs'
    | 'side-by-side-columns'
    | 'master-column'
    | 'stacked-sections'
    | 'mixed';
} {
  const membersByBand: Record<BandCode, BandMember[]> = {
    TB27: [],
    IB27: [],
    SB27: [],
  };

  const seenKeys = new Set<string>();
  const addMember = (member: BandMember) => {
    const cleanName = member.name.replace(/\s+/g, ' ').trim();
    if (!cleanName || isLikelyHeaderOrNoise(cleanName)) return;
    const dedupeKey = `${member.band}::${cleanName.toLowerCase()}`;
    if (seenKeys.has(dedupeKey)) return;
    seenKeys.add(dedupeKey);
    membersByBand[member.band].push({ ...member, name: cleanName });
  };

  let usedSeparateTabs = false;
  let usedSideBySide = false;
  let usedMasterColumn = false;
  let usedStackedSections = false;

  // Pass 1: Separate tabs matching TB27, IB27, SB27
  const tabBandMatches = grids
    .map((grid) => ({ grid, band: detectBandCode(grid.title) }))
    .filter(
      (item): item is { grid: SheetGrid; band: BandCode } => item.band !== null
    );

  if (tabBandMatches.length > 0) {
    usedSeparateTabs = true;
    for (const { grid, band } of tabBandMatches) {
      const headerInfo = findHeaderColumns(grid.rows);
      const startRow = headerInfo ? headerInfo.headerRowIdx + 1 : 0;
      const fallbackNameCol =
        headerInfo &&
        (headerInfo.nameCol !== -1 || headerInfo.firstNameCol !== -1)
          ? -1
          : guessPrimaryNameColumn(grid.rows, startRow);

      for (let r = startRow; r < grid.rows.length; r++) {
        const row = grid.rows[r] ?? [];
        const rawName =
          fallbackNameCol !== -1
            ? (row[fallbackNameCol] ?? '').trim()
            : extractNameFromRow(
                row,
                headerInfo!.nameCol,
                headerInfo!.firstNameCol,
                headerInfo!.lastNameCol
              );

        if (!rawName || isLikelyHeaderOrNoise(rawName)) continue;

        addMember({
          id: `${band}-${grid.title}-${r + 1}`,
          name: rawName,
          band,
          instrument:
            headerInfo && headerInfo.instrumentCol >= 0
              ? row[headerInfo.instrumentCol]?.trim() || undefined
              : undefined,
          className:
            headerInfo && headerInfo.classCol >= 0
              ? row[headerInfo.classCol]?.trim() || undefined
              : undefined,
          notes:
            headerInfo && headerInfo.notesCol >= 0
              ? row[headerInfo.notesCol]?.trim() || undefined
              : undefined,
          sourceTab: grid.title,
          rowNumber: r + 1,
        });
      }
    }
  }

  // Pass 2: Inspect remaining tabs for side-by-side columns, master Band column, or stacked sections
  const shouldInspectOtherTabs =
    membersByBand.TB27.length === 0 ||
    membersByBand.IB27.length === 0 ||
    membersByBand.SB27.length === 0;

  if (shouldInspectOtherTabs) {
    for (const grid of grids) {
      if (detectBandCode(grid.title) !== null) continue;

      // 2A: Side-by-side columns (e.g. col A = TB27, col B = IB27, col C = SB27)
      let sideBySideRowIdx = -1;
      const bandCols: Partial<Record<BandCode, number>> = {};

      const headerScanLimit = Math.min(grid.rows.length, 15);
      for (let r = 0; r < headerScanLimit; r++) {
        const row = grid.rows[r] ?? [];
        const foundInRow: Partial<Record<BandCode, number>> = {};
        for (let c = 0; c < row.length; c++) {
          const b = detectBandCode(row[c] ?? '');
          if (b && foundInRow[b] === undefined) {
            foundInRow[b] = c;
          }
        }
        if (Object.keys(foundInRow).length >= 2) {
          sideBySideRowIdx = r;
          Object.assign(bandCols, foundInRow);
          break;
        }
      }

      if (sideBySideRowIdx !== -1) {
        usedSideBySide = true;
        for (let r = sideBySideRowIdx + 1; r < grid.rows.length; r++) {
          const row = grid.rows[r] ?? [];
          for (const band of BAND_CODES) {
            const colIdx = bandCols[band];
            if (colIdx === undefined) continue;
            const rawName = (row[colIdx] ?? '').trim();
            if (!rawName || isLikelyHeaderOrNoise(rawName)) continue;
            addMember({
              id: `${band}-${grid.title}-${r + 1}-${colIdx}`,
              name: rawName,
              band,
              sourceTab: grid.title,
              rowNumber: r + 1,
            });
          }
        }
        continue;
      }

      // 2B: Master table with Name + Band column (or inline band cell)
      const headerInfo = findHeaderColumns(grid.rows);
      let addedFromMasterTable = false;
      if (headerInfo) {
        const startRow = headerInfo.headerRowIdx + 1;
        const nameCol =
          headerInfo.nameCol !== -1
            ? headerInfo.nameCol
            : headerInfo.firstNameCol !== -1
            ? -1
            : guessPrimaryNameColumn(grid.rows, startRow);

        for (let r = startRow; r < grid.rows.length; r++) {
          const row = grid.rows[r] ?? [];
          let rowBand: BandCode | null = null;
          if (headerInfo.bandCol >= 0) {
            rowBand = detectBandCode(row[headerInfo.bandCol] ?? '');
          } else {
            for (let c = 0; c < row.length; c++) {
              if (c === nameCol) continue;
              const detected = detectBandCode(row[c] ?? '');
              if (detected) {
                rowBand = detected;
                break;
              }
            }
          }

          if (!rowBand) continue;
          const rawName =
            nameCol !== -1
              ? (row[nameCol] ?? '').trim()
              : extractNameFromRow(
                  row,
                  headerInfo.nameCol,
                  headerInfo.firstNameCol,
                  headerInfo.lastNameCol
                );
          if (!rawName || isLikelyHeaderOrNoise(rawName)) continue;

          usedMasterColumn = true;
          addedFromMasterTable = true;
          addMember({
            id: `${rowBand}-${grid.title}-${r + 1}`,
            name: rawName,
            band: rowBand,
            instrument:
              headerInfo.instrumentCol >= 0
                ? row[headerInfo.instrumentCol]?.trim() || undefined
                : undefined,
            className:
              headerInfo.classCol >= 0
                ? row[headerInfo.classCol]?.trim() || undefined
                : undefined,
            notes:
              headerInfo.notesCol >= 0
                ? row[headerInfo.notesCol]?.trim() || undefined
                : undefined,
            sourceTab: grid.title,
            rowNumber: r + 1,
          });
        }
      }

      if (addedFromMasterTable) continue;

      // 2C: Stacked vertical sections (e.g., row saying "TB27" followed by names, then "IB27", then "SB27")
      let currentSectionBand: BandCode | null = null;
      const guessedNameCol = guessPrimaryNameColumn(grid.rows, 0);
      for (let r = 0; r < grid.rows.length; r++) {
        const row = grid.rows[r] ?? [];
        const nonEmpty = row.map((c) => c.trim()).filter(Boolean);
        if (nonEmpty.length === 0) continue;

        if (nonEmpty.length <= 2) {
          const sectionBand = nonEmpty
            .map((cell) => detectBandCode(cell))
            .find((b): b is BandCode => b !== null);
          if (sectionBand && nonEmpty.every((c) => detectBandCode(c) !== null || c.length <= 25)) {
            currentSectionBand = sectionBand;
            continue;
          }
        }

        if (currentSectionBand) {
          const rawName = (row[guessedNameCol] ?? nonEmpty[0] ?? '').trim();
          if (!rawName || isLikelyHeaderOrNoise(rawName)) continue;
          usedStackedSections = true;
          addMember({
            id: `${currentSectionBand}-${grid.title}-${r + 1}`,
            name: rawName,
            band: currentSectionBand,
            sourceTab: grid.title,
            rowNumber: r + 1,
          });
        }
      }
    }
  }

  const strategiesUsed =
    Number(usedSeparateTabs) +
    Number(usedSideBySide) +
    Number(usedMasterColumn) +
    Number(usedStackedSections);

  const detectedLayout =
    strategiesUsed > 1
      ? 'mixed'
      : usedSeparateTabs
      ? 'separate-tabs'
      : usedSideBySide
      ? 'side-by-side-columns'
      : usedStackedSections
      ? 'stacked-sections'
      : 'master-column';

  const allMembers = [
    ...membersByBand.TB27,
    ...membersByBand.IB27,
    ...membersByBand.SB27,
  ];

  return {
    membersByBand,
    allMembers,
    detectedLayout,
  };
}

export async function loadSpreadsheetById(
  spreadsheetId: string,
  accessToken: string,
  resolvedPathOverride?: string[]
): Promise<ResolvedRosterResult> {
  try {
    const { title, spreadsheetUrl, grids } = await fetchGoogleSheetWithMeta(
      spreadsheetId,
      accessToken
    );

    const parsed = parseBandGrids(grids);

    return {
      file: {
        id: spreadsheetId,
        name: title,
        mimeType: GOOGLE_SHEET_MIME,
        webViewLink: spreadsheetUrl,
      },
      resolvedPath: resolvedPathOverride ?? [
        'EWPS Band',
        'EWPS Band 2027',
        title,
      ],
      detectedLayout: parsed.detectedLayout,
      tabsInspected: grids.map((g) => g.title),
      membersByBand: parsed.membersByBand,
      allMembers: parsed.allMembers,
    };
  } catch (err) {
    if (err instanceof AuthExpiredError) {
      throw err;
    }
    const status = (err as Error & { status?: number })?.status;
    const msg = err instanceof Error ? err.message : '';

    // If the file is an uploaded .xlsx/.xls stored on Drive rather than a native Google Sheet
    if (
      status === 400 &&
      msg.toLowerCase().includes('not supported for this document')
    ) {
      const driveMeta = await googleApiFetchJson<DriveFileSummary>(
        `${DRIVE_API}/files/${encodeURIComponent(
          spreadsheetId
        )}?supportsAllDrives=true&fields=id,name,mimeType,webViewLink,modifiedTime`,
        accessToken
      );
      const grids = await fetchSheetGridsFromBinaryOrText(
        driveMeta.id,
        driveMeta.mimeType,
        accessToken
      );
      const parsed = parseBandGrids(grids);
      return {
        file: driveMeta,
        resolvedPath: resolvedPathOverride ?? [
          'EWPS Band',
          'EWPS Band 2027',
          driveMeta.name,
        ],
        detectedLayout: parsed.detectedLayout,
        tabsInspected: grids.map((g) => g.title),
        membersByBand: parsed.membersByBand,
        allMembers: parsed.allMembers,
      };
    }

    if (status === 403) {
      throw new Error(
        'Access denied for Master List 2027. Please sign in with a Google account that has view permission for this shared spreadsheet.'
      );
    }

    if (status === 404) {
      throw new Error(
        'Master List 2027 spreadsheet was not found or your Google account does not have access to the shared link.'
      );
    }

    throw err;
  }
}

export async function loadBandRosterFromFile(
  file: DriveFileSummary,
  resolvedPath: string[],
  accessToken: string,
  candidates?: DriveFileSummary[]
): Promise<ResolvedRosterResult> {
  if (file.mimeType === GOOGLE_SHEET_MIME) {
    const result = await loadSpreadsheetById(file.id, accessToken, resolvedPath);
    return {
      ...result,
      file: { ...result.file, modifiedTime: file.modifiedTime ?? result.file.modifiedTime },
      candidateFiles: candidates,
    };
  }

  const grids = await fetchSheetGridsFromBinaryOrText(
    file.id,
    file.mimeType,
    accessToken
  );
  const parsed = parseBandGrids(grids);

  return {
    file,
    resolvedPath,
    detectedLayout: parsed.detectedLayout,
    tabsInspected: grids.map((g) => g.title),
    membersByBand: parsed.membersByBand,
    allMembers: parsed.allMembers,
    candidateFiles: candidates,
  };
}

export async function loadMasterListBandRoster(
  accessToken: string
): Promise<ResolvedRosterResult> {
  return loadSpreadsheetById(MASTER_LIST_SPREADSHEET_ID, accessToken, [
    'EWPS Band',
    'EWPS Band 2027',
    'Master List 2027',
  ]);
}
