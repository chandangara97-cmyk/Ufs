export type Severity = 'err' | 'warn' | 'info';

export type CornerName = 'North-West' | 'North-East' | 'South-East' | 'South-West';

export interface GeoRingPoint {
  lon: number;
  lat: number;
}

export type GeoPolygon = [number, number][][]; // [outerRing, ...holes], each point [lon, lat]

export type GeoGeometry =
  | { type: 'Polygon'; coordinates: GeoPolygon }
  | { type: 'MultiPolygon'; coordinates: GeoPolygon[] };

export interface ListingRow {
  _id: string;
  house: string;
  struct: string;
  owner: string;
  hhd: string;
  lm: string;
  corner: string;
  other: string;
  time: string;
  rec: string;
  sourceFile: string;
}

export interface BoundaryRecord {
  key: string;
  lvl: 'town' | 'iv' | 'ward' | 'block';
  iv: string;
  ward: string;
  block: string;
  town: string;
  townc: string;
  state: string;
  statec: string;
  dist: string;
  distc: string;
  user: string;
  obs: string;
  mob: string;
  prof: string;
  N: string;
  E: string;
  S: string;
  W: string;
  type: string[];
  aux: string[];
  other: string;
  time: string;
  status: string;
  rec: string;
  dups: number;
  lgdD: string | null;
  lgdT: string | null;
  sourceFile: string;
}

export interface MatchedPolygon {
  id: string;
  source: 'gis' | 'kml';
  sourceName: string;
  name: string;
  iv: string;
  ward: string;
  block: string;
  town: string;
  geometry: GeoGeometry;
  areaSqm: number;
  perimeterM: number;
  attributes: Record<string, string>;
  matchMethod: 'exact' | 'ward-block' | 'unmatched';
}

export interface BlockRecord {
  key: string;
  iv: string;
  ward: string;
  block: string;
  town: string;
  townc: string;
  state: string;
  statec: string;
  dist: string;
  distc: string;
  user: string;
  obs: string;
  status: string;
  why: string;
  files: string[];
  rows: ListingRow[];
  bnd: BoundaryRecord | null;
  polygon: MatchedPolygon | null;
}

export interface GisFeature {
  index: number;
  geometry: GeoGeometry | null;
  attributes: Record<string, string>;
}

export interface GisLayer {
  name: string;
  level: 'town' | 'iv' | 'ward' | 'block';
  fields: string[];
  fieldMap: { b: string; w: string; iv: string; rec: string; town: string };
  projected: boolean;
  crsNote: string;
  features: GisFeature[];
}

export interface ReceivedFileSummary {
  name: string;
  size: number;
  category: 'listing' | 'boundary' | 'gis' | 'kml' | 'qgis' | 'other';
  status: 'loaded' | 'warning' | 'ignored';
  detail: string;
  recordCount: number;
}

export interface Issue {
  id: string;
  blockKey: string;
  rowIndex: number | null; // null = block-level issue
  rowId: string | null;
  sev: Severity;
  category:
    | 'Boundary'
    | 'Corner'
    | 'Household'
    | 'Landmark'
    | 'Time'
    | 'Structure'
    | 'Duplicate'
    | 'Metadata';
  msg: string;
  fixLabel?: string;
  fixSource?: string; // Explicit source in received data justifying the fix
  canAutoFix: boolean;
  fixAction?:
    | { type: 'set_field'; field: keyof ListingRow; value: string }
    | { type: 'set_block_field'; field: 'town' | 'townc' | 'state' | 'statec' | 'dist' | 'distc' | 'obs' | 'user' | 'status'; value: string }
    | { type: 'sort_by_time' }
    | { type: 'remove_duplicate_rows' }
    | { type: 'remove_empty_row' };
}

export interface BlockScrutiny {
  blockKey: string;
  issues: Issue[];
  errCount: number;
  warnCount: number;
  infoCount: number;
  fixableCount: number;
  totalHouseholds: number;
  cornersMarked: number;
  remarkedCorners: number;
  outOfOrderCount: number;
  cornerStatus: Record<CornerName, 'ok' | 'missing' | 'remark' | 'duplicate'>;
}

export interface ChangeLogEntry {
  id: string;
  timestamp: string;
  blockKey: string;
  blockLabel: string;
  rowNumber: number | null;
  field: string;
  before: string;
  after: string;
  source: string;
}

export interface ScrutinyRules {
  hhMin: number;
  hhMax: number;
  bigStruct: number;
  gapMinutes: number;
}

export interface SessionData {
  receivedFiles: ReceivedFileSummary[];
  blocks: BlockRecord[];
  boundaries: BoundaryRecord[];
  gisLayers: GisLayer[];
  unmatchedPolygons: MatchedPolygon[];
  loadedAt: string;
}

export type OutputFileKind =
  | 'corrected_listing_csv'
  | 'corrected_listing_xlsx'
  | 'boundary_vs_listing_csv'
  | 'observer_errors_xlsx'
  | 'gis_check_csv'
  | 'block_kmls_zip'
  | 'correction_log_csv'
  | 'observer_messages_txt';

export interface OutputFileItem {
  id: OutputFileKind;
  filename: string;
  title: string;
  description: string;
  format: 'CSV' | 'XLSX' | 'ZIP' | 'TXT';
  recordCount: number;
  sizeBytes: number;
  updatedByFixes: boolean;
  fixCountReflected: number;
  previewHeaders?: string[];
  previewRows?: string[][];
  previewText?: string;
  kmlCount?: number;
  available: boolean;
  unavailableReason?: string;
}

export const DEFAULT_RULES: ScrutinyRules = {
  hhMin: 100,
  hhMax: 220,
  bigStruct: 30,
  gapMinutes: 120,
};

export const CORNER_NAMES: CornerName[] = [
  'North-West',
  'North-East',
  'South-East',
  'South-West',
];

export const STANDARD_LANDMARKS = [
  'Police Station',
  'Bus Station',
  'Vacant Plot',
  'Bank',
  'Cinema Hall',
  'Railway Track',
  'Temple',
  'Mosque',
  'Church',
  'Hospital',
  'School',
] as const;
