import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Download,
  FileOutput,
  Map as MapIcon,
  Menu,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import { BoundaryMapView } from './components/BoundaryMapView';
import { OutputFilesView } from './components/OutputFilesView';
import { ReviewFixView } from './components/ReviewFixView';
import { UploadView } from './components/UploadView';
import {
  buildOutputFileCatalog,
  downloadAllOutputsZip,
} from './engine/outputs';
import { ingestReceivedFiles } from './engine/parsers';
import {
  applyAllFixes,
  applyIssueFix,
  scrutinizeAll,
  updateListingCell,
} from './engine/scrutiny';
import {
  DEFAULT_RULES,
  type BlockRecord,
  type ChangeLogEntry,
  type Issue,
  type ListingRow,
  type OutputFileKind,
  type SessionData,
} from './engine/types';

type NavTab = 'upload' | 'review' | 'outputs' | 'map';

function cloneBlocks(blocks: BlockRecord[]): BlockRecord[] {
  return blocks.map((b) => ({
    ...b,
    files: [...b.files],
    rows: b.rows.map((r) => ({ ...r })),
  }));
}

export default function App() {
  const [tab, setTab] = useState<NavTab>('upload');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [session, setSession] = useState<SessionData | null>(null);
  const [originalBlocks, setOriginalBlocks] = useState<BlockRecord[]>([]);
  const [blocks, setBlocks] = useState<BlockRecord[]>([]);
  const [changeLog, setChangeLog] = useState<ChangeLogEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [selectedBlockKey, setSelectedBlockKey] = useState<string | null>(null);
  const [selectedOutputId, setSelectedOutputId] = useState<OutputFileKind>('corrected_listing_csv');
  const [justCorrectedCount, setJustCorrectedCount] = useState<number | null>(null);
  const [downloadingAll, setDownloadingAll] = useState(false);

  const scrutinyMap = useMemo(() => scrutinizeAll(blocks, DEFAULT_RULES), [blocks]);

  const metrics = useMemo(() => {
    let totalErrors = 0;
    let totalWarnings = 0;
    let totalFixable = 0;
    let totalHouseholds = 0;
    scrutinyMap.forEach((s) => {
      totalErrors += s.errCount;
      totalWarnings += s.warnCount;
      totalFixable += s.fixableCount;
      totalHouseholds += s.totalHouseholds;
    });
    const matchedPolys = blocks.filter((b) => b.polygon).length;
    return { totalErrors, totalWarnings, totalFixable, totalHouseholds, matchedPolys };
  }, [blocks, scrutinyMap]);

  const { catalog: outputCatalog, tables: outputTables } = useMemo(
    () =>
      buildOutputFileCatalog(
        blocks,
        scrutinyMap,
        session?.gisLayers ?? [],
        session?.unmatchedPolygons ?? [],
        changeLog
      ),
    [blocks, scrutinyMap, session, changeLog]
  );

  const availableOutputsCount = useMemo(
    () => outputCatalog.filter((f) => f.available).length,
    [outputCatalog]
  );

  const handleFilesSelected = useCallback(async (files: File[]) => {
    setLoading(true);
    setUploadError(null);
    setJustCorrectedCount(null);
    try {
      const data = await ingestReceivedFiles(files);
      if (
        !data.blocks.length &&
        !data.boundaries.length &&
        !data.gisLayers.length &&
        !data.unmatchedPolygons.length
      ) {
        setUploadError(
          'No UFSL listing, boundary schedule, shapefile, or KML data was detected in those files.'
        );
      }
      setSession(data);
      setOriginalBlocks(cloneBlocks(data.blocks));
      setBlocks(cloneBlocks(data.blocks));
      setChangeLog([]);
      setSelectedBlockKey(data.blocks[0]?.key ?? null);
      setSelectedOutputId(
        data.blocks.length
          ? 'corrected_listing_csv'
          : data.gisLayers.length || data.unmatchedPolygons.length
          ? 'gis_check_csv'
          : 'boundary_vs_listing_csv'
      );
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to process selected files.');
    } finally {
      setLoading(false);
    }
  }, []);

  // Support postMessage intake (matching legacy receive.html workflow)
  useEffect(() => {
    const allowedOrigin = 'http://127.0.0.1:8090';
    const onMessage = (e: MessageEvent) => {
      if (
        (e.origin !== allowedOrigin && e.origin !== window.location.origin) ||
        !Array.isArray(e.data?.files)
      ) {
        return;
      }
      const incoming: File[] = e.data.files
        .filter((f: unknown): f is { name: string; text: string } => {
          return Boolean(
            f && typeof f === 'object' && 'name' in f && 'text' in f && typeof (f as { text: unknown }).text === 'string'
          );
        })
        .map((f: { name: string; text: string }) => new File([f.text], f.name, { type: 'text/plain' }));
      if (incoming.length) {
        void handleFilesSelected(incoming);
      }
    };
    window.addEventListener('message', onMessage);
    if (window.opener) {
      try {
        window.opener.postMessage('ufsl-ready', allowedOrigin);
      } catch {
        // Ignore cross-origin postMessage restrictions
      }
    }
    return () => window.removeEventListener('message', onMessage);
  }, [handleFilesSelected]);

  const handleApplyIssueFix = useCallback(
    (issue: Issue) => {
      const res = applyIssueFix(blocks, issue);
      if (res.changes.length) {
        setBlocks(res.blocks);
        setChangeLog((prev) => [...res.changes, ...prev]);
        setJustCorrectedCount(res.changes.length);
      }
    },
    [blocks]
  );

  const handleApplyAllFixes = useCallback(() => {
    const res = applyAllFixes(blocks, DEFAULT_RULES);
    if (res.changes.length) {
      setBlocks(res.blocks);
      setChangeLog((prev) => [...res.changes, ...prev]);
      setJustCorrectedCount(res.changes.length);
      setSelectedOutputId('corrected_listing_csv');
      setTab('outputs');
    }
  }, [blocks]);

  const handleResetOriginal = useCallback(() => {
    setBlocks(cloneBlocks(originalBlocks));
    setChangeLog([]);
    setJustCorrectedCount(null);
  }, [originalBlocks]);

  const handleEditCell = useCallback(
    (blockKey: string, rowId: string, field: keyof ListingRow, value: string) => {
      const res = updateListingCell(blocks, blockKey, rowId, field, value);
      if (res.change) {
        setBlocks(res.blocks);
        setChangeLog((prev) => [res.change!, ...prev]);
        setJustCorrectedCount(null);
      }
    },
    [blocks]
  );

  const handleHeaderDownloadAll = async () => {
    if (!availableOutputsCount) return;
    setDownloadingAll(true);
    try {
      await downloadAllOutputsZip(outputCatalog, blocks, scrutinyMap, outputTables);
    } finally {
      setDownloadingAll(false);
    }
  };

  const navItems: { id: NavTab; label: string; icon: typeof Upload; count?: string }[] = [
    { id: 'upload', label: 'Upload Data', icon: Upload },
    {
      id: 'review',
      label: 'Review & Fix',
      icon: Wrench,
      count: blocks.length ? (metrics.totalFixable > 0 ? String(metrics.totalFixable) : undefined) : undefined,
    },
    {
      id: 'outputs',
      label: 'Output Files',
      icon: FileOutput,
      count: availableOutputsCount > 0 ? String(availableOutputsCount) : undefined,
    },
    {
      id: 'map',
      label: 'Boundary Map',
      icon: MapIcon,
      count: metrics.matchedPolys > 0 ? String(metrics.matchedPolys) : undefined,
    },
  ];

  const pageTitle: Record<NavTab, string> = {
    upload: 'Upload Data',
    review: 'Review & Fix',
    outputs: 'Output Files',
    map: 'Boundary Map',
  };

  const goTab = (next: NavTab) => {
    setTab(next);
    setMobileNavOpen(false);
  };

  return (
    <div className="flex h-full min-h-screen w-full overflow-hidden bg-canvas text-ink">
      {/* Mobile overlay backdrop */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-30 bg-ink/30 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-60 shrink-0 flex-col border-r border-line bg-surface transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-14 items-center justify-between border-b border-line px-5">
          <button
            type="button"
            onClick={() => goTab('upload')}
            className="whitespace-nowrap font-display text-base font-bold tracking-tight text-ink"
          >
            UFSL Scrutiny Pro
          </button>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-ink-secondary hover:bg-canvas lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 p-3" aria-label="Workspace sections">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => goTab(item.id)}
                className={`flex h-10 w-full items-center justify-between gap-2 whitespace-nowrap rounded-lg px-3 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-accent-soft text-accent'
                    : 'text-ink-secondary hover:bg-canvas hover:text-ink'
                }`}
              >
                <span className="inline-flex items-center gap-2.5 truncate">
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.count && (
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      active ? 'text-accent' : 'text-ink-muted'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Quiet session summary */}
        <div className="border-t border-line p-4 text-xs">
          <p className="font-medium text-ink-secondary">Current session</p>
          {session ? (
            <dl className="mt-2.5 space-y-1.5 tabular-nums text-ink-muted">
              <div className="flex justify-between">
                <dt>Blocks</dt>
                <dd className="font-mono text-ink">{blocks.length}</dd>
              </div>
              <div className="flex justify-between">
                <dt>Errors left</dt>
                <dd className={`font-mono ${metrics.totalErrors > 0 ? 'text-err' : 'text-ok'}`}>
                  {metrics.totalErrors}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt>Fixes applied</dt>
                <dd className={`font-mono ${changeLog.length > 0 ? 'text-ok' : 'text-ink'}`}>
                  {changeLog.length}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt>Output files</dt>
                <dd className="font-mono text-ink">{availableOutputsCount}</dd>
              </div>
            </dl>
          ) : (
            <p className="mt-1.5 text-ink-muted">No files loaded yet.</p>
          )}
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top Header */}
        <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-line bg-surface px-4 lg:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-ink-secondary hover:bg-canvas lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex min-w-0 items-center gap-2 text-sm">
              <span className="truncate font-semibold text-ink">{pageTitle[tab]}</span>
              {session && blocks.length > 0 && (
                <>
                  <span aria-hidden="true" className="hidden text-ink-muted sm:inline">
                    /
                  </span>
                  <span className="hidden truncate text-ink-muted tabular-nums sm:inline">
                    {blocks[0]?.town || `${blocks.length} blocks`}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            {metrics.totalFixable > 0 && tab !== 'review' && (
              <button
                type="button"
                onClick={handleApplyAllFixes}
                className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg bg-accent px-3.5 text-xs font-medium text-white transition-colors hover:bg-accent-hover"
              >
                <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
                Apply Fixes ({metrics.totalFixable})
              </button>
            )}
            {availableOutputsCount > 0 && tab !== 'outputs' && (
              <button
                type="button"
                disabled={downloadingAll}
                onClick={handleHeaderDownloadAll}
                className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-line-strong bg-surface px-3.5 text-xs font-medium text-ink transition-colors hover:bg-canvas disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                {downloadingAll ? 'Zipping…' : 'Download All'}
              </button>
            )}
          </div>
        </header>

        {/* Active View */}
        <main className="min-h-0 flex-1 overflow-y-auto">
          {tab === 'upload' && (
            <UploadView
              session={session}
              loading={loading}
              error={uploadError}
              onFilesSelected={handleFilesSelected}
              onGoReview={() => goTab('review')}
              onGoOutputs={(fileId) => {
                if (fileId) setSelectedOutputId(fileId);
                goTab('outputs');
              }}
              outputCatalog={outputCatalog}
              totalErrors={metrics.totalErrors}
              totalFixable={metrics.totalFixable}
              fixCount={changeLog.length}
              totalHouseholds={metrics.totalHouseholds}
            />
          )}

          {tab === 'review' && (
            <ReviewFixView
              blocks={blocks}
              scrutinyMap={scrutinyMap}
              selectedBlockKey={selectedBlockKey}
              onSelectBlock={setSelectedBlockKey}
              onApplyIssueFix={handleApplyIssueFix}
              onApplyAllFixes={handleApplyAllFixes}
              onResetOriginal={handleResetOriginal}
              onEditCell={handleEditCell}
              onGoOutputs={() => goTab('outputs')}
              onGoMap={(key) => {
                setSelectedBlockKey(key);
                goTab('map');
              }}
              fixCount={changeLog.length}
              totalFixable={metrics.totalFixable}
              totalErrors={metrics.totalErrors}
              totalWarnings={metrics.totalWarnings}
            />
          )}

          {tab === 'outputs' && (
            <OutputFilesView
              catalog={outputCatalog}
              tables={outputTables}
              blocks={blocks}
              scrutinyMap={scrutinyMap}
              selectedFileId={selectedOutputId}
              onSelectFile={setSelectedOutputId}
              justCorrectedCount={justCorrectedCount}
              onDismissBanner={() => setJustCorrectedCount(null)}
              fixCount={changeLog.length}
              totalErrors={metrics.totalErrors}
              onGoReview={() => goTab('review')}
            />
          )}

          {tab === 'map' && (
            <BoundaryMapView
              blocks={blocks}
              scrutinyMap={scrutinyMap}
              selectedBlockKey={selectedBlockKey}
              onSelectBlock={setSelectedBlockKey}
            />
          )}
        </main>
      </div>
    </div>
  );
}
