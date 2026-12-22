import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  RotateCcw,
  Search,
  Wrench,
  AlertCircle,
  AlertTriangle,
  Info,
  ArrowRight,
  MapPin,
} from 'lucide-react';
import {
  CORNER_NAMES,
  STANDARD_LANDMARKS,
  type BlockRecord,
  type BlockScrutiny,
  type Issue,
  type ListingRow,
} from '../engine/types';

interface ReviewFixViewProps {
  blocks: BlockRecord[];
  scrutinyMap: Map<string, BlockScrutiny>;
  selectedBlockKey: string | null;
  onSelectBlock: (key: string) => void;
  onApplyIssueFix: (issue: Issue) => void;
  onApplyAllFixes: () => void;
  onResetOriginal: () => void;
  onEditCell: (blockKey: string, rowId: string, field: keyof ListingRow, value: string) => void;
  onGoOutputs: () => void;
  onGoMap: (blockKey: string) => void;
  fixCount: number;
  totalFixable: number;
  totalErrors: number;
  totalWarnings: number;
}

type FilterMode = 'all' | 'fixable' | 'errors' | 'clean';

export function ReviewFixView({
  blocks,
  scrutinyMap,
  selectedBlockKey,
  onSelectBlock,
  onApplyIssueFix,
  onApplyAllFixes,
  onResetOriginal,
  onEditCell,
  onGoOutputs,
  onGoMap,
  fixCount,
  totalFixable,
  totalErrors,
  totalWarnings,
}: ReviewFixViewProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterMode>('all');
  const [panelTab, setPanelTab] = useState<'issues' | 'editor'>('issues');

  const filteredBlocks = useMemo(() => {
    const q = query.trim().toLowerCase();
    return blocks.filter((b) => {
      const s = scrutinyMap.get(b.key);
      if (!s) return false;
      if (filter === 'fixable' && s.fixableCount === 0) return false;
      if (filter === 'errors' && s.errCount === 0) return false;
      if (filter === 'clean' && (s.errCount > 0 || s.warnCount > 0)) return false;
      if (!q) return true;
      return `${b.town} ward ${b.ward} iv ${b.iv} block ${b.block} ${b.obs} ${b.user}`
        .toLowerCase()
        .includes(q);
    });
  }, [blocks, scrutinyMap, query, filter]);

  const activeBlock =
    blocks.find((b) => b.key === selectedBlockKey) || filteredBlocks[0] || blocks[0] || null;
  const activeScrutiny = activeBlock ? scrutinyMap.get(activeBlock.key) : undefined;

  if (!blocks.length) {
    return (
      <div className="mx-auto max-w-xl px-6 py-20 text-center">
        <h2 className="text-xl font-semibold text-ink">No data loaded yet</h2>
        <p className="mt-2 text-sm text-ink-secondary">
          Upload your portal listing CSV/Excel, boundary schedule, or town ZIP folder first to run
          scrutiny checks and apply data-driven corrections.
        </p>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Top action strip */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line bg-surface px-6 py-3.5">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
          <span className="tabular-nums text-ink-secondary">
            <strong className="font-mono font-semibold text-ink">{blocks.length}</strong> blocks
          </span>
          <span className="tabular-nums text-err">
            <strong className="font-mono font-semibold">{totalErrors}</strong> errors
          </span>
          <span className="tabular-nums text-warn">
            <strong className="font-mono font-semibold">{totalWarnings}</strong> warnings
          </span>
          <span className="tabular-nums text-accent">
            <strong className="font-mono font-semibold">{totalFixable}</strong> auto-fixable
          </span>
          {fixCount > 0 && (
            <span className="tabular-nums text-ok">
              <strong className="font-mono font-semibold">{fixCount}</strong> applied
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {fixCount > 0 && (
            <button
              type="button"
              onClick={onResetOriginal}
              className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-line-strong bg-surface px-3.5 text-xs font-medium text-ink-secondary transition-colors hover:bg-canvas hover:text-ink"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset to original
            </button>
          )}
          <button
            type="button"
            disabled={totalFixable === 0}
            onClick={onApplyAllFixes}
            className="inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-lg bg-accent px-4 text-xs font-medium text-white transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
            {totalFixable > 0 ? `Apply All Fixes (${totalFixable})` : 'No auto-fixes pending'}
          </button>
          <button
            type="button"
            onClick={onGoOutputs}
            className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-line-strong bg-surface px-3.5 text-xs font-medium text-ink transition-colors hover:bg-canvas"
          >
            Output Files
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Main split workspace */}
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Left block list */}
        <div className="flex w-full shrink-0 flex-col border-b border-line bg-surface lg:w-80 lg:border-b-0 lg:border-r">
          <div className="space-y-3 border-b border-line p-4">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
                aria-hidden="true"
              />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search ward, IV, block, observer…"
                className="h-9 w-full rounded-lg border border-line bg-canvas pl-9 pr-3 text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:bg-surface focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-4 gap-1 rounded-lg bg-canvas p-1">
              {(
                [
                  ['all', 'All'],
                  ['fixable', 'Fixable'],
                  ['errors', 'Errors'],
                  ['clean', 'Clean'],
                ] as [FilterMode, string][]
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  className={`h-7 whitespace-nowrap rounded-md text-xs font-medium transition-colors ${
                    filter === key
                      ? 'bg-surface text-ink shadow-xs'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="max-h-56 divide-y divide-line overflow-y-auto lg:max-h-none lg:flex-1">
            {filteredBlocks.length === 0 ? (
              <p className="p-4 text-sm text-ink-muted">No blocks match this filter.</p>
            ) : (
              filteredBlocks.map((b) => {
                const s = scrutinyMap.get(b.key)!;
                const active = activeBlock?.key === b.key;
                return (
                  <button
                    key={b.key}
                    type="button"
                    onClick={() => onSelectBlock(b.key)}
                    className={`flex w-full items-start justify-between gap-2 px-4 py-3 text-left transition-colors ${
                      active ? 'bg-accent-soft' : 'hover:bg-canvas'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-ink">
                        Ward {b.ward || '—'} · IV {b.iv || '—'} · Block {b.block || '—'}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-ink-muted">
                        {b.obs || 'Unassigned'} · {b.rows.length} rows
                      </p>
                    </div>
                    <div className="shrink-0 text-right font-mono text-xs tabular-nums">
                      {s.errCount > 0 ? (
                        <p className="font-medium text-err">{s.errCount} err</p>
                      ) : s.warnCount > 0 ? (
                        <p className="font-medium text-warn">{s.warnCount} warn</p>
                      ) : (
                        <p className="font-medium text-ok">Clean</p>
                      )}
                      {s.fixableCount > 0 && (
                        <p className="text-accent">{s.fixableCount} fix</p>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right block detail */}
        {activeBlock && activeScrutiny && (
          <div className="flex min-w-0 flex-1 flex-col overflow-y-auto p-6">
            {/* Header */}
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-5">
              <div>
                <h1 className="text-xl font-bold text-ink">
                  Ward {activeBlock.ward || '—'} · IV {activeBlock.iv || '—'} · Block{' '}
                  {activeBlock.block || '—'}
                </h1>
                <p className="mt-1 text-sm text-ink-secondary">
                  {activeBlock.town || 'Unknown town'} · Observer:{' '}
                  {activeBlock.obs || 'Unassigned'} ·{' '}
                  <span className="font-mono tabular-nums">
                    {activeBlock.rows.length} structures · {activeScrutiny.totalHouseholds}{' '}
                    households
                  </span>
                </p>
              </div>
              <div className="flex items-center gap-2">
                {activeBlock.polygon && (
                  <button
                    type="button"
                    onClick={() => onGoMap(activeBlock.key)}
                    className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-line-strong bg-surface px-3.5 text-xs font-medium text-ink transition-colors hover:bg-canvas"
                  >
                    <MapPin className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                    View Boundary
                  </button>
                )}
              </div>
            </div>

            {/* Corner verification summary strip */}
            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {CORNER_NAMES.map((c) => {
                const st = activeScrutiny.cornerStatus[c];
                return (
                  <div
                    key={c}
                    className="rounded-lg border border-line bg-surface px-3.5 py-2.5"
                  >
                    <p className="text-xs text-ink-muted">{c}</p>
                    <p
                      className={`mt-0.5 text-xs font-semibold ${
                        st === 'ok'
                          ? 'text-ok'
                          : st === 'remark'
                          ? 'text-info'
                          : 'text-err'
                      }`}
                    >
                      {st === 'ok'
                        ? 'Marked once'
                        : st === 'remark'
                        ? 'Remark given'
                        : st === 'duplicate'
                        ? 'Duplicate mark'
                        : 'Missing'}
                    </p>
                  </div>
                );
              })}
            </div>

            {/* Segmented mode switcher */}
            <div className="mt-6 flex items-center justify-between gap-4 border-b border-line pb-3">
              <div className="inline-flex gap-1 rounded-lg bg-line/50 p-1">
                <button
                  type="button"
                  onClick={() => setPanelTab('issues')}
                  className={`h-8 whitespace-nowrap rounded-md px-3.5 text-xs font-medium transition-colors ${
                    panelTab === 'issues'
                      ? 'bg-surface text-ink shadow-xs'
                      : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  Findings & Fixes ({activeScrutiny.issues.length})
                </button>
                <button
                  type="button"
                  onClick={() => setPanelTab('editor')}
                  className={`h-8 whitespace-nowrap rounded-md px-3.5 text-xs font-medium transition-colors ${
                    panelTab === 'editor'
                      ? 'bg-surface text-ink shadow-xs'
                      : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  Edit Listing Rows ({activeBlock.rows.length})
                </button>
              </div>
              <span className="text-xs text-ink-muted">
                Changes automatically update all output files
              </span>
            </div>

            {panelTab === 'issues' ? (
              <div className="mt-4 space-y-6">
                {activeScrutiny.issues.length === 0 ? (
                  <div className="flex items-center gap-3 rounded-xl border border-ok/25 bg-ok-soft px-5 py-4 text-sm text-ok">
                    <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
                    <span>
                      All scrutiny checks passed for this block with zero remaining issues.
                    </span>
                  </div>
                ) : (
                  <div className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
                    {activeScrutiny.issues.map((iss) => (
                      <div
                        key={iss.id}
                        className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5"
                      >
                        <div className="flex min-w-0 flex-1 items-start gap-3">
                          {iss.sev === 'err' ? (
                            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-err" aria-hidden="true" />
                          ) : iss.sev === 'warn' ? (
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warn" aria-hidden="true" />
                          ) : (
                            <Info className="mt-0.5 h-4 w-4 shrink-0 text-info" aria-hidden="true" />
                          )}
                          <div className="min-w-0">
                            <p className="text-sm text-ink">{iss.msg}</p>
                            <p className="mt-0.5 text-xs text-ink-muted">
                              <span
                                className={
                                  iss.sev === 'err'
                                    ? 'font-medium text-err'
                                    : iss.sev === 'warn'
                                    ? 'font-medium text-warn'
                                    : 'font-medium text-info'
                                }
                              >
                                {iss.sev === 'err'
                                  ? 'Error'
                                  : iss.sev === 'warn'
                                  ? 'Warning'
                                  : 'Info'}
                              </span>
                              <span aria-hidden="true"> · </span>
                              <span>{iss.category}</span>
                              <span aria-hidden="true"> · </span>
                              <span>
                                {iss.rowIndex !== null ? `Row ${iss.rowIndex + 1}` : 'Block level'}
                              </span>
                              {iss.fixSource && (
                                <>
                                  <span aria-hidden="true"> · </span>
                                  <span>Source: {iss.fixSource}</span>
                                </>
                              )}
                            </p>
                          </div>
                        </div>

                        {iss.canAutoFix && iss.fixLabel && (
                          <button
                            type="button"
                            onClick={() => onApplyIssueFix(iss)}
                            className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-accent-soft px-3 text-xs font-medium text-accent transition-colors hover:bg-accent hover:text-white"
                          >
                            <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
                            {iss.fixLabel}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* Received boundary descriptions reference */}
                {activeBlock.bnd && (
                  <div>
                    <h3 className="mb-2 text-sm font-semibold text-ink">
                      Received boundary descriptions
                    </h3>
                    <div className="divide-y divide-line rounded-xl border border-line bg-surface text-sm">
                      {(
                        [
                          ['North', activeBlock.bnd.N],
                          ['East', activeBlock.bnd.E],
                          ['South', activeBlock.bnd.S],
                          ['West', activeBlock.bnd.W],
                        ] as const
                      ).map(([dir, val]) => (
                        <div key={dir} className="grid grid-cols-1 gap-1 px-4 py-2.5 sm:grid-cols-[90px_1fr]">
                          <span className="text-xs font-semibold text-ink-muted">{dir}</span>
                          <span className="text-sm text-ink-secondary">{val || '(empty)'}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              /* Inline Spreadsheet Row Editor */
              <div className="mt-4 overflow-x-auto rounded-xl border border-line bg-surface">
                <table className="w-full min-w-[920px] text-left text-xs">
                  <thead className="border-b border-line bg-canvas text-ink-secondary">
                    <tr>
                      <th className="px-3 py-2 font-medium">#</th>
                      <th className="px-3 py-2 font-medium">House No.</th>
                      <th className="px-3 py-2 font-medium">Structure</th>
                      <th className="px-3 py-2 font-medium">Owner</th>
                      <th className="px-3 py-2 font-medium">HH</th>
                      <th className="px-3 py-2 font-medium">Landmark</th>
                      <th className="px-3 py-2 font-medium">Corner</th>
                      <th className="px-3 py-2 font-medium">Capture Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {activeBlock.rows.map((r, i) => (
                      <tr key={r._id} className="hover:bg-canvas/50">
                        <td className="px-3 py-1.5 font-mono tabular-nums text-ink-muted">
                          {i + 1}
                        </td>
                        <td className="px-1.5 py-1">
                          <input
                            type="text"
                            value={r.house}
                            onChange={(e) =>
                              onEditCell(activeBlock.key, r._id, 'house', e.target.value)
                            }
                            className="h-8 w-24 rounded border border-transparent bg-transparent px-2 font-mono text-xs text-ink hover:border-line focus:border-accent focus:bg-surface focus:outline-none"
                          />
                        </td>
                        <td className="px-1.5 py-1">
                          <input
                            type="text"
                            value={r.struct}
                            onChange={(e) =>
                              onEditCell(activeBlock.key, r._id, 'struct', e.target.value)
                            }
                            className="h-8 w-44 rounded border border-transparent bg-transparent px-2 text-xs text-ink hover:border-line focus:border-accent focus:bg-surface focus:outline-none"
                          />
                        </td>
                        <td className="px-1.5 py-1">
                          <input
                            type="text"
                            value={r.owner}
                            onChange={(e) =>
                              onEditCell(activeBlock.key, r._id, 'owner', e.target.value)
                            }
                            className="h-8 w-36 rounded border border-transparent bg-transparent px-2 text-xs text-ink hover:border-line focus:border-accent focus:bg-surface focus:outline-none"
                          />
                        </td>
                        <td className="px-1.5 py-1">
                          <input
                            type="text"
                            value={r.hhd}
                            onChange={(e) =>
                              onEditCell(activeBlock.key, r._id, 'hhd', e.target.value)
                            }
                            className="h-8 w-16 rounded border border-transparent bg-transparent px-2 font-mono text-xs tabular-nums text-ink hover:border-line focus:border-accent focus:bg-surface focus:outline-none"
                          />
                        </td>
                        <td className="px-1.5 py-1">
                          <select
                            value={r.lm}
                            onChange={(e) =>
                              onEditCell(activeBlock.key, r._id, 'lm', e.target.value)
                            }
                            className="h-8 w-32 rounded border border-transparent bg-transparent px-1.5 text-xs text-ink hover:border-line focus:border-accent focus:bg-surface focus:outline-none"
                          >
                            <option value="">None</option>
                            {STANDARD_LANDMARKS.map((lm) => (
                              <option key={lm} value={lm}>
                                {lm}
                              </option>
                            ))}
                            {r.lm && !(STANDARD_LANDMARKS as readonly string[]).includes(r.lm) && (
                              <option value={r.lm}>{r.lm}</option>
                            )}
                          </select>
                        </td>
                        <td className="px-1.5 py-1">
                          <select
                            value={r.corner}
                            onChange={(e) =>
                              onEditCell(activeBlock.key, r._id, 'corner', e.target.value)
                            }
                            className="h-8 w-28 rounded border border-transparent bg-transparent px-1.5 text-xs text-ink hover:border-line focus:border-accent focus:bg-surface focus:outline-none"
                          >
                            <option value="">None</option>
                            {CORNER_NAMES.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-1.5 py-1">
                          <input
                            type="text"
                            value={r.time}
                            onChange={(e) =>
                              onEditCell(activeBlock.key, r._id, 'time', e.target.value)
                            }
                            className="h-8 w-36 rounded border border-transparent bg-transparent px-2 font-mono text-xs tabular-nums text-ink hover:border-line focus:border-accent focus:bg-surface focus:outline-none"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
