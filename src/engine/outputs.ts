import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import { buildAllBlocksKml, buildBlockKmlZip, formatArea, formatDistance } from './kml';
import { blockLabel } from './parsers';
import type {
  BlockRecord,
  BlockScrutiny,
  ChangeLogEntry,
  GisLayer,
  MatchedPolygon,
  OutputFileItem,
  OutputFileKind,
} from './types';

function csvEscape(v: unknown): string {
  const s = String(v ?? '');
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function rowsToCsv(headers: string[], rows: (string | number)[][]): string {
  return [
    headers.map(csvEscape).join(','),
    ...rows.map((r) => r.map(csvEscape).join(',')),
  ].join('\r\n');
}

function byteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export interface GeneratedTables {
  listingHeaders: string[];
  listingRows: string[][];
  boundaryHeaders: string[];
  boundaryRows: string[][];
  observerHeaders: string[];
  observerRows: string[][];
  gisHeaders: string[];
  gisRows: string[][];
  logHeaders: string[];
  logRows: string[][];
  observerMessages: string;
}

export function buildAllOutputTables(
  blocks: BlockRecord[],
  scrutinyMap: Map<string, BlockScrutiny>,
  gisLayers: GisLayer[],
  unmatchedPolygons: MatchedPolygon[],
  changeLog: ChangeLogEntry[]
): GeneratedTables {
  const listingHeaders = [
    'Town Name',
    'Town Code',
    'IV Unit',
    'Ward',
    'Block',
    'Observer Name',
    'User ID',
    'House Number',
    'Structure Name',
    'Owner Name',
    'Households',
    'Landmark',
    'Corner Point',
    'Capture Time',
    'Other Details',
    'Record ID',
  ];
  const listingRows: string[][] = [];
  for (const b of blocks) {
    for (const r of b.rows) {
      listingRows.push([
        b.town,
        b.townc,
        b.iv,
        b.ward,
        b.block,
        b.obs,
        b.user,
        r.house,
        r.struct,
        r.owner,
        r.hhd,
        r.lm,
        r.corner,
        r.time,
        r.other,
        r.rec,
      ]);
    }
  }

  const boundaryHeaders = [
    'Town',
    'IV Unit',
    'Ward',
    'Block',
    'Observer',
    'Structures',
    'Households',
    'Corners Marked',
    'Boundary Linked',
    'Polygon Matched',
    'North',
    'East',
    'South',
    'West',
    'Errors',
    'Warnings',
    'Status',
  ];
  const boundaryRows: string[][] = blocks.map((b) => {
    const s = scrutinyMap.get(b.key);
    const err = s?.errCount ?? 0;
    const warn = s?.warnCount ?? 0;
    return [
      b.town,
      b.iv,
      b.ward,
      b.block,
      b.obs,
      String(b.rows.length),
      String(s?.totalHouseholds ?? 0),
      `${s?.cornersMarked ?? 0}/4`,
      b.bnd ? 'Yes' : 'No',
      b.polygon ? `Yes (${b.polygon.source.toUpperCase()})` : 'No',
      b.bnd?.N ?? '',
      b.bnd?.E ?? '',
      b.bnd?.S ?? '',
      b.bnd?.W ?? '',
      String(err),
      String(warn),
      err > 0 ? 'Needs Attention' : warn > 0 ? 'Review Warnings' : 'Clean',
    ];
  });

  const observerHeaders = [
    'Observer Name',
    'User ID',
    'Town',
    'IV Unit',
    'Ward',
    'Block',
    'Row',
    'Severity',
    'Category',
    'Finding',
    'Auto-Fixable',
  ];
  const observerRows: string[][] = [];
  for (const b of blocks) {
    const s = scrutinyMap.get(b.key);
    if (!s) continue;
    for (const iss of s.issues) {
      observerRows.push([
        b.obs || 'Unassigned',
        b.user || '',
        b.town,
        b.iv,
        b.ward,
        b.block,
        iss.rowIndex !== null ? String(iss.rowIndex + 1) : 'Block',
        iss.sev === 'err' ? 'Error' : iss.sev === 'warn' ? 'Warning' : 'Info',
        iss.category,
        iss.msg,
        iss.canAutoFix ? 'Yes' : 'No',
      ]);
    }
  }
  observerRows.sort((a, b) => {
    const c1 = a[0].localeCompare(b[0]);
    if (c1 !== 0) return c1;
    const sevRank = (v: string) => (v === 'Error' ? 0 : v === 'Warning' ? 1 : 2);
    return sevRank(a[7]) - sevRank(b[7]);
  });

  const gisHeaders = [
    'Source',
    'Layer / File',
    'Level / Match',
    'IV Unit',
    'Ward',
    'Block',
    'CRS / Status',
    'Area',
    'Perimeter',
  ];
  const gisRows: string[][] = [];
  for (const l of gisLayers) {
    gisRows.push([
      'Shapefile Layer',
      l.name,
      l.level.toUpperCase(),
      '',
      '',
      '',
      l.crsNote,
      `${l.features.length} features`,
      l.projected ? 'Projected (Skipped KML)' : 'WGS84 Ready',
    ]);
  }
  for (const b of blocks) {
    if (!b.polygon) continue;
    gisRows.push([
      b.polygon.source.toUpperCase(),
      b.polygon.sourceName,
      b.polygon.matchMethod === 'exact' ? 'Matched (Ward+IV+Block)' : 'Matched (Ward+Block)',
      b.iv,
      b.ward,
      b.block,
      'OK',
      formatArea(b.polygon.areaSqm),
      formatDistance(b.polygon.perimeterM),
    ]);
  }
  for (const p of unmatchedPolygons) {
    gisRows.push([
      p.source.toUpperCase(),
      p.sourceName,
      'Unmatched Polygon',
      p.iv,
      p.ward,
      p.block,
      'No matching block in listing',
      formatArea(p.areaSqm),
      formatDistance(p.perimeterM),
    ]);
  }

  const logHeaders = ['Timestamp', 'Block', 'Row', 'Field', 'Before', 'After', 'Source / Reason'];
  const logRows = changeLog.map((c) => [
    c.timestamp.replace('T', ' ').slice(0, 19),
    c.blockLabel,
    c.rowNumber !== null ? String(c.rowNumber) : 'Block',
    c.field,
    c.before,
    c.after,
    c.source,
  ]);

  // Build concise observer summary text
  const byObs = new Map<string, { blocks: Set<string>; errs: number; warns: number; notes: string[] }>();
  for (const b of blocks) {
    const s = scrutinyMap.get(b.key);
    if (!s || (s.errCount === 0 && s.warnCount === 0)) continue;
    const key = b.obs ? `${b.obs}${b.user ? ` (${b.user})` : ''}` : b.user || 'Unassigned Observer';
    const entry = byObs.get(key) || { blocks: new Set(), errs: 0, warns: 0, notes: [] };
    entry.blocks.add(blockLabel(b));
    entry.errs += s.errCount;
    entry.warns += s.warnCount;
    const topIssues = s.issues
      .filter((x) => x.sev === 'err')
      .slice(0, 3)
      .map((x) => (x.rowIndex !== null ? `Row ${x.rowIndex + 1}: ${x.msg}` : x.msg));
    if (topIssues.length) {
      entry.notes.push(`  - ${blockLabel(b)}: ${topIssues.join('; ')}`);
    }
    byObs.set(key, entry);
  }

  const msgLines: string[] = [];
  if (!byObs.size) {
    msgLines.push('All loaded blocks passed scrutiny checks with zero remaining errors or warnings.');
  } else {
    msgLines.push(`UFSL Scrutiny Summary — ${byObs.size} observer(s) with remaining items`);
    msgLines.push(`Total corrections applied in this session: ${changeLog.length}`);
    msgLines.push('');
    for (const [obs, info] of byObs.entries()) {
      msgLines.push(`${obs}: ${info.errs} error(s), ${info.warns} warning(s) across ${info.blocks.size} block(s)`);
      msgLines.push(...info.notes.slice(0, 8));
      msgLines.push('');
    }
  }

  return {
    listingHeaders,
    listingRows,
    boundaryHeaders,
    boundaryRows,
    observerHeaders,
    observerRows,
    gisHeaders,
    gisRows,
    logHeaders,
    logRows,
    observerMessages: msgLines.join('\n'),
  };
}

export function buildOutputFileCatalog(
  blocks: BlockRecord[],
  scrutinyMap: Map<string, BlockScrutiny>,
  gisLayers: GisLayer[],
  unmatchedPolygons: MatchedPolygon[],
  changeLog: ChangeLogEntry[]
): { catalog: OutputFileItem[]; tables: GeneratedTables } {
  const tables = buildAllOutputTables(blocks, scrutinyMap, gisLayers, unmatchedPolygons, changeLog);
  const fixCount = changeLog.length;
  const matchedKmlBlocks = blocks.filter((b) => b.polygon);

  const listingCsv = rowsToCsv(tables.listingHeaders, tables.listingRows);
  const bndCsv = rowsToCsv(tables.boundaryHeaders, tables.boundaryRows);
  const gisCsv = rowsToCsv(tables.gisHeaders, tables.gisRows);
  const logCsv = rowsToCsv(tables.logHeaders, tables.logRows);

  const statsMap = new Map<string, { households: number; errCount: number }>();
  scrutinyMap.forEach((s, key) => statsMap.set(key, { households: s.totalHouseholds, errCount: s.errCount }));
  const sampleKmlText = matchedKmlBlocks.length
    ? buildAllBlocksKml(matchedKmlBlocks.slice(0, 3), statsMap)
    : '';

  const catalog: OutputFileItem[] = [
    {
      id: 'corrected_listing_csv',
      filename: 'UFSL_corrected_listing.csv',
      title: 'Corrected Listing CSV',
      description: 'Normalized portal listing rows with all applied data-driven corrections.',
      format: 'CSV',
      recordCount: tables.listingRows.length,
      sizeBytes: byteLength(listingCsv),
      updatedByFixes: fixCount > 0,
      fixCountReflected: fixCount,
      previewHeaders: tables.listingHeaders,
      previewRows: tables.listingRows.slice(0, 200),
      available: tables.listingRows.length > 0,
      unavailableReason: 'Upload portal listing files to generate.',
    },
    {
      id: 'corrected_listing_xlsx',
      filename: 'UFSL_corrected_listing.xlsx',
      title: 'Corrected Listing Workbook',
      description: 'Multi-sheet Excel file with Corrected Listing, Block Summary, and Applied Changes.',
      format: 'XLSX',
      recordCount: tables.listingRows.length,
      sizeBytes: Math.round(byteLength(listingCsv) * 0.65 + 4096),
      updatedByFixes: fixCount > 0,
      fixCountReflected: fixCount,
      previewHeaders: tables.listingHeaders,
      previewRows: tables.listingRows.slice(0, 150),
      available: tables.listingRows.length > 0,
      unavailableReason: 'Upload portal listing files to generate.',
    },
    {
      id: 'boundary_vs_listing_csv',
      filename: 'UFSL_boundary_vs_listing.csv',
      title: 'Boundary & Listing Register',
      description: 'Block-by-block N/E/S/W boundary verification, corner count, and remaining error summary.',
      format: 'CSV',
      recordCount: tables.boundaryRows.length,
      sizeBytes: byteLength(bndCsv),
      updatedByFixes: fixCount > 0,
      fixCountReflected: fixCount,
      previewHeaders: tables.boundaryHeaders,
      previewRows: tables.boundaryRows.slice(0, 200),
      available: tables.boundaryRows.length > 0,
      unavailableReason: 'Upload listing or boundary files to generate.',
    },
    {
      id: 'observer_errors_xlsx',
      filename: 'UFSL_observer_wise_errors.xlsx',
      title: 'Observer-wise Findings Workbook',
      description: 'Remaining errors and warnings grouped by Observer/JSO and block after corrections.',
      format: 'XLSX',
      recordCount: tables.observerRows.length,
      sizeBytes: Math.max(4096, Math.round(tables.observerRows.length * 110)),
      updatedByFixes: fixCount > 0,
      fixCountReflected: fixCount,
      previewHeaders: tables.observerHeaders,
      previewRows: tables.observerRows.slice(0, 200),
      available: blocks.length > 0,
      unavailableReason: 'Upload data to run scrutiny checks.',
    },
    {
      id: 'correction_log_csv',
      filename: 'UFSL_correction_log.csv',
      title: 'Correction Audit Log',
      description: 'Complete Before → After record of every automated and manual correction made.',
      format: 'CSV',
      recordCount: tables.logRows.length,
      sizeBytes: byteLength(logCsv),
      updatedByFixes: fixCount > 0,
      fixCountReflected: fixCount,
      previewHeaders: tables.logHeaders,
      previewRows: tables.logRows.slice(0, 200),
      available: changeLog.length > 0,
      unavailableReason: 'Apply corrections or edit rows to populate this audit log.',
    },
    {
      id: 'gis_check_csv',
      filename: 'UFSL_gis_check.csv',
      title: 'GIS & Polygon Report',
      description: 'Parsed shapefile layers, CRS validation, matched polygons, area, and perimeter metrics.',
      format: 'CSV',
      recordCount: tables.gisRows.length,
      sizeBytes: byteLength(gisCsv),
      updatedByFixes: fixCount > 0,
      fixCountReflected: fixCount,
      previewHeaders: tables.gisHeaders,
      previewRows: tables.gisRows.slice(0, 200),
      available: tables.gisRows.length > 0,
      unavailableReason: 'Upload QGIS shapefiles (.shp/.dbf) or KML/KMZ files to generate.',
    },
    {
      id: 'block_kmls_zip',
      filename: 'UFSL_block_KMLs.zip',
      title: 'Block KML Package',
      description: 'All_blocks.kml (IV › Ward › Block folders) plus individual WGS84 KML files per block.',
      format: 'ZIP',
      recordCount: matchedKmlBlocks.length,
      kmlCount: matchedKmlBlocks.length,
      sizeBytes: Math.max(2048, matchedKmlBlocks.length * 1850),
      updatedByFixes: fixCount > 0 && matchedKmlBlocks.length > 0,
      fixCountReflected: fixCount,
      previewText: sampleKmlText
        ? `// Preview (first ${Math.min(3, matchedKmlBlocks.length)} of ${matchedKmlBlocks.length} matched blocks in All_blocks.kml)\n\n${sampleKmlText.slice(0, 4000)}`
        : undefined,
      available: matchedKmlBlocks.length > 0,
      unavailableReason: 'Upload WGS84 block_boundary shapefile or KML/KMZ matching your blocks.',
    },
    {
      id: 'observer_messages_txt',
      filename: 'UFSL_observer_summary.txt',
      title: 'Observer Summary Message',
      description: 'Plain-text summary of remaining issues per observer, ready to paste into email or chat.',
      format: 'TXT',
      recordCount: tables.observerRows.length,
      sizeBytes: byteLength(tables.observerMessages),
      updatedByFixes: fixCount > 0,
      fixCountReflected: fixCount,
      previewText: tables.observerMessages,
      available: blocks.length > 0,
      unavailableReason: 'Upload data to generate summary messages.',
    },
  ];

  return { catalog, tables };
}

function buildWorkbookBlob(sheets: { name: string; headers: string[]; rows: string[][] }[]): Blob {
  const wb = XLSX.utils.book_new();
  for (const s of sheets) {
    const ws = XLSX.utils.aoa_to_sheet([s.headers, ...s.rows]);
    XLSX.utils.book_append_sheet(wb, ws, s.name.slice(0, 31));
  }
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

export async function generateOutputBlob(
  id: OutputFileKind,
  blocks: BlockRecord[],
  scrutinyMap: Map<string, BlockScrutiny>,
  tables: GeneratedTables
): Promise<{ blob: Blob; filename: string }> {
  switch (id) {
    case 'corrected_listing_csv': {
      const csv = rowsToCsv(tables.listingHeaders, tables.listingRows);
      return {
        blob: new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }),
        filename: 'UFSL_corrected_listing.csv',
      };
    }
    case 'corrected_listing_xlsx': {
      const blob = buildWorkbookBlob([
        { name: 'Corrected Listing', headers: tables.listingHeaders, rows: tables.listingRows },
        { name: 'Block Summary', headers: tables.boundaryHeaders, rows: tables.boundaryRows },
        { name: 'Applied Changes', headers: tables.logHeaders, rows: tables.logRows },
      ]);
      return { blob, filename: 'UFSL_corrected_listing.xlsx' };
    }
    case 'boundary_vs_listing_csv': {
      const csv = rowsToCsv(tables.boundaryHeaders, tables.boundaryRows);
      return {
        blob: new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }),
        filename: 'UFSL_boundary_vs_listing.csv',
      };
    }
    case 'observer_errors_xlsx': {
      const blob = buildWorkbookBlob([
        { name: 'Findings', headers: tables.observerHeaders, rows: tables.observerRows },
        { name: 'Block Summary', headers: tables.boundaryHeaders, rows: tables.boundaryRows },
      ]);
      return { blob, filename: 'UFSL_observer_wise_errors.xlsx' };
    }
    case 'correction_log_csv': {
      const csv = rowsToCsv(tables.logHeaders, tables.logRows);
      return {
        blob: new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }),
        filename: 'UFSL_correction_log.csv',
      };
    }
    case 'gis_check_csv': {
      const csv = rowsToCsv(tables.gisHeaders, tables.gisRows);
      return {
        blob: new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }),
        filename: 'UFSL_gis_check.csv',
      };
    }
    case 'block_kmls_zip': {
      const statsMap = new Map<string, { households: number; errCount: number }>();
      scrutinyMap.forEach((s, key) =>
        statsMap.set(key, { households: s.totalHouseholds, errCount: s.errCount })
      );
      const blob = await buildBlockKmlZip(blocks, statsMap);
      return { blob, filename: 'UFSL_block_KMLs.zip' };
    }
    case 'observer_messages_txt': {
      return {
        blob: new Blob([tables.observerMessages], { type: 'text/plain;charset=utf-8' }),
        filename: 'UFSL_observer_summary.txt',
      };
    }
  }
}

export async function downloadAllOutputsZip(
  catalog: OutputFileItem[],
  blocks: BlockRecord[],
  scrutinyMap: Map<string, BlockScrutiny>,
  tables: GeneratedTables
): Promise<void> {
  const zip = new JSZip();
  for (const item of catalog) {
    if (!item.available) continue;
    const { blob, filename } = await generateOutputBlob(item.id, blocks, scrutinyMap, tables);
    zip.file(filename, blob);
  }
  const finalBlob = await zip.generateAsync({ type: 'blob' });
  const dateStamp = new Date().toISOString().slice(0, 10);
  triggerDownload(finalBlob, `UFSL_output_package_${dateStamp}.zip`);
}
