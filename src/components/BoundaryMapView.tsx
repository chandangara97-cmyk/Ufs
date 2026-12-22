import { useMemo, useState } from 'react';
import { Download, Search, ZoomIn, ZoomOut, RotateCcw, MapPin } from 'lucide-react';
import {
  blockKmlFilename,
  buildSingleBlockKml,
  formatArea,
  formatDistance,
  getGeometryBounds,
} from '../engine/kml';
import { triggerDownload } from '../engine/outputs';
import type { BlockRecord, BlockScrutiny, GeoPolygon } from '../engine/types';

interface BoundaryMapViewProps {
  blocks: BlockRecord[];
  scrutinyMap: Map<string, BlockScrutiny>;
  selectedBlockKey: string | null;
  onSelectBlock: (key: string) => void;
}

export function BoundaryMapView({
  blocks,
  scrutinyMap,
  selectedBlockKey,
  onSelectBlock,
}: BoundaryMapViewProps) {
  const [query, setQuery] = useState('');
  const [zoom, setZoom] = useState(1);
  const [hoveredCoord, setHoveredCoord] = useState<[number, number] | null>(null);

  const matchedBlocks = useMemo(() => blocks.filter((b) => b.polygon), [blocks]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return matchedBlocks;
    return matchedBlocks.filter((b) =>
      `${b.town} ward ${b.ward} iv ${b.iv} block ${b.block} ${b.obs}`.toLowerCase().includes(q)
    );
  }, [matchedBlocks, query]);

  const activeBlock =
    matchedBlocks.find((b) => b.key === selectedBlockKey) || matchedBlocks[0] || null;
  const activeScrutiny = activeBlock ? scrutinyMap.get(activeBlock.key) : undefined;

  const projection = useMemo(() => {
    if (!activeBlock?.polygon) return null;
    const { geometry } = activeBlock.polygon;
    const bounds = getGeometryBounds(geometry);
    const width = 640;
    const height = 460;
    const pad = 42;
    const lonSpan = Math.max(bounds.maxLon - bounds.minLon, 1e-6);
    const latSpan = Math.max(bounds.maxLat - bounds.minLat, 1e-6);
    const midLat = ((bounds.minLat + bounds.maxLat) / 2) * (Math.PI / 180);
    const cosLat = Math.max(0.1, Math.cos(midLat));
    const scaleX = (width - pad * 2) / (lonSpan * cosLat);
    const scaleY = (height - pad * 2) / latSpan;
    const scale = Math.min(scaleX, scaleY) * zoom;
    const cx = (bounds.minLon + bounds.maxLon) / 2;
    const cy = (bounds.minLat + bounds.maxLat) / 2;

    const project = ([lon, lat]: [number, number]): [number, number] => [
      width / 2 + (lon - cx) * cosLat * scale,
      height / 2 - (lat - cy) * scale,
    ];

    const polys: GeoPolygon[] =
      geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;

    const paths = polys.map((poly) =>
      poly
        .map(
          (ring) =>
            'M ' +
            ring
              .map(project)
              .map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`)
              .join(' L ') +
            ' Z'
        )
        .join(' ')
    );

    const vertices: { pt: [number, number]; x: number; y: number }[] = [];
    for (const poly of polys) {
      for (const pt of poly[0].slice(0, 60)) {
        const [x, y] = project(pt);
        vertices.push({ pt, x, y });
      }
    }

    return { width, height, paths, vertices, bounds };
  }, [activeBlock, zoom]);

  const handleDownloadKml = () => {
    if (!activeBlock) return;
    const kml = buildSingleBlockKml(
      activeBlock,
      activeScrutiny?.totalHouseholds ?? 0,
      activeScrutiny?.errCount ?? 0
    );
    triggerDownload(
      new Blob([kml], { type: 'application/vnd.google-earth.kml+xml;charset=utf-8' }),
      blockKmlFilename(activeBlock)
    );
  };

  if (!matchedBlocks.length) {
    return (
      <div className="mx-auto max-w-2xl px-6 py-20 text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-lg bg-canvas text-ink-muted border border-line">
          <MapPin className="h-6 w-6" aria-hidden="true" />
        </div>
        <h2 className="text-xl font-semibold text-ink">No matched block boundaries yet</h2>
        <p className="mt-2 text-sm text-ink-secondary">
          Upload a WGS84 <span className="font-mono">block_boundary</span> shapefile (.shp + .dbf +
          .prj) or KML/KMZ files matching your Ward, IV, and Block numbers to inspect polygons offline
          and export individual KMLs.
        </p>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col lg:flex-row">
      {/* Block selector sidebar */}
      <div className="flex w-full shrink-0 flex-col border-b border-line bg-surface lg:w-80 lg:border-b-0 lg:border-r">
        <div className="border-b border-line p-4">
          <h2 className="text-sm font-semibold text-ink">
            Matched boundaries ({matchedBlocks.length})
          </h2>
          <div className="relative mt-3">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
              aria-hidden="true"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search ward, IV, or block…"
              className="h-9 w-full rounded-lg border border-line bg-canvas pl-9 pr-3 text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:bg-surface focus:outline-none"
            />
          </div>
        </div>
        <div className="max-h-60 divide-y divide-line overflow-y-auto lg:max-h-none lg:flex-1">
          {filtered.map((b) => {
            const s = scrutinyMap.get(b.key);
            const active = activeBlock?.key === b.key;
            return (
              <button
                key={b.key}
                type="button"
                onClick={() => {
                  onSelectBlock(b.key);
                  setZoom(1);
                  setHoveredCoord(null);
                }}
                className={`flex w-full items-center justify-between gap-2 px-4 py-3 text-left transition-colors ${
                  active ? 'bg-accent-soft' : 'hover:bg-canvas'
                }`}
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-ink">
                    Ward {b.ward} · IV {b.iv} · Block {b.block}
                  </p>
                  <p className="truncate text-xs text-ink-muted">
                    {b.polygon ? formatArea(b.polygon.areaSqm) : '—'} ·{' '}
                    {b.polygon?.source.toUpperCase()}
                  </p>
                </div>
                {s && s.errCount > 0 ? (
                  <span className="shrink-0 font-mono text-xs font-medium tabular-nums text-err">
                    {s.errCount} err
                  </span>
                ) : (
                  <span className="shrink-0 text-xs font-medium text-ok">Clean</span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Viewer */}
      {activeBlock && activeBlock.polygon && projection && (
        <div className="flex min-w-0 flex-1 flex-col overflow-y-auto p-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-4">
            <div>
              <h1 className="text-xl font-bold text-ink">
                Ward {activeBlock.ward} · IV {activeBlock.iv} · Block {activeBlock.block}
              </h1>
              <p className="mt-1 text-sm text-ink-secondary">
                {activeBlock.town || 'Unknown town'} · {activeBlock.obs || 'Unassigned observer'} ·
                Matched via {activeBlock.polygon.matchMethod === 'exact' ? 'Ward + IV + Block' : 'Unique Ward + Block'}
              </p>
            </div>
            <button
              type="button"
              onClick={handleDownloadKml}
              className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-lg bg-accent px-4 text-sm font-medium text-white transition-colors hover:bg-accent-hover"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Download Block KML
            </button>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div>
              <p className="text-xs text-ink-muted">Area</p>
              <p className="mt-0.5 font-mono text-base font-semibold tabular-nums text-ink">
                {formatArea(activeBlock.polygon.areaSqm)}
              </p>
            </div>
            <div>
              <p className="text-xs text-ink-muted">Perimeter</p>
              <p className="mt-0.5 font-mono text-base font-semibold tabular-nums text-ink">
                {formatDistance(activeBlock.polygon.perimeterM)}
              </p>
            </div>
            <div>
              <p className="text-xs text-ink-muted">Structures / Households</p>
              <p className="mt-0.5 font-mono text-base font-semibold tabular-nums text-ink">
                {activeBlock.rows.length} / {activeScrutiny?.totalHouseholds ?? 0}
              </p>
            </div>
            <div>
              <p className="text-xs text-ink-muted">Remaining Errors</p>
              <p
                className={`mt-0.5 font-mono text-base font-semibold tabular-nums ${
                  (activeScrutiny?.errCount ?? 0) > 0 ? 'text-err' : 'text-ok'
                }`}
              >
                {activeScrutiny?.errCount ?? 0}
              </p>
            </div>
          </div>

          <div className="mt-5 overflow-hidden rounded-xl border border-line bg-surface">
            <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
              <span className="font-mono text-xs text-ink-muted tabular-nums">
                {hoveredCoord
                  ? `${hoveredCoord[1].toFixed(6)}° N, ${hoveredCoord[0].toFixed(6)}° E`
                  : 'Hover a corner vertex to read WGS84 coordinates'}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.25).toFixed(2)))}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md text-ink-secondary hover:bg-canvas"
                  aria-label="Zoom out"
                >
                  <ZoomOut className="h-4 w-4" />
                </button>
                <span className="min-w-[44px] text-center font-mono text-xs tabular-nums text-ink-secondary">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(3, +(z + 0.25).toFixed(2)))}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md text-ink-secondary hover:bg-canvas"
                  aria-label="Zoom in"
                >
                  <ZoomIn className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoom(1)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md text-ink-secondary hover:bg-canvas"
                  aria-label="Reset zoom"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            <div className="flex items-center justify-center bg-canvas p-4">
              <svg
                viewBox={`0 0 ${projection.width} ${projection.height}`}
                className="h-[420px] w-full max-w-[680px]"
                role="img"
                aria-label={`Boundary polygon for Ward ${activeBlock.ward} IV ${activeBlock.iv} Block ${activeBlock.block}`}
              >
                {projection.paths.map((d, i) => (
                  <path
                    key={i}
                    d={d}
                    fillRule="evenodd"
                    fill={(activeScrutiny?.errCount ?? 0) > 0 ? 'rgba(220,38,38,0.12)' : 'rgba(15,118,110,0.14)'}
                    stroke={(activeScrutiny?.errCount ?? 0) > 0 ? '#DC2626' : '#0F766E'}
                    strokeWidth={2}
                  />
                ))}
                {projection.vertices.map((v, idx) => (
                  <circle
                    key={idx}
                    cx={v.x}
                    cy={v.y}
                    r={4}
                    fill="#FFFFFF"
                    stroke="#0F172A"
                    strokeWidth={1.5}
                    className="cursor-crosshair"
                    onMouseEnter={() => setHoveredCoord(v.pt)}
                    onMouseLeave={() => setHoveredCoord(null)}
                  />
                ))}
              </svg>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
