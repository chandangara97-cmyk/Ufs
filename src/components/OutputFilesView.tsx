import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  FileArchive,
  FileSpreadsheet,
  FileText,
  PackageCheck,
  Search,
} from 'lucide-react';
import {
  downloadAllOutputsZip,
  formatBytes,
  generateOutputBlob,
  triggerDownload,
  type GeneratedTables,
} from '../engine/outputs';
import type { BlockRecord, BlockScrutiny, OutputFileItem, OutputFileKind } from '../engine/types';

interface OutputFilesViewProps {
  catalog: OutputFileItem[];
  tables: GeneratedTables;
  blocks: BlockRecord[];
  scrutinyMap: Map<string, BlockScrutiny>;
  selectedFileId: OutputFileKind;
  onSelectFile: (id: OutputFileKind) => void;
  justCorrectedCount: number | null;
  onDismissBanner: () => void;
  fixCount: number;
  totalErrors: number;
  onGoReview: () => void;
}

export function OutputFilesView({
  catalog,
  tables,
  blocks,
  scrutinyMap,
  selectedFileId,
  onSelectFile,
  justCorrectedCount,
  onDismissBanner,
  fixCount,
  totalErrors,
  onGoReview,
}: OutputFilesViewProps) {
  const [search, setSearch] = useState('');
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const activeFile =
    catalog.find((f) => f.id === selectedFileId && f.available) ||
    catalog.find((f) => f.available) ||
    catalog[0];

  const filteredPreviewRows = useMemo(() => {
    if (!activeFile?.previewRows) return [];
    const q = search.trim().toLowerCase();
    if (!q) return activeFile.previewRows;
    return activeFile.previewRows.filter((row) =>
      row.some((cell) => cell.toLowerCase().includes(q))
    );
  }, [activeFile, search]);

  const handleDownloadOne = async (file: OutputFileItem) => {
    if (!file.available) return;
    setDownloadingId(file.id);
    try {
      const { blob, filename } = await generateOutputBlob(file.id, blocks, scrutinyMap, tables);
      triggerDownload(blob, filename);
    } finally {
      setDownloadingId(null);
    }
  };

  const handleDownloadAll = async () => {
    setDownloadingId('__all__');
    try {
      await downloadAllOutputsZip(catalog, blocks, scrutinyMap, tables);
    } finally {
      setDownloadingId(null);
    }
  };

  const handleCopyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const availableCount = catalog.filter((f) => f.available).length;

  if (!blocks.length && availableCount === 0) {
    return (
      <div className="mx-auto max-w-xl px-6 py-20 text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-lg border border-line bg-canvas text-ink-muted">
          <PackageCheck className="h-6 w-6" aria-hidden="true" />
        </div>
        <h2 className="text-xl font-semibold text-ink">Output files will appear here</h2>
        <p className="mt-2 text-sm text-ink-secondary">
          Upload your received portal data, boundary schedules, or QGIS shapefiles to preview and
          download every generated output file immediately—and again after corrections.
        </p>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Live correction confirmation banner */}
      {justCorrectedCount !== null && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ok/25 bg-ok-soft px-6 py-3 text-sm text-ok">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              <strong>
                {justCorrectedCount} correction{justCorrectedCount === 1 ? '' : 's'} applied from
                your received data.
              </strong>{' '}
              All {availableCount} output files below have been updated ({totalErrors} remaining
              error{totalErrors === 1 ? '' : 's'}).
            </span>
          </div>
          <div className="flex items-center gap-3">
            {totalErrors > 0 && (
              <button
                type="button"
                onClick={onGoReview}
                className="text-xs font-semibold text-ok underline hover:no-underline"
              >
                Review remaining
              </button>
            )}
            <button
              type="button"
              onClick={onDismissBanner}
              className="text-xs font-medium text-ok/80 hover:text-ok"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Top header strip */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line bg-surface px-6 py-3.5">
        <div>
          <h1 className="text-base font-bold text-ink">
            Output files ({availableCount} ready)
          </h1>
          <p className="text-xs text-ink-secondary tabular-nums">
            {fixCount > 0
              ? `Updated with ${fixCount} data-driven correction(s) · ${totalErrors} remaining error(s)`
              : `Reflecting original received data · ${totalErrors} error(s) detected`}
          </p>
        </div>

        <button
          type="button"
          disabled={availableCount === 0 || downloadingId === '__all__'}
          onClick={handleDownloadAll}
          className="inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-lg bg-accent px-4 text-xs font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-50"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          {downloadingId === '__all__' ? 'Packaging ZIP…' : `Download All (${availableCount})`}
        </button>
      </div>

      {/* Master-Detail Output Browser */}
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Output file list */}
        <div className="flex w-full shrink-0 flex-col divide-y divide-line overflow-y-auto border-b border-line bg-surface lg:w-80 lg:border-b-0 lg:border-r">
          {catalog.map((file) => {
            const active = activeFile?.id === file.id;
            return (
              <button
                key={file.id}
                type="button"
                disabled={!file.available}
                onClick={() => {
                  onSelectFile(file.id);
                  setSearch('');
                }}
                className={`flex w-full items-start gap-3 px-4 py-3.5 text-left transition-colors ${
                  active
                    ? 'bg-accent-soft'
                    : file.available
                    ? 'hover:bg-canvas'
                    : 'cursor-not-allowed opacity-55'
                }`}
              >
                <div className="mt-0.5 shrink-0 text-ink-muted">
                  {file.format === 'ZIP' ? (
                    <FileArchive className="h-4 w-4" aria-hidden="true" />
                  ) : file.format === 'TXT' ? (
                    <FileText className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-ink">{file.title}</p>
                  <p className="truncate font-mono text-xs text-ink-muted">{file.filename}</p>
                  <p className="mt-1 text-xs tabular-nums">
                    {file.available ? (
                      <>
                        <span className="text-ink-secondary">
                          {file.format} · {file.recordCount.toLocaleString()} item(s) ·{' '}
                          {formatBytes(file.sizeBytes)}
                        </span>
                        {file.updatedByFixes && (
                          <span className="ml-1.5 font-medium text-ok">· Updated</span>
                        )}
                      </>
                    ) : (
                      <span className="text-ink-muted">{file.unavailableReason}</span>
                    )}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Live preview panel */}
        {activeFile && (
          <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-canvas">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line bg-surface px-6 py-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2">
                  <h2 className="text-base font-semibold text-ink">{activeFile.title}</h2>
                  <span aria-hidden="true" className="text-ink-muted">·</span>
                  <span className="font-mono text-xs text-ink-muted">{activeFile.filename}</span>
                </div>
                <p className="mt-0.5 text-xs text-ink-secondary">{activeFile.description}</p>
              </div>

              <div className="flex items-center gap-2">
                {activeFile.previewText && (
                  <button
                    type="button"
                    onClick={() => handleCopyText(activeFile.previewText!)}
                    className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-line-strong bg-surface px-3.5 text-xs font-medium text-ink transition-colors hover:bg-canvas"
                  >
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    {copied ? 'Copied' : 'Copy text'}
                  </button>
                )}
                <button
                  type="button"
                  disabled={!activeFile.available || downloadingId === activeFile.id}
                  onClick={() => handleDownloadOne(activeFile)}
                  className="inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-lg bg-accent px-4 text-xs font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  {downloadingId === activeFile.id ? 'Preparing…' : `Download ${activeFile.format}`}
                </button>
              </div>
            </div>

            {activeFile.previewHeaders && activeFile.previewRows ? (
              <div className="flex min-h-0 flex-1 flex-col">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface/60 px-6 py-2.5">
                  <div className="relative w-full max-w-xs">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Filter preview rows…"
                      className="h-8 w-full rounded-md border border-line bg-surface pl-8 pr-3 text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
                    />
                  </div>
                  <span className="text-xs text-ink-muted tabular-nums">
                    Showing {filteredPreviewRows.length.toLocaleString()} of{' '}
                    {activeFile.recordCount.toLocaleString()} row(s)
                  </span>
                </div>

                <div className="min-h-0 flex-1 overflow-auto">
                  <table className="w-full min-w-max border-collapse text-left text-xs">
                    <thead className="sticky top-0 z-10 border-b border-line bg-canvas text-ink-secondary">
                      <tr>
                        <th className="px-3 py-2.5 font-mono font-medium text-ink-muted">#</th>
                        {activeFile.previewHeaders.map((h) => (
                          <th key={h} className="whitespace-nowrap px-3 py-2.5 font-medium">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line bg-surface">
                      {filteredPreviewRows.length === 0 ? (
                        <tr>
                          <td
                            colSpan={activeFile.previewHeaders.length + 1}
                            className="px-4 py-8 text-center text-ink-muted"
                          >
                            No matching rows in preview.
                          </td>
                        </tr>
                      ) : (
                        filteredPreviewRows.map((row, rIdx) => (
                          <tr key={rIdx} className="hover:bg-canvas/60">
                            <td className="px-3 py-2 font-mono tabular-nums text-ink-muted">
                              {rIdx + 1}
                            </td>
                            {row.map((cell, cIdx) => (
                              <td
                                key={cIdx}
                                className="max-w-[260px] truncate px-3 py-2 text-ink-secondary"
                                title={cell}
                              >
                                {cell || <span className="text-ink-muted/50">—</span>}
                              </td>
                            ))}
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : activeFile.previewText ? (
              <div className="min-h-0 flex-1 overflow-auto p-6">
                <pre className="overflow-x-auto whitespace-pre-wrap rounded-xl border border-line bg-surface p-5 font-mono text-xs leading-relaxed text-ink">
                  {activeFile.previewText}
                </pre>
              </div>
            ) : (
              <div className="p-8 text-sm text-ink-muted">
                {activeFile.unavailableReason || 'No preview available.'}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
