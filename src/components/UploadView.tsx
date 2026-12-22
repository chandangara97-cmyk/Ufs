import { useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  FileSpreadsheet,
  FolderOpen,
  MapPin,
  Upload,
  AlertTriangle,
  FileText,
} from 'lucide-react';
import { formatBytes } from '../engine/outputs';
import type { OutputFileItem, SessionData } from '../engine/types';

interface UploadViewProps {
  session: SessionData | null;
  loading: boolean;
  error: string | null;
  onFilesSelected: (files: File[]) => void;
  onGoReview: () => void;
  onGoOutputs: (fileId?: OutputFileItem['id']) => void;
  outputCatalog: OutputFileItem[];
  totalErrors: number;
  totalFixable: number;
  fixCount: number;
  totalHouseholds: number;
}

export function UploadView({
  session,
  loading,
  error,
  onFilesSelected,
  onGoReview,
  onGoOutputs,
  outputCatalog,
  totalErrors,
  totalFixable,
  fixCount,
  totalHouseholds,
}: UploadViewProps) {
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const list = Array.from(e.dataTransfer.files || []);
    if (list.length) onFilesSelected(list);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const list = Array.from(e.target.files || []);
    if (list.length) onFilesSelected(list);
    e.target.value = '';
  };

  const availableOutputs = outputCatalog.filter((f) => f.available);
  const matchedPolys = session ? session.blocks.filter((b) => b.polygon).length : 0;
  const linkedBounds = session ? session.blocks.filter((b) => b.bnd).length : 0;

  return (
    <div className="mx-auto max-w-6xl px-6 py-8 lg:px-10">
      <div className="mb-8 flex flex-col gap-2">
        <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          Upload received data
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-ink-secondary sm:text-base">
          Drop your portal listing exports, boundary schedules, QGIS shapefiles, KML files, or a
          complete town ZIP folder. Files stay inside your browser—nothing is uploaded to a server.
        </p>
      </div>

      {/* Drop Zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={`rounded-xl border border-dashed bg-surface p-8 text-center transition-colors sm:p-10 ${
          dragging
            ? 'border-accent bg-accent-soft'
            : 'border-line-strong hover:border-accent/60'
        }`}
      >
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-lg bg-accent-soft text-accent">
          <Upload className="h-6 w-6" aria-hidden="true" />
        </div>
        <h2 className="text-lg font-semibold text-ink">
          {loading ? 'Scanning received files…' : session ? 'Add or replace files' : 'Drop ZIP, folder, or individual files'}
        </h2>
        <p className="mt-1.5 text-sm text-ink-muted">
          Accepts CSV, XLS, XLSX, HTML tables, SHP/DBF/SHX/PRJ, KML, KMZ, and ZIP archives
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            disabled={loading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-lg bg-accent px-5 text-sm font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-50"
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            Select files or ZIP
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => folderInputRef.current?.click()}
            className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-lg border border-line-strong bg-surface px-5 text-sm font-medium text-ink transition-colors hover:bg-canvas disabled:opacity-50"
          >
            <FolderOpen className="h-4 w-4" aria-hidden="true" />
            Select folder
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".csv,.tsv,.txt,.xls,.xlsx,.html,.htm,.zip,.shp,.dbf,.shx,.prj,.cpg,.qgs,.qgz,.kml,.kmz"
          className="hidden"
          onChange={handleInputChange}
        />
        <input
          ref={folderInputRef}
          type="file"
          multiple
          {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
          className="hidden"
          onChange={handleInputChange}
        />

        {error && (
          <div className="mx-auto mt-5 flex max-w-xl items-center justify-center gap-2 rounded-lg border border-err/25 bg-err-soft px-4 py-2.5 text-sm text-err">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Before data is loaded: quiet 3-step overview */}
      {!session && (
        <div className="mt-8 grid gap-6 border-t border-line pt-8 md:grid-cols-3">
          <div>
            <p className="font-mono text-xs font-medium text-ink-muted">01</p>
            <h3 className="mt-1 text-base font-semibold text-ink">Receive town data</h3>
            <p className="mt-1 text-sm text-ink-secondary">
              Reads portal listings, boundary schedules, QGIS shapefiles, and KMLs automatically,
              ignoring duplicate schedule copies when Portal Data is present.
            </p>
          </div>
          <div>
            <p className="font-mono text-xs font-medium text-ink-muted">02</p>
            <h3 className="mt-1 text-base font-semibold text-ink">Correct from received data</h3>
            <p className="mt-1 text-sm text-ink-secondary">
              Flags missing landmarks, corner errors, timestamps, duplicates, and boundary mismatches.
              Every auto-fix cites the exact received field it derives from.
            </p>
          </div>
          <div>
            <p className="font-mono text-xs font-medium text-ink-muted">03</p>
            <h3 className="mt-1 text-base font-semibold text-ink">View & download outputs</h3>
            <p className="mt-1 text-sm text-ink-secondary">
              Immediately previews corrected CSV, Excel workbooks, boundary register, audit log, and
              generated block KML packages—updated live after every correction.
            </p>
          </div>
        </div>
      )}

      {/* After data is loaded: summary + quick output files list + received files table */}
      {session && (
        <div className="mt-8 space-y-8">
          {/* Summary metrics row */}
          <div className="grid grid-cols-2 divide-y divide-line rounded-xl border border-line bg-surface sm:grid-cols-4 sm:divide-x sm:divide-y-0">
            <div className="p-5">
              <p className="text-xs font-medium text-ink-muted">Blocks loaded</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-ink">
                {session.blocks.length.toLocaleString()}
              </p>
              <p className="mt-1 text-xs text-ink-secondary tabular-nums">
                {totalHouseholds.toLocaleString()} households
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs font-medium text-ink-muted">Boundaries matched</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-ink">
                {linkedBounds.toLocaleString()}
              </p>
              <p className="mt-1 text-xs text-ink-secondary tabular-nums">
                {matchedPolys.toLocaleString()} GIS/KML polygons
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs font-medium text-ink-muted">Remaining errors</p>
              <p
                className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${
                  totalErrors > 0 ? 'text-err' : 'text-ok'
                }`}
              >
                {totalErrors.toLocaleString()}
              </p>
              <p className="mt-1 text-xs text-ink-secondary tabular-nums">
                {totalFixable > 0 ? `${totalFixable} auto-fixable` : 'No pending auto-fixes'}
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs font-medium text-ink-muted">Output files ready</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-ink">
                {availableOutputs.length}
              </p>
              <p className="mt-1 text-xs text-ink-secondary tabular-nums">
                {fixCount > 0 ? `${fixCount} fix(es) reflected` : 'Reflecting original data'}
              </p>
            </div>
          </div>

          {/* Primary next step action bar */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-6">
            <div>
              <h2 className="text-lg font-semibold text-ink">
                {totalFixable > 0
                  ? `${totalFixable} correction(s) ready from your received data`
                  : 'Data loaded and ready to review'}
              </h2>
              <p className="mt-0.5 text-sm text-ink-secondary">
                {fixCount > 0
                  ? `${fixCount} correction(s) already applied. Output files below reflect the latest state.`
                  : 'Apply corrections based on received data or inspect the initial output files immediately.'}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onGoReview}
                className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-lg bg-accent px-5 text-sm font-medium text-white transition-colors hover:bg-accent-hover"
              >
                Review & Fix
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onGoOutputs()}
                className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-lg border border-line-strong bg-surface px-4 text-sm font-medium text-ink transition-colors hover:bg-canvas"
              >
                Open Output Files
              </button>
            </div>
          </div>

          {/* Live Output Files snapshot */}
          <div>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-semibold text-ink">Generated output files</h2>
              <button
                type="button"
                onClick={() => onGoOutputs()}
                className="text-sm font-medium text-accent hover:underline"
              >
                View all outputs
              </button>
            </div>
            <div className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
              {availableOutputs.map((file) => (
                <button
                  key={file.id}
                  type="button"
                  onClick={() => onGoOutputs(file.id)}
                  className="flex w-full items-center justify-between gap-4 px-5 py-3.5 text-left transition-colors hover:bg-canvas"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 text-sm font-medium text-ink">
                      <span>{file.title}</span>
                      <span aria-hidden="true" className="text-ink-muted">·</span>
                      <span className="font-mono text-xs text-ink-muted">{file.filename}</span>
                    </div>
                    <p className="mt-0.5 text-xs text-ink-secondary">
                      {file.format} · {file.recordCount.toLocaleString()} item(s) ·{' '}
                      {formatBytes(file.sizeBytes)} ·{' '}
                      <span className={file.updatedByFixes ? 'font-medium text-ok' : 'text-ink-muted'}>
                        {file.updatedByFixes
                          ? `Updated (${file.fixCountReflected} fixes)`
                          : 'Original data'}
                      </span>
                    </p>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-accent">
                    Preview
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Received files table */}
          <div>
            <h2 className="mb-3 text-base font-semibold text-ink">
              Received files ({session.receivedFiles.length})
            </h2>
            <div className="overflow-x-auto rounded-xl border border-line bg-surface">
              <table className="w-full min-w-[600px] text-left text-sm">
                <thead className="border-b border-line bg-canvas text-xs font-medium text-ink-secondary">
                  <tr>
                    <th className="px-4 py-2.5">File</th>
                    <th className="px-4 py-2.5">Type</th>
                    <th className="px-4 py-2.5">Result</th>
                    <th className="px-4 py-2.5 text-right">Size</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {session.receivedFiles.map((rf, idx) => (
                    <tr key={`${rf.name}_${idx}`} className="hover:bg-canvas/60">
                      <td className="px-4 py-2.5 font-mono text-xs text-ink">
                        <span className="inline-flex items-center gap-2">
                          {rf.category === 'gis' || rf.category === 'kml' ? (
                            <MapPin className="h-3.5 w-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
                          ) : rf.category === 'listing' || rf.category === 'boundary' ? (
                            <FileSpreadsheet className="h-3.5 w-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
                          ) : (
                            <FileText className="h-3.5 w-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
                          )}
                          <span className="truncate max-w-[300px]">{rf.name}</span>
                        </span>
                      </td>
                      <td className="px-4 py-2.5 capitalize text-ink-secondary">{rf.category}</td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                            rf.status === 'loaded'
                              ? 'text-ok'
                              : rf.status === 'warning'
                              ? 'text-warn'
                              : 'text-ink-muted'
                          }`}
                        >
                          {rf.status === 'loaded' && (
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          )}
                          {rf.status === 'warning' && (
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          )}
                          <span>{rf.detail}</span>
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums text-ink-muted">
                        {formatBytes(rf.size)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
