import JSZip from 'jszip';
import type { BlockRecord, GeoGeometry, GeoPolygon } from './types';

const EARTH_RADIUS_M = 6371008.8;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineMeters(a: [number, number], b: [number, number]): number {
  const dLat = toRad(b[1] - a[1]);
  const dLon = toRad(b[0] - a[0]);
  const lat1 = toRad(a[1]);
  const lat2 = toRad(b[1]);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

function ringAreaSqm(ring: [number, number][]): number {
  if (ring.length < 3) return 0;
  let total = 0;
  for (let i = 0; i < ring.length; i++) {
    const p1 = ring[i];
    const p2 = ring[(i + 1) % ring.length];
    total += toRad(p2[0] - p1[0]) * (2 + Math.sin(toRad(p1[1])) + Math.sin(toRad(p2[1])));
  }
  return Math.abs((total * EARTH_RADIUS_M * EARTH_RADIUS_M) / 2);
}

function ringPerimeterM(ring: [number, number][]): number {
  if (ring.length < 2) return 0;
  let sum = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    sum += haversineMeters(ring[i], ring[i + 1]);
  }
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    sum += haversineMeters(last, first);
  }
  return sum;
}

export function computeGeometryMetrics(geometry: GeoGeometry): {
  areaSqm: number;
  perimeterM: number;
} {
  const polys: GeoPolygon[] =
    geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  let areaSqm = 0;
  let perimeterM = 0;
  for (const poly of polys) {
    if (!poly.length) continue;
    areaSqm += ringAreaSqm(poly[0]);
    perimeterM += ringPerimeterM(poly[0]);
    for (let h = 1; h < poly.length; h++) {
      areaSqm = Math.max(0, areaSqm - ringAreaSqm(poly[h]));
    }
  }
  return { areaSqm, perimeterM };
}

export function getGeometryBounds(geometry: GeoGeometry): {
  minLon: number;
  maxLon: number;
  minLat: number;
  maxLat: number;
} {
  const polys: GeoPolygon[] =
    geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (const poly of polys) {
    for (const ring of poly) {
      for (const [lon, lat] of ring) {
        if (lon < minLon) minLon = lon;
        if (lon > maxLon) maxLon = lon;
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
      }
    }
  }
  return { minLon, maxLon, minLat, maxLat };
}

function escapeXml(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function ringToCoordText(ring: [number, number][]): string {
  const closed =
    ring.length > 0 &&
    (ring[0][0] !== ring[ring.length - 1][0] || ring[0][1] !== ring[ring.length - 1][1])
      ? [...ring, ring[0]]
      : ring;
  return closed.map(([lon, lat]) => `${lon.toFixed(6)},${lat.toFixed(6)},0`).join(' ');
}

function geometryToKml(geometry: GeoGeometry): string {
  const polys: GeoPolygon[] =
    geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  const parts = polys.map((poly) => {
    const outer = `<outerBoundaryIs><LinearRing><coordinates>${ringToCoordText(poly[0])}</coordinates></LinearRing></outerBoundaryIs>`;
    const inner = poly
      .slice(1)
      .map(
        (hole) =>
          `<innerBoundaryIs><LinearRing><coordinates>${ringToCoordText(hole)}</coordinates></LinearRing></innerBoundaryIs>`
      )
      .join('');
    return `<Polygon><tessellate>1</tessellate>${outer}${inner}</Polygon>`;
  });
  return parts.length === 1 ? parts[0] : `<MultiGeometry>${parts.join('')}</MultiGeometry>`;
}

function pad(v: string, len: number): string {
  const clean = String(v || '').replace(/[^\w-]/g, '').trim() || '0';
  return /^\d+$/.test(clean) ? clean.padStart(len, '0') : clean;
}

export function blockKmlFilename(block: BlockRecord): string {
  return `Ward${pad(block.ward, 2)}_IV${pad(block.iv, 2)}_Block${pad(block.block, 3)}.kml`;
}

export function buildBlockPlacemark(block: BlockRecord, households: number, errCount: number): string {
  if (!block.polygon) return '';
  const name = `Ward ${block.ward} IV ${block.iv} Block ${block.block}`;
  const attrs: [string, string][] = [
    ['Town', block.town],
    ['Ward', block.ward],
    ['IV', block.iv],
    ['Block', block.block],
    ['Observer', block.obs],
    ['Structures', String(block.rows.length)],
    ['Households', String(households)],
    ['Remaining_Errors', String(errCount)],
    ['Area_SqM', block.polygon.areaSqm.toFixed(1)],
    ['Perimeter_M', block.polygon.perimeterM.toFixed(1)],
    ['Match_Method', block.polygon.matchMethod],
  ];
  const extData = attrs
    .map(([k, v]) => `<Data name="${escapeXml(k)}"><value>${escapeXml(v)}</value></Data>`)
    .join('');
  const desc = [
    `Town: ${block.town || '-'}`,
    `Ward ${block.ward} · IV ${block.iv} · Block ${block.block}`,
    `Observer: ${block.obs || '-'}`,
    `Structures: ${block.rows.length} | Households: ${households}`,
    `Remaining errors: ${errCount}`,
  ].join('\n');

  const styleId = errCount > 0 ? 'ufslErr' : 'ufslOk';

  return `  <Placemark>
    <name>${escapeXml(name)}</name>
    <description>${escapeXml(desc)}</description>
    <styleUrl>#${styleId}</styleUrl>
    <ExtendedData>${extData}</ExtendedData>
    ${geometryToKml(block.polygon.geometry)}
  </Placemark>`;
}

const KML_STYLES = `  <Style id="ufslOk">
    <LineStyle><color>ff6e760f</color><width>2</width></LineStyle>
    <PolyStyle><color>336e760f</color></PolyStyle>
  </Style>
  <Style id="ufslErr">
    <LineStyle><color>ff2626dc</color><width>2.5</width></LineStyle>
    <PolyStyle><color>332626dc</color></PolyStyle>
  </Style>`;

export function buildSingleBlockKml(
  block: BlockRecord,
  households: number,
  errCount: number
): string {
  const name = `Ward ${block.ward} IV ${block.iv} Block ${block.block}`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
<Document>
  <name>${escapeXml(name)}</name>
${KML_STYLES}
${buildBlockPlacemark(block, households, errCount)}
</Document>
</kml>`;
}

export function buildAllBlocksKml(
  blocks: BlockRecord[],
  statsMap: Map<string, { households: number; errCount: number }>
): string {
  const matched = blocks.filter((b) => b.polygon);
  const byIv = new Map<string, Map<string, BlockRecord[]>>();
  for (const b of matched) {
    const ivKey = b.iv || 'Unassigned';
    const wardKey = b.ward || 'Unassigned';
    if (!byIv.has(ivKey)) byIv.set(ivKey, new Map());
    const wards = byIv.get(ivKey)!;
    if (!wards.has(wardKey)) wards.set(wardKey, []);
    wards.get(wardKey)!.push(b);
  }

  const folders: string[] = [];
  const ivKeys = [...byIv.keys()].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  for (const iv of ivKeys) {
    const wardMap = byIv.get(iv)!;
    const wardFolders: string[] = [];
    const wardKeys = [...wardMap.keys()].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    for (const ward of wardKeys) {
      const list = wardMap.get(ward)!.sort((a, b) =>
        a.block.localeCompare(b.block, undefined, { numeric: true })
      );
      const pms = list
        .map((b) => {
          const s = statsMap.get(b.key) || { households: 0, errCount: 0 };
          return buildBlockPlacemark(b, s.households, s.errCount);
        })
        .join('\n');
      wardFolders.push(`    <Folder><name>Ward ${escapeXml(ward)}</name>\n${pms}\n    </Folder>`);
    }
    folders.push(`  <Folder><name>IV ${escapeXml(iv)}</name>\n${wardFolders.join('\n')}\n  </Folder>`);
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
<Document>
  <name>UFSL Block Boundaries (${matched.length} matched)</name>
${KML_STYLES}
${folders.join('\n')}
</Document>
</kml>`;
}

export async function buildBlockKmlZip(
  blocks: BlockRecord[],
  statsMap: Map<string, { households: number; errCount: number }>
): Promise<Blob> {
  const zip = new JSZip();
  const matched = blocks.filter((b) => b.polygon);
  zip.file('All_blocks.kml', buildAllBlocksKml(matched, statsMap));
  for (const b of matched) {
    const s = statsMap.get(b.key) || { households: 0, errCount: 0 };
    const folder = `Blocks/IV_${pad(b.iv, 2)}`;
    zip.file(`${folder}/${blockKmlFilename(b)}`, buildSingleBlockKml(b, s.households, s.errCount));
  }
  return zip.generateAsync({ type: 'blob' });
}

export function formatArea(sqm: number): string {
  if (!Number.isFinite(sqm) || sqm <= 0) return '—';
  if (sqm >= 10_000) return `${(sqm / 10_000).toFixed(2)} ha`;
  return `${Math.round(sqm).toLocaleString()} m²`;
}

export function formatDistance(m: number): string {
  if (!Number.isFinite(m) || m <= 0) return '—';
  if (m >= 1000) return `${(m / 1000).toFixed(2)} km`;
  return `${Math.round(m).toLocaleString()} m`;
}
