import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import { computeGeometryMetrics } from './kml';
import type {
  BlockRecord,
  BoundaryRecord,
  CornerName,
  GeoGeometry,
  GeoPolygon,
  GisFeature,
  GisLayer,
  ListingRow,
  MatchedPolygon,
  ReceivedFileSummary,
  SessionData,
} from './types';

export function normKey(v: unknown): string {
  const s = String(v ?? '').trim();
  return /^\d+(\.0+)?$/.test(s) ? String(Number(s)) : s;
}

export function blockKey(iv: string, ward: string, block: string): string {
  return [normKey(iv), normKey(ward), normKey(block)].join('|');
}

export function blockLabel(b: { ward: string; iv: string; block: string }): string {
  return `Ward ${b.ward || '—'} · IV ${b.iv || '—'} · Block ${b.block || '—'}`;
}

export function normalizeCorner(s: string): string {
  const k = (s || '').toLowerCase().replace(/[^a-z]/g, '');
  const map: Record<string, CornerName> = {
    nw: 'North-West',
    northwest: 'North-West',
    ne: 'North-East',
    northeast: 'North-East',
    se: 'South-East',
    southeast: 'South-East',
    sw: 'South-West',
    southwest: 'South-West',
  };
  return map[k] || (k ? s.trim() : '');
}

export function fixTimeFormat(s: string): string {
  const cleaned = (s || '').trim().replace('T', ' ');
  return /(?<!:)\b\d{1,2}:\d{2}$/.test(cleaned) ? `${cleaned}:00` : cleaned;
}

function placeholderBlank(v: string): string {
  return /^\s*(null|n\/?a|none|nil|-+|\.+)\s*$/i.test(v) ? '' : v.trim();
}

function sniffDelimiter(text: string): string {
  const line = text.split(/\r?\n/).find((x) => x.trim()) || '';
  let q = false;
  const counts: Record<string, number> = { ',': 0, ';': 0, '\t': 0 };
  for (const ch of line) {
    if (ch === '"') q = !q;
    else if (!q && ch in counts) counts[ch]++;
  }
  if (counts['\t'] > counts[','] && counts['\t'] >= counts[';']) return '\t';
  if (counts[';'] > counts[',']) return ';';
  return ',';
}

export function parseCsvRows(raw: string): string[][] {
  const text = raw.replace(/^\uFEFF/, '');
  const delim = sniffDelimiter(text);
  const out: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let q = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          q = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      q = true;
    } else if (ch === delim) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      cell = '';
      out.push(row);
      row = [];
    } else {
      cell += ch;
    }
  }
  if (cell || row.length) {
    row.push(cell);
    out.push(row);
  }
  return out.filter((r) => r.some((x) => x.trim()));
}

function decodeHtmlEntities(s: string): string {
  return s
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseHtmlTableRows(html: string): string[][] {
  const rows: string[][] = [];
  for (const tr of html.matchAll(/<tr(?:\s[^>]*)?>([\s\S]*?)<\/tr>/gi)) {
    const cells = [...tr[1].matchAll(/<t[hd](?:\s[^>]*)?>([\s\S]*?)<\/t[hd]>/gi)].map((m) =>
      decodeHtmlEntities(m[1])
    );
    if (cells.some(Boolean)) rows.push(cells);
  }
  return rows;
}

function createMapper(headers: string[]) {
  const idx = (re: RegExp) => headers.findIndex((x) => re.test(x.trim()));
  const m = {
    mob: idx(/mobile/i),
    prof: idx(/^profile/i),
    user: idx(/user\s*id|^jso id/i),
    obs: idx(/observer|^jso name/i),
    state: idx(/^state name/i),
    statec: idx(/^state code/i),
    dist: idx(/^district name/i),
    distc: idx(/^district code/i),
    town: idx(/^town name/i),
    townc: idx(/^town code/i),
    house: idx(/^house/i),
    struct: idx(/struct/i),
    owner: idx(/owner/i),
    hhd: idx(/household|hhd/i),
    lm: idx(/^landmark/i),
    corner: idx(/corner/i),
    other: idx(/other details/i),
    time: idx(/creation|captur/i),
    iv: idx(/iv unit|^iv(\s*no|\s*number)?$/i),
    ward: idx(/^ward/i),
    block: idx(/^block(\s*(no|number))?$/i),
    rec: idx(/record/i),
    status: idx(/^status/i),
    N: idx(/^north/i),
    E: idx(/^east/i),
    S: idx(/^south/i),
    W: idx(/^west/i),
    t1: idx(/type of area 1/i),
    t2: idx(/type of area 2/i),
    a1: idx(/auxil+iary information 1/i),
    a2: idx(/auxil+iary information 2/i),
    a3: idx(/auxil+iary information 3/i),
    a4: idx(/auxil+iary information 4/i),
    a5: idx(/auxil+iary information 5/i),
    lgdD: idx(/lgd\s*district/i),
    lgdT: idx(/lgd\s*town/i),
  };
  return (row: string[], key: keyof typeof m): string => {
    const i = m[key];
    return i < 0 ? '' : String(row[i] ?? '').trim();
  };
}

function boundaryLevel(prof: string, block: string): 'town' | 'iv' | 'ward' | 'block' {
  if (/block/i.test(prof)) return 'block';
  if (/ward/i.test(prof)) return 'ward';
  if (/town/i.test(prof)) return 'town';
  if (/iv/i.test(prof)) return 'iv';
  return block ? 'block' : 'town';
}

function isListingHeader(row: string[]): boolean {
  const joined = row.join(' ');
  return /house/i.test(joined) && /struct|owner/i.test(joined) && !/north/i.test(joined);
}

function isBoundaryHeader(row: string[]): boolean {
  const joined = row.join(' ');
  return /north/i.test(joined) && /east|south|west/i.test(joined);
}

function parseTabularMatrix(
  matrix: string[][],
  sourceFile: string,
  blocks: Map<string, BlockRecord>,
  boundaries: BoundaryRecord[],
  idCounter: { n: number }
): { kind: 'listing' | 'boundary' | 'none'; count: number } {
  const listHeaderIdx = matrix.findIndex((r, i) => i < 20 && isListingHeader(r));
  const bndHeaderIdx = matrix.findIndex((r, i) => i < 20 && isBoundaryHeader(r));

  if (bndHeaderIdx >= 0) {
    const headers = matrix[bndHeaderIdx].map((h) => h.trim());
    const get = createMapper(headers);
    const hasLgd = headers.some((h) => /lgd\s*district|lgd\s*town/i.test(h));
    let count = 0;
    for (const r of matrix.slice(bndHeaderIdx + 1)) {
      if (r.length < 4 || !r.some((x) => x.trim())) continue;
      const prof = get(r, 'prof');
      const iv = get(r, 'iv');
      const ward = get(r, 'ward');
      const block = get(r, 'block');
      const rec: BoundaryRecord = {
        key: blockKey(iv, ward, block),
        lvl: boundaryLevel(prof, block),
        iv,
        ward,
        block,
        town: get(r, 'town'),
        townc: get(r, 'townc'),
        state: get(r, 'state'),
        statec: get(r, 'statec'),
        dist: get(r, 'dist'),
        distc: get(r, 'distc'),
        user: get(r, 'user'),
        obs: get(r, 'obs'),
        mob: get(r, 'mob'),
        prof,
        N: get(r, 'N'),
        E: get(r, 'E'),
        S: get(r, 'S'),
        W: get(r, 'W'),
        type: [get(r, 't1'), get(r, 't2')].filter((x) => x && x !== '0'),
        aux: [get(r, 'a1'), get(r, 'a2'), get(r, 'a3'), get(r, 'a4'), get(r, 'a5')].filter(
          (x) => x && x !== '0' && x !== '-'
        ),
        other: get(r, 'other'),
        time: fixTimeFormat(get(r, 'time')),
        status: get(r, 'status'),
        rec: get(r, 'rec'),
        dups: 0,
        lgdD: hasLgd ? get(r, 'lgdD') : null,
        lgdT: hasLgd ? get(r, 'lgdT') : null,
        sourceFile,
      };
      boundaries.push(rec);
      count++;
    }
    return { kind: 'boundary', count };
  }

  if (listHeaderIdx >= 0) {
    const headers = matrix[listHeaderIdx].map((h) => h.trim());
    const get = createMapper(headers);
    const hasHq = headers.some((h) => /nameofthestructure/i.test(h));
    let count = 0;

    for (const r of matrix.slice(listHeaderIdx + 1)) {
      if (r.length < 3 || !r.some((x) => x.trim())) continue;
      const iv = get(r, 'iv');
      const ward = get(r, 'ward');
      const block = get(r, 'block');
      const townc = get(r, 'townc');
      const town = get(r, 'town');
      const baseKey = iv || ward || block ? blockKey(iv, ward, block) : 'single';
      const key = hasHq && (townc || town) ? `${normKey(townc || town)}|${baseKey}` : baseKey;

      let b = blocks.get(key);
      if (!b) {
        b = {
          key,
          iv,
          ward,
          block,
          town,
          townc,
          state: get(r, 'state'),
          statec: get(r, 'statec'),
          dist: get(r, 'dist'),
          distc: get(r, 'distc'),
          user: get(r, 'user'),
          obs: get(r, 'obs'),
          status: get(r, 'status'),
          why: '',
          files: [],
          rows: [],
          bnd: null,
          polygon: null,
        };
        blocks.set(key, b);
      } else {
        if (!b.town && town) b.town = town;
        if (!b.townc && townc) b.townc = townc;
        if (!b.obs && get(r, 'obs')) b.obs = get(r, 'obs');
        if (!b.user && get(r, 'user')) b.user = get(r, 'user');
        if (!b.status && get(r, 'status')) b.status = get(r, 'status');
      }
      if (!b.files.includes(sourceFile)) b.files.push(sourceFile);

      const row: ListingRow = {
        _id: `r_${++idCounter.n}`,
        house: placeholderBlank(get(r, 'house')),
        struct: placeholderBlank(get(r, 'struct')),
        owner: placeholderBlank(get(r, 'owner')),
        hhd: get(r, 'hhd').trim(),
        lm: placeholderBlank(get(r, 'lm')),
        corner: normalizeCorner(placeholderBlank(get(r, 'corner'))),
        other: placeholderBlank(get(r, 'other')),
        time: fixTimeFormat(get(r, 'time')),
        rec: get(r, 'rec'),
        sourceFile,
      };
      b.rows.push(row);
      count++;
    }
    return { kind: 'listing', count };
  }

  return { kind: 'none', count: 0 };
}

/* ---------- Binary Shapefile (SHP/DBF) parser ---------- */

function signedArea(ring: [number, number][]): number {
  let s = 0;
  for (let k = 0; k < ring.length - 1; k++) {
    s += ring[k][0] * ring[k + 1][1] - ring[k + 1][0] * ring[k][1];
  }
  return s / 2;
}

function pointInRing(pt: [number, number], ring: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const cond =
      ring[i][1] > pt[1] !== ring[j][1] > pt[1] &&
      pt[0] < ((ring[j][0] - ring[i][0]) * (pt[1] - ring[i][1])) / (ring[j][1] - ring[i][1]) + ring[i][0];
    if (cond) inside = !inside;
  }
  return inside;
}

function ringsToGeometry(rings: [number, number][][]): GeoGeometry | null {
  const valid = rings.filter((r) => r.length >= 4);
  if (!valid.length) return null;
  const outer: [number, number][][] = [];
  const holes: [number, number][][] = [];
  for (const r of valid) {
    (signedArea(r) <= 0 ? outer : holes).push(r);
  }
  if (!outer.length) {
    outer.push(...valid);
    holes.length = 0;
  }
  const polys: GeoPolygon[] = outer.map((r) => [r.slice().reverse()]);
  for (const h of holes) {
    const target = polys.find((p) => pointInRing(h[0], p[0])) || polys[0];
    target.push(h.slice().reverse());
  }
  return polys.length === 1
    ? { type: 'Polygon', coordinates: polys[0] }
    : { type: 'MultiPolygon', coordinates: polys };
}

function parseSHP(buf: ArrayBuffer): (GeoGeometry | null)[] {
  const v = new DataView(buf);
  const out: (GeoGeometry | null)[] = [];
  const lenTotal = buf.byteLength;
  let offset = 100;

  while (offset + 12 <= lenTotal) {
    const recLen = v.getInt32(offset + 4, false) * 2;
    const c = offset + 8;
    if (c + 4 > lenTotal) break;
    const shapeType = v.getInt32(c, true);
    if (shapeType === 5 || shapeType === 15 || shapeType === 25) {
      const numParts = v.getInt32(c + 36, true);
      const numPoints = v.getInt32(c + 40, true);
      const parts: number[] = [];
      for (let i = 0; i < numParts; i++) parts.push(v.getInt32(c + 44 + 4 * i, true));
      const p0 = c + 44 + 4 * numParts;
      const rings: [number, number][][] = [];
      for (let i = 0; i < numParts; i++) {
        const start = parts[i];
        const end = i + 1 < numParts ? parts[i + 1] : numPoints;
        const ring: [number, number][] = [];
        for (let k = start; k < end; k++) {
          ring.push([v.getFloat64(p0 + 16 * k, true), v.getFloat64(p0 + 16 * k + 8, true)]);
        }
        rings.push(ring);
      }
      out.push(ringsToGeometry(rings));
    } else {
      out.push(null);
    }
    offset = c + recLen;
  }
  return out;
}

function parseDBF(buf: ArrayBuffer): { fields: string[]; rows: (Record<string, string> | null)[] } {
  const v = new DataView(buf);
  const u = new Uint8Array(buf);
  const numRecords = v.getUint32(4, true);
  const headerLen = v.getUint16(8, true);
  const recLen = v.getUint16(10, true);
  const fieldDefs: { name: string; len: number }[] = [];

  for (let o = 32; o < headerLen && u[o] !== 0x0d; o += 32) {
    let name = '';
    for (let i = 0; i < 11 && u[o + i]; i++) name += String.fromCharCode(u[o + i]);
    fieldDefs.push({ name, len: u[o + 16] });
  }

  const decoder = new TextDecoder('utf-8');
  const rows: (Record<string, string> | null)[] = [];
  for (let r = 0; r < numRecords; r++) {
    const base = headerLen + r * recLen;
    if (base >= u.length) break;
    if (u[base] === 0x2a) {
      rows.push(null);
      continue;
    }
    let pos = base + 1;
    const obj: Record<string, string> = {};
    for (const f of fieldDefs) {
      obj[f.name] = decoder.decode(u.subarray(pos, pos + f.len)).trim();
      pos += f.len;
    }
    rows.push(obj);
  }
  return { fields: fieldDefs.map((f) => f.name), rows };
}

function pickField(fields: string[], re: RegExp): string {
  return fields.find((f) => re.test(f)) || '';
}

function detectLayerLevel(name: string, fields: string[]): 'town' | 'iv' | 'ward' | 'block' {
  const n = name.toLowerCase();
  if (/block/.test(n)) return 'block';
  if (/ward/.test(n)) return 'ward';
  if (/(^|[^a-z])iv|unit/.test(n)) return 'iv';
  if (/town/.test(n)) return 'town';
  if (pickField(fields, /^b(lock)?([_ ]?(no|num|number))?$/i)) return 'block';
  if (pickField(fields, /^w(ard)?([_ ]?(no|num|number))?$/i)) return 'ward';
  if (pickField(fields, /^iv/i)) return 'iv';
  return 'town';
}

/* ---------- KML Parser ---------- */

function parseCoordList(text: string): [number, number][] {
  return text
    .trim()
    .split(/\s+/)
    .map((tok) => tok.split(',').map(Number))
    .filter((p) => p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]))
    .map((p) => [p[0], p[1]] as [number, number]);
}

function extractIdFromText(text: string): { ward: string; iv: string; block: string } {
  const w = text.match(/\bward[_\s-]*0*(\d+)/i)?.[1] || '';
  const iv = text.match(/\biv[_\s-]*(?:unit[_\s-]*)?0*(\d+)/i)?.[1] || '';
  const b = text.match(/\bblock[_\s-]*0*(\d+)/i)?.[1] || '';
  return { ward: w, iv, block: b };
}

function parseKmlText(text: string, sourceName: string): MatchedPolygon[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(text, 'application/xml');
  if (doc.querySelector('parsererror')) return [];
  const results: MatchedPolygon[] = [];
  let idx = 0;

  const placemarks = Array.from(doc.querySelectorAll('Placemark'));
  for (const pm of placemarks) {
    const polyEls = Array.from(pm.querySelectorAll('Polygon'));
    if (!polyEls.length) continue;

    const polys: GeoPolygon[] = [];
    for (const polyEl of polyEls) {
      const outerEl = polyEl.querySelector('outerBoundaryIs LinearRing coordinates');
      if (!outerEl?.textContent) continue;
      const outer = parseCoordList(outerEl.textContent);
      if (outer.length < 3) continue;
      const holes: [number, number][][] = [];
      for (const innerEl of Array.from(
        polyEl.querySelectorAll('innerBoundaryIs LinearRing coordinates')
      )) {
        if (!innerEl.textContent) continue;
        const ring = parseCoordList(innerEl.textContent);
        if (ring.length >= 3) holes.push(ring);
      }
      polys.push([outer, ...holes]);
    }
    if (!polys.length) continue;

    const geometry: GeoGeometry =
      polys.length === 1
        ? { type: 'Polygon', coordinates: polys[0] }
        : { type: 'MultiPolygon', coordinates: polys };

    const attrs: Record<string, string> = {};
    for (const d of Array.from(pm.querySelectorAll('ExtendedData Data, ExtendedData SimpleData'))) {
      const key = d.getAttribute('name') || '';
      const val = (d.querySelector('value')?.textContent ?? d.textContent ?? '').trim();
      if (key) attrs[key] = val;
    }

    const name = pm.querySelector('name')?.textContent?.trim() || sourceName;
    const desc = pm.querySelector('description')?.textContent || '';
    const folderNames: string[] = [];
    let p: Element | null = pm.parentElement;
    while (p) {
      if (p.tagName === 'Folder') {
        const fn = p.querySelector(':scope > name')?.textContent?.trim();
        if (fn) folderNames.unshift(fn);
      }
      p = p.parentElement;
    }

    const getAttr = (re: RegExp) => {
      const k = Object.keys(attrs).find((x) => re.test(x));
      return k ? attrs[k] : '';
    };

    const fromName = extractIdFromText(name);
    const fromFolder = extractIdFromText(folderNames.join(' / '));
    const fromPath = extractIdFromText(sourceName);
    const fromDesc = extractIdFromText(desc.replace(/<[^>]+>/g, ' '));

    const ward = normKey(getAttr(/^ward$/i) || fromDesc.ward || fromName.ward || fromFolder.ward || fromPath.ward);
    const iv = normKey(getAttr(/^iv/i) || fromDesc.iv || fromName.iv || fromFolder.iv || fromPath.iv);
    const block = normKey(getAttr(/^block/i) || fromDesc.block || fromName.block || fromFolder.block || fromPath.block);
    const town = getAttr(/^town/i);

    const { areaSqm, perimeterM } = computeGeometryMetrics(geometry);
    results.push({
      id: `kml_${sourceName}_${++idx}`,
      source: 'kml',
      sourceName,
      name,
      iv,
      ward,
      block,
      town,
      geometry,
      areaSqm,
      perimeterM,
      attributes: attrs,
      matchMethod: 'unmatched',
    });
  }

  return results;
}

/* ---------- Main File Ingestion Entry Point ---------- */

interface VirtualFile {
  path: string;
  name: string;
  size: number;
  readText: () => Promise<string>;
  readBuffer: () => Promise<ArrayBuffer>;
}

async function flattenFiles(inputFiles: File[]): Promise<VirtualFile[]> {
  const out: VirtualFile[] = [];
  for (const f of inputFiles) {
    const lower = f.name.toLowerCase();
    const path = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
    if (lower.endsWith('.zip') || lower.endsWith('.kmz')) {
      try {
        const zip = await JSZip.loadAsync(await f.arrayBuffer());
        for (const [entryPath, entry] of Object.entries(zip.files)) {
          if (entry.dir || entryPath.startsWith('__MACOSX/')) continue;
          const entryName = entryPath.split('/').pop() || entryPath;
          out.push({
            path: `${path}/${entryPath}`,
            name: entryName,
            size: (entry as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize ?? 0,
            readText: () => entry.async('text'),
            readBuffer: () => entry.async('arraybuffer'),
          });
        }
      } catch {
        out.push({
          path,
          name: f.name,
          size: f.size,
          readText: () => f.text(),
          readBuffer: () => f.arrayBuffer(),
        });
      }
    } else {
      out.push({
        path,
        name: f.name,
        size: f.size,
        readText: () => f.text(),
        readBuffer: () => f.arrayBuffer(),
      });
    }
  }
  return out;
}

function getExt(name: string): string {
  return (name.split('.').pop() || '').toLowerCase();
}

export async function ingestReceivedFiles(inputFiles: File[]): Promise<SessionData> {
  const virtuals = await flattenFiles(inputFiles);
  const receivedFiles: ReceivedFileSummary[] = [];
  const blockMap = new Map<string, BlockRecord>();
  const boundaries: BoundaryRecord[] = [];
  const shpGroups = new Map<
    string,
    { base: string; shp?: VirtualFile; dbf?: VirtualFile; prj?: VirtualFile }
  >();
  const kmlPolygons: MatchedPolygon[] = [];
  const idCounter = { n: 0 };

  // Prefer Portal Data folder over Schedules folder if both exist
  const tabularFiles = virtuals.filter((v) =>
    ['csv', 'tsv', 'txt', 'xls', 'xlsx', 'html', 'htm'].includes(getExt(v.name))
  );
  const hasPortalFolder = tabularFiles.some((v) => /(^|\/)portal[ _-]*data\//i.test(v.path));

  for (const vf of virtuals) {
    const ext = getExt(vf.name);

    if (['shp', 'dbf', 'prj'].includes(ext)) {
      const base = vf.path.replace(/\.[^.]+$/, '');
      const grp = shpGroups.get(base) || { base: vf.name.replace(/\.[^.]+$/, '') };
      if (ext === 'shp') grp.shp = vf;
      if (ext === 'dbf') grp.dbf = vf;
      if (ext === 'prj') grp.prj = vf;
      shpGroups.set(base, grp);
      continue;
    }

    if (['shx', 'cpg', 'qpj', 'qix'].includes(ext)) {
      receivedFiles.push({
        name: vf.name,
        size: vf.size,
        category: 'gis',
        status: 'loaded',
        detail: `GIS companion file (.${ext})`,
        recordCount: 0,
      });
      continue;
    }

    if (['qgs', 'qgz'].includes(ext)) {
      receivedFiles.push({
        name: vf.name,
        size: vf.size,
        category: 'qgis',
        status: 'loaded',
        detail: 'QGIS project file detected',
        recordCount: 0,
      });
      continue;
    }

    if (ext === 'kml') {
      try {
        const text = await vf.readText();
        const polys = parseKmlText(text, vf.path);
        kmlPolygons.push(...polys);
        receivedFiles.push({
          name: vf.name,
          size: vf.size,
          category: 'kml',
          status: polys.length ? 'loaded' : 'warning',
          detail: polys.length ? `${polys.length} polygon(s) loaded` : 'No polygons found in KML',
          recordCount: polys.length,
        });
      } catch {
        receivedFiles.push({
          name: vf.name,
          size: vf.size,
          category: 'kml',
          status: 'warning',
          detail: 'Could not read KML file',
          recordCount: 0,
        });
      }
      continue;
    }

    if (['csv', 'tsv', 'txt', 'xls', 'xlsx', 'html', 'htm'].includes(ext)) {
      const isScheduleCopy = /(^|\/)schedules?([ _-][^/]*)?\//i.test(vf.path);
      if (isScheduleCopy && hasPortalFolder) {
        receivedFiles.push({
          name: vf.name,
          size: vf.size,
          category: 'other',
          status: 'ignored',
          detail: 'Skipped copy inside Schedules folder (Portal Data used)',
          recordCount: 0,
        });
        continue;
      }

      try {
        let matrix: string[][] = [];
        if (ext === 'xls' || ext === 'xlsx') {
          const buf = await vf.readBuffer();
          const wb = XLSX.read(buf, { type: 'array' });
          const sheet = wb.Sheets[wb.SheetNames[0]];
          matrix = XLSX.utils
            .sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' })
            .map((r) => r.map((c) => String(c ?? '').trim()));
        } else {
          const text = await vf.readText();
          if (/<table/i.test(text)) {
            matrix = parseHtmlTableRows(text);
          } else {
            matrix = parseCsvRows(text);
          }
        }

        const res = parseTabularMatrix(matrix, vf.name, blockMap, boundaries, idCounter);
        if (res.kind === 'listing') {
          receivedFiles.push({
            name: vf.name,
            size: vf.size,
            category: 'listing',
            status: 'loaded',
            detail: `${res.count.toLocaleString()} listing row(s) loaded`,
            recordCount: res.count,
          });
        } else if (res.kind === 'boundary') {
          receivedFiles.push({
            name: vf.name,
            size: vf.size,
            category: 'boundary',
            status: 'loaded',
            detail: `${res.count.toLocaleString()} boundary record(s) loaded`,
            recordCount: res.count,
          });
        } else {
          receivedFiles.push({
            name: vf.name,
            size: vf.size,
            category: 'other',
            status: 'ignored',
            detail: 'Unrecognized table columns',
            recordCount: 0,
          });
        }
      } catch (err) {
        receivedFiles.push({
          name: vf.name,
          size: vf.size,
          category: 'other',
          status: 'warning',
          detail: err instanceof Error ? err.message : 'Failed to parse file',
          recordCount: 0,
        });
      }
      continue;
    }

    receivedFiles.push({
      name: vf.name,
      size: vf.size,
      category: 'other',
      status: 'ignored',
      detail: `Unsupported extension (.${ext || 'none'})`,
      recordCount: 0,
    });
  }

  // Parse GIS shapefile groups
  const gisLayers: GisLayer[] = [];
  const gisPolygons: MatchedPolygon[] = [];
  const ord: GisLayer['level'][] = ['town', 'iv', 'ward', 'block'];

  for (const grp of shpGroups.values()) {
    if (!grp.shp || !grp.dbf) {
      receivedFiles.push({
        name: grp.base,
        size: (grp.shp?.size || 0) + (grp.dbf?.size || 0),
        category: 'gis',
        status: 'warning',
        detail: 'Missing paired .shp or .dbf file',
        recordCount: 0,
      });
      continue;
    }
    try {
      const [shpBuf, dbfBuf, prjText] = await Promise.all([
        grp.shp.readBuffer(),
        grp.dbf.readBuffer(),
        grp.prj ? grp.prj.readText() : Promise.resolve(''),
      ]);
      const geoms = parseSHP(shpBuf);
      const dbf = parseDBF(dbfBuf);
      const fieldMap = {
        b: pickField(dbf.fields, /^b(lock)?([_ ]?(no|num|number))?$/i),
        w: pickField(dbf.fields, /^w(ard)?([_ ]?(no|num|number))?$/i),
        iv: pickField(dbf.fields, /^iv/i),
        rec: pickField(dbf.fields, /rec/i),
        town: pickField(dbf.fields, /^town/i),
      };
      const level = detectLayerLevel(grp.base, dbf.fields);
      const projected = /PROJCS/i.test(prjText);
      const crsNote = prjText
        ? projected
          ? 'Projected CRS detected (re-save in EPSG:4326 for KML)'
          : 'Geographic WGS84 (EPSG:4326)'
        : 'No .prj file (assuming WGS84 if lon/lat)';

      const features: GisFeature[] = [];
      geoms.forEach((geometry, index) => {
        const attributes = dbf.rows[index];
        if (!attributes) return;
        features.push({ index, geometry, attributes });
      });

      const layer: GisLayer = {
        name: grp.base,
        level,
        fields: dbf.fields,
        fieldMap,
        projected,
        crsNote,
        features,
      };
      gisLayers.push(layer);

      if (level === 'block' && !projected) {
        features.forEach((f, idx) => {
          if (!f.geometry) return;
          const bVal = normKey(fieldMap.b ? f.attributes[fieldMap.b] : '');
          const wVal = normKey(fieldMap.w ? f.attributes[fieldMap.w] : '');
          const ivVal = normKey(fieldMap.iv ? f.attributes[fieldMap.iv] : '');
          const townVal = fieldMap.town ? f.attributes[fieldMap.town] : '';
          const { areaSqm, perimeterM } = computeGeometryMetrics(f.geometry);
          // Validate lon/lat bounds are sane WGS84 coordinates
          const firstPt =
            f.geometry.type === 'Polygon'
              ? f.geometry.coordinates[0]?.[0]
              : f.geometry.coordinates[0]?.[0]?.[0];
          if (!firstPt || Math.abs(firstPt[0]) > 180 || Math.abs(firstPt[1]) > 90) return;

          gisPolygons.push({
            id: `gis_${grp.base}_${idx}`,
            source: 'gis',
            sourceName: grp.base,
            name: `Ward ${wVal} IV ${ivVal} Block ${bVal}`,
            iv: ivVal,
            ward: wVal,
            block: bVal,
            town: townVal,
            geometry: f.geometry,
            areaSqm,
            perimeterM,
            attributes: f.attributes,
            matchMethod: 'unmatched',
          });
        });
      }

      receivedFiles.push({
        name: `${grp.base}.shp + .dbf`,
        size: grp.shp.size + grp.dbf.size,
        category: 'gis',
        status: projected ? 'warning' : 'loaded',
        detail: `${features.length} feature(s) as ${level} layer · ${crsNote}`,
        recordCount: features.length,
      });
    } catch (err) {
      receivedFiles.push({
        name: grp.base,
        size: grp.shp.size + grp.dbf.size,
        category: 'gis',
        status: 'warning',
        detail: err instanceof Error ? err.message : 'Could not parse shapefile',
        recordCount: 0,
      });
    }
  }

  gisLayers.sort((a, b) => ord.indexOf(a.level) - ord.indexOf(b.level));

  // Attach latest block boundary records to blocks
  const bestBoundary = new Map<string, BoundaryRecord>();
  for (const r of boundaries) {
    if (r.lvl !== 'block') continue;
    const prev = bestBoundary.get(r.key);
    if (!prev || r.time >= prev.time) {
      r.dups = prev ? prev.dups + 1 : 0;
      bestBoundary.set(r.key, r);
    } else {
      prev.dups++;
    }
  }

  const blocks = [...blockMap.values()].sort((a, b) => {
    const c1 = a.town.localeCompare(b.town);
    if (c1 !== 0) return c1;
    const c2 = a.iv.localeCompare(b.iv, undefined, { numeric: true });
    if (c2 !== 0) return c2;
    const c3 = a.ward.localeCompare(b.ward, undefined, { numeric: true });
    if (c3 !== 0) return c3;
    return a.block.localeCompare(b.block, undefined, { numeric: true });
  });

  for (const b of blocks) {
    b.bnd = bestBoundary.get(blockKey(b.iv, b.ward, b.block)) || null;
  }

  // Match polygons (prefer QGIS block_boundary, fallback to KML)
  const allPolygons = [...gisPolygons, ...kmlPolygons];
  const blockByExact = new Map<string, BlockRecord>();
  const blockByWardBlock = new Map<string, BlockRecord[]>();
  for (const b of blocks) {
    blockByExact.set(blockKey(b.iv, b.ward, b.block), b);
    const wbKey = `${normKey(b.ward)}|${normKey(b.block)}`;
    const list = blockByWardBlock.get(wbKey) || [];
    list.push(b);
    blockByWardBlock.set(wbKey, list);
  }

  const unmatchedPolygons: MatchedPolygon[] = [];
  for (const poly of allPolygons) {
    const exactKey = blockKey(poly.iv, poly.ward, poly.block);
    const exactMatch = blockByExact.get(exactKey);
    if (exactMatch && !exactMatch.polygon) {
      poly.matchMethod = 'exact';
      exactMatch.polygon = poly;
      continue;
    }
    if (poly.ward && poly.block && !poly.iv) {
      const wbList = blockByWardBlock.get(`${normKey(poly.ward)}|${normKey(poly.block)}`) || [];
      if (wbList.length === 1 && !wbList[0].polygon) {
        poly.matchMethod = 'ward-block';
        wbList[0].polygon = poly;
        continue;
      }
    }
    if (!exactMatch || exactMatch.polygon !== poly) {
      poly.matchMethod = 'unmatched';
      unmatchedPolygons.push(poly);
    }
  }

  return {
    receivedFiles,
    blocks,
    boundaries,
    gisLayers,
    unmatchedPolygons,
    loadedAt: new Date().toISOString(),
  };
}
