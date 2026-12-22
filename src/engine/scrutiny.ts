import { blockLabel, fixTimeFormat, normKey, normalizeCorner } from './parsers';
import {
  CORNER_NAMES,
  STANDARD_LANDMARKS,
  type BlockRecord,
  type BlockScrutiny,
  type ChangeLogEntry,
  type CornerName,
  type Issue,
  type ListingRow,
  type ScrutinyRules,
} from './types';

const LANDMARK_ALIASES: Record<(typeof STANDARD_LANDMARKS)[number], string[]> = {
  'Police Station': ['police', 'thana', 'chowki'],
  'Bus Station': ['bus stand', 'bus station', 'bus stop', 'isbt'],
  'Vacant Plot': ['vacant', 'khali'],
  Bank: ['bank', 'sbi', 'hdfc', 'pnb', 'atm'],
  'Cinema Hall': ['cinema', 'talkies', 'theatre'],
  'Railway Track': ['railway', 'rail'],
  Temple: ['mandir', 'temple', 'devi', 'shiv', 'hanuman', 'mata'],
  Mosque: ['masjid', 'mosque', 'jama'],
  Church: ['church', 'girja', 'cathedral'],
  Hospital: ['hospital', 'aspatal', 'clinic', 'dispensary', 'chc', 'phc', 'health'],
  School: ['school', 'vidyalaya', 'college', 'pathshala', 'academy', 'iti'],
};

const LANDMARK_GROUPS: [string, RegExp][] = [
  ['edu', /school|educ|iti\b|institute|college|vidyalaya/i],
  ['bank', /bank|atm/i],
  ['clinic', /clinic|dispens|hospital|phc|health|chc/i],
  ['comm', /communit/i],
  ['bus', /\bbus\b/i],
  ['hostel', /hostel|p\.?g\b/i],
];

const STOP_WORDS = new Set([
  'the',
  'building',
  'bhawan',
  'bhavan',
  'niwas',
  'kothi',
  'house',
  'shop',
  'and',
  'near',
  'on',
  'of',
  'cart',
  'road',
  'excluded',
  'to',
  'at',
  'in',
]);

const GENERIC_POINT =
  /^(the )?(this point|that point|same point|point of start|starting point|start point|(nala|road|path)? ?which is (the )?point of start|(town|ward|block) boundary( near .*)?|boundary of (block|ward)( no\.?)? ?\d+|houses?( on)?( the)? (right|left)( side)?|cart road|road|path|stairs?|nala|nalla|nallah|khad|ward boundary|boundary|bypass|footpath|lane|drain|jungle|forest|(vacant|open|empty|barren) (area|land|plot|space)|vacant)$/i;

const IGNORE_WORDS =
  /\b(nala|khad|drain|vacant|area|plot|land|open|space|empty|barren|jungle|forest|fields?|ground|path|stairs?|road|lane|boundary|bypass|stream|river)\b/i;

function landmarkGroup(s: string): string {
  for (const [g, re] of LANDMARK_GROUPS) {
    if (re.test(s || '')) return g;
  }
  return '';
}

function levenshtein(a: string, b: string): number {
  const dp = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return dp[b.length];
}

export function suggestLandmark(name: string): string {
  const s = (name || '').toLowerCase();
  if (!s) return '';
  const words = s.split(/[^a-z]+/).filter(Boolean);
  for (const lm of STANDARD_LANDMARKS) {
    for (const alias of LANDMARK_ALIASES[lm]) {
      if (alias.includes(' ')) {
        if (s.includes(alias)) return lm;
      } else {
        for (const w of words) {
          if (w === alias || (alias.length >= 5 && w.length >= 4 && levenshtein(w, alias) <= 1)) {
            return lm;
          }
        }
      }
    }
  }
  return '';
}

export function parseCaptureDate(s: string): Date | null {
  const m = (s || '').match(/(\d{1,4})[-\/.](\d{1,2})[-\/.](\d{1,4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return null;
  let y: number, mo: number, d: number;
  if (m[1].length === 4) {
    y = Number(m[1]);
    mo = Number(m[2]);
    d = Number(m[3]);
  } else {
    d = Number(m[1]);
    mo = Number(m[2]);
    y = Number(m[3]);
  }
  if (mo > 12 || mo < 1 || d > 31 || d < 1) return null;
  return new Date(y, mo - 1, d, Number(m[4]), Number(m[5]), Number(m[6] || 0));
}

function tokens(s: string): string[] {
  const raw = (s || '')
    .toLowerCase()
    .replace(/\(.*?\)/g, ' ')
    .split(/[^a-z0-9]+/)
    .filter((x) => x.length > 1);
  const kept = raw.filter((x) => !STOP_WORDS.has(x));
  return kept.length ? kept : raw;
}

function tokenEq(a: string, b: string): boolean {
  return a === b || (a.length >= 5 && b.length >= 5 && levenshtein(a, b) <= 1);
}

export function similarity(a: string, b: string): number {
  const A = tokens(a);
  const B = tokens(b);
  if (!A.length || !B.length) return 0;
  let hit = 0;
  for (const x of A) {
    if (B.some((y) => tokenEq(x, y))) hit++;
  }
  return hit / Math.min(A.length, B.length);
}

export function parseStartPoint(text: string): string {
  const cleaned = (text || '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b(Dr|Mr|Mrs|Ms|Smt|Sh|Shri|St|Prof|Col|Lt|Capt|Gen|Maj|Late|Jr|Sr|[A-Z])\.(?=\s*[A-Za-z])/g, '$1\u0001')
    .replace(/^\W*n?(?:starting|start|beginning)?\s*from\s+/i, '');
  const m = cleaned.match(
    /^(.+?)(?:\s+(?:moving|and moving|going|proceeding|then|along|towards|covering|on the|on|to|upto|up\s*to|till|until)\b|[,.]|$)/i
  );
  return m ? m[1].replace(/\u0001/g, '.').trim().slice(0, 90) : '';
}

export function parseEndPoint(text: string): string {
  const cleaned = (text || '').replace(/\s+/g, ' ').trim().replace(/[.\s]+$/, '');
  let m = cleaned.match(/.*(?:coming\s*up\s*to+|coming\s*upto|up\s*to+|reaching|ending\s+at|till)\s+(.+)$/i);
  if (!m) m = cleaned.match(/.*\bto\s+(?!the\b)(.+)$/i);
  const rawEnd = m ? m[1].replace(/\(.*?\)/g, '').trim().slice(0, 90) : '';
  return rawEnd.replace(/[,;]?\s*\(?\s*\bex\w{0,3}(?:lud|uld|clu)\w*\b.*$/i, '').trim();
}

function rowSignature(r: ListingRow): string {
  return [
    r.house.trim().toLowerCase(),
    r.struct.trim().toLowerCase(),
    r.owner.trim().toLowerCase(),
    r.hhd.trim(),
    r.time.trim(),
  ].join('|');
}

function cornerDirectionsInText(t: string): CornerName[] {
  return CORNER_NAMES.filter((c) => {
    const [a, z] = c.split('-');
    return (
      new RegExp(`\\b${a}[\\s-]*${z}\\b`, 'i').test(t) ||
      new RegExp(`\\b${a}\\s+or\\s+\\w+[\\s-]+${z}\\b`, 'i').test(t)
    );
  });
}

function isGeneralCornerRemark(t: string): boolean {
  return (
    cornerDirectionsInText(t).length === 0 &&
    /not (be )?(tagged|found)|no cor?ner|only|all .*(same|cor?ner)|four cor?ner|[23] cor?ner/i.test(t)
  );
}

export function scrutinizeBlock(
  b: BlockRecord,
  allBlocks: BlockRecord[],
  rules: ScrutinyRules
): BlockScrutiny {
  const issues: Issue[] = [];
  let seq = 0;

  const push = (
    rowIndex: number | null,
    rowId: string | null,
    sev: Issue['sev'],
    category: Issue['category'],
    msg: string,
    opts?: Pick<Issue, 'fixLabel' | 'fixSource' | 'fixAction'>
  ) => {
    const dup = issues.some((x) => x.rowIndex === rowIndex && x.msg === msg && x.sev === sev);
    if (dup) return;
    issues.push({
      id: `${b.key}__${++seq}`,
      blockKey: b.key,
      rowIndex,
      rowId,
      sev,
      category,
      msg,
      fixLabel: opts?.fixLabel,
      fixSource: opts?.fixSource,
      canAutoFix: Boolean(opts?.fixAction),
      fixAction: opts?.fixAction,
    });
  };

  // 1. Metadata cross-fill from matched received boundary record
  if (b.bnd) {
    const metaChecks: [keyof Pick<BlockRecord, 'town' | 'townc' | 'state' | 'statec' | 'dist' | 'distc' | 'obs' | 'user' | 'status'>, string][] = [
      ['town', 'Town name'],
      ['townc', 'Town code'],
      ['state', 'State name'],
      ['dist', 'District name'],
      ['obs', 'Observer name'],
      ['user', 'User ID'],
    ];
    for (const [field, label] of metaChecks) {
      const fromBnd = b.bnd[field];
      if (!b[field] && fromBnd) {
        push(
          null,
          null,
          'warn',
          'Metadata',
          `${label} is missing in listing, available in received boundary record ("${fromBnd}")`,
          {
            fixLabel: `Fill ${label}`,
            fixSource: `Received boundary record (${b.bnd.sourceFile})`,
            fixAction: { type: 'set_block_field', field, value: fromBnd },
          }
        );
      }
    }
  }

  // 2. Duplicate rows check when loaded from multiple files
  const sigCount = new Map<string, number>();
  let exactDupCount = 0;
  for (const r of b.rows) {
    const sig = rowSignature(r);
    const seen = sigCount.get(sig) || 0;
    if (seen > 0 && (r.struct || r.owner || r.house)) exactDupCount++;
    sigCount.set(sig, seen + 1);
  }
  if (b.files.length > 1) {
    push(
      null,
      null,
      'err',
      'Duplicate',
      `Block loaded from ${b.files.length} files (${b.files.join(', ')})${exactDupCount ? ` with ${exactDupCount} exact duplicate row(s)` : ''}`,
      exactDupCount > 0
        ? {
            fixLabel: `Remove ${exactDupCount} duplicate row(s)`,
            fixSource: 'Exact match across received listing rows',
            fixAction: { type: 'remove_duplicate_rows' },
          }
        : undefined
    );
  } else if (exactDupCount > 0) {
    push(null, null, 'warn', 'Duplicate', `${exactDupCount} exact duplicate row(s) detected in listing`, {
      fixLabel: `Remove ${exactDupCount} duplicate row(s)`,
      fixSource: 'Exact match across received listing rows',
      fixAction: { type: 'remove_duplicate_rows' },
    });
  }

  // 3. Row-level checks
  const seenHouses = new Map<string, number>();
  const lmGroups = new Set<string>();
  let totalHouseholds = 0;
  let prevDate: Date | null = null;
  let outOfOrderCount = 0;

  b.rows.forEach((r, i) => {
    // Empty row
    if (!r.struct && !r.owner && !r.house) {
      push(i, r._id, 'err', 'Structure', 'Structure name, owner name, and house number are all empty', {
        fixLabel: 'Remove empty row',
        fixSource: 'Empty row in received listing',
        fixAction: { type: 'remove_empty_row' },
      });
    }

    // Duplicate house number
    if (r.house) {
      const hk = r.house.toLowerCase();
      const first = seenHouses.get(hk);
      if (first !== undefined) {
        push(i, r._id, 'warn', 'Duplicate', `Duplicate house number "${r.house}" (also Row ${first + 1})`);
      } else {
        seenHouses.set(hk, i);
      }
    }

    // Household count
    if (!/^\d+$/.test(r.hhd)) {
      push(i, r._id, 'err', 'Household', `Household count "${r.hhd || 'blank'}" must be a whole number`);
    } else {
      const n = Number(r.hhd);
      totalHouseholds += n;
      if (n > rules.bigStruct) {
        const isGroup =
          /hostel|quarters|flats?\b|apartments?|barrack|dormitor|ashram|orphanage|\bpg\b|hotel|lodge|mess\b/i.test(
            r.struct || ''
          );
        push(
          i,
          r._id,
          isGroup ? 'info' : 'warn',
          'Household',
          `Large household count (${n} in one structure)`
        );
      }
    }

    // Landmark standardization from received structure name
    const suggested = suggestLandmark(r.struct);
    const isStandard = (STANDARD_LANDMARKS as readonly string[]).includes(r.lm);
    if (suggested && !r.lm) {
      push(i, r._id, 'warn', 'Landmark', `Landmark missing; structure name "${r.struct}" suggests ${suggested}`, {
        fixLabel: `Set ${suggested}`,
        fixSource: `Derived from structure name "${r.struct}"`,
        fixAction: { type: 'set_field', field: 'lm', value: suggested },
      });
    } else if (suggested && r.lm && isStandard && r.lm !== suggested) {
      push(i, r._id, 'info', 'Landmark', `Tagged "${r.lm}", structure name suggests "${suggested}"`, {
        fixLabel: `Change to ${suggested}`,
        fixSource: `Derived from structure name "${r.struct}"`,
        fixAction: { type: 'set_field', field: 'lm', value: suggested },
      });
    }
    if (r.lm && !isStandard) {
      const mapped = suggestLandmark(r.lm);
      push(
        i,
        r._id,
        'info',
        'Landmark',
        `Non-standard landmark "${r.lm}"${mapped ? ` (standard: ${mapped})` : ''}`,
        mapped
          ? {
              fixLabel: `Standardize to ${mapped}`,
              fixSource: `Mapped from non-standard value "${r.lm}"`,
              fixAction: { type: 'set_field', field: 'lm', value: mapped },
            }
          : undefined
      );
    }
    if (r.lm) {
      const g = landmarkGroup(r.lm);
      if (g) lmGroups.add(g);
    }

    // Corner label check
    if (r.corner) {
      const normalized = normalizeCorner(r.corner);
      if ((CORNER_NAMES as string[]).includes(normalized) && r.corner !== normalized) {
        push(i, r._id, 'warn', 'Corner', `Corner "${r.corner}" should be "${normalized}"`, {
          fixLabel: `Normalize to ${normalized}`,
          fixSource: `Standardized from "${r.corner}"`,
          fixAction: { type: 'set_field', field: 'corner', value: normalized },
        });
      } else if (!(CORNER_NAMES as string[]).includes(r.corner)) {
        push(i, r._id, 'warn', 'Corner', `Invalid corner point "${r.corner}"`, {
          fixLabel: 'Clear invalid corner',
          fixSource: 'Not a valid cardinal corner label',
          fixAction: { type: 'set_field', field: 'corner', value: '' },
        });
      }
    }

    // Capture time check
    const fixedTime = fixTimeFormat(r.time);
    if (r.time && r.time !== fixedTime) {
      push(i, r._id, 'info', 'Time', `Capture time "${r.time}" missing seconds`, {
        fixLabel: `Format as ${fixedTime}`,
        fixSource: 'Standardized timestamp format (HH:MM:SS)',
        fixAction: { type: 'set_field', field: 'time', value: fixedTime },
      });
    }

    const dt = parseCaptureDate(r.time);
    if (!dt) {
      push(i, r._id, 'err', 'Time', `Capture time missing or unreadable ("${r.time || 'blank'}")`);
    } else if (dt.getFullYear() < 2020) {
      push(i, r._id, 'err', 'Time', `Impossible capture date (${r.time})`);
    } else {
      const hr = dt.getHours() + dt.getMinutes() / 60;
      if (hr < 6 || hr > 19.5) {
        push(i, r._id, 'warn', 'Time', `Unusual capture hour (${r.time})`);
      }
      if (prevDate) {
        const diffMin = (dt.getTime() - prevDate.getTime()) / 60000;
        if (diffMin < 0) outOfOrderCount++;
        else if (diffMin > rules.gapMinutes && dt.toDateString() === prevDate.toDateString()) {
          push(i, r._id, 'info', 'Time', `Gap of ${Math.round(diffMin)} min on same day`);
        }
      }
      prevDate = dt;
    }
  });

  if (outOfOrderCount > 0) {
    push(
      null,
      null,
      'info',
      'Time',
      `${outOfOrderCount} row(s) captured earlier than the previous row`,
      {
        fixLabel: 'Sort rows by capture time',
        fixSource: 'Chronological order of received timestamps',
        fixAction: { type: 'sort_by_time' },
      }
    );
  }

  // 4. Corner points & remarks
  const cpCount: Record<string, number> = {};
  for (const r of b.rows) {
    if ((CORNER_NAMES as string[]).includes(r.corner)) {
      cpCount[r.corner] = (cpCount[r.corner] || 0) + 1;
    }
  }
  const remarks = [
    ...new Set(
      [b.bnd?.other, b.why, ...b.rows.map((r) => r.other)]
        .map((x) => String(x || '').trim())
        .filter((x) => x.length > 3 && (/cor?ner/i.test(x) || /not (a structure|(be )?tagged)/i.test(x)))
    ),
  ];

  const cornerStatus: Record<CornerName, 'ok' | 'missing' | 'remark' | 'duplicate'> = {
    'North-West': 'ok',
    'North-East': 'ok',
    'South-East': 'ok',
    'South-West': 'ok',
  };
  let remarkedCorners = 0;

  for (const c of CORNER_NAMES) {
    const cnt = cpCount[c] || 0;
    if (cnt === 1) {
      cornerStatus[c] = 'ok';
    } else if (cnt > 1) {
      cornerStatus[c] = 'duplicate';
      push(null, null, 'err', 'Corner', `${c} corner is marked on ${cnt} structures`);
    } else {
      const hit = remarks.filter((t) => cornerDirectionsInText(t).includes(c) || isGeneralCornerRemark(t));
      if (hit.length) {
        cornerStatus[c] = 'remark';
        remarkedCorners++;
        push(null, null, 'info', 'Corner', `${c} corner not marked (remark: "${hit.join(' | ')}")`);
      } else {
        cornerStatus[c] = 'missing';
        push(null, null, 'err', 'Corner', `No ${c} corner point in this block (no remark given)`);
      }
    }
  }

  // 5. Block household range rules
  const maxSingle = Math.max(0, ...b.rows.map((r) => (/^\d+$/.test(r.hhd) ? Number(r.hhd) : 0)));
  const wardKey = (x: BlockRecord) => [x.town, x.iv, x.ward].map(normKey).join('|');
  if (totalHouseholds < rules.hhMin) {
    const siblings = allBlocks
      .filter(
        (x) =>
          x.key !== b.key &&
          wardKey(x) === wardKey(b) &&
          x.rows.reduce((s, r) => s + (/^\d+$/.test(r.hhd) ? Number(r.hhd) : 0), 0) < rules.hhMin
      )
      .map((x) => x.block);
    if (siblings.length) {
      push(
        null,
        null,
        'err',
        'Household',
        `Total households ${totalHouseholds} is below ${rules.hhMin}, and so is Block ${siblings.join(', ')} in Ward ${b.ward}`
      );
    } else if (!b.why.trim()) {
      push(
        null,
        null,
        'err',
        'Household',
        `Total households ${totalHouseholds} is below ${rules.hhMin} (remark required if only low block in ward)`
      );
    } else {
      push(null, null, 'info', 'Household', `Total households ${totalHouseholds} below ${rules.hhMin} (remark recorded)`);
    }
  } else if (totalHouseholds > rules.hhMax) {
    if (maxSingle > rules.hhMax) {
      push(
        null,
        null,
        'info',
        'Household',
        `Total households ${totalHouseholds} exceeds ${rules.hhMax}, allowed because one structure has ${maxSingle} households`
      );
    } else {
      push(
        null,
        null,
        'err',
        'Household',
        `Total households ${totalHouseholds} exceeds ${rules.hhMax} (no single structure above ${rules.hhMax})`
      );
    }
  }

  // 6. Boundary vs Listing cross-checks
  if (!b.bnd) {
    push(null, null, 'err', 'Boundary', 'No matching block boundary record found in received files');
  } else {
    const sides: [keyof Pick<typeof b.bnd, 'N' | 'E' | 'S' | 'W'>, string][] = [
      ['N', 'North'],
      ['E', 'East'],
      ['S', 'South'],
      ['W', 'West'],
    ];
    for (const [k, label] of sides) {
      if (!b.bnd[k]) {
        push(null, null, 'err', 'Boundary', `${label} boundary description is empty`);
      }
    }
    const structNames = b.rows.map((r) => r.struct).filter(Boolean);
    for (let i = 0; i < sides.length; i++) {
      const [k, label] = sides[i];
      const [nk, nlabel] = sides[(i + 1) % 4];
      const curText = b.bnd[k];
      const nxtText = b.bnd[nk];
      const endPt = parseEndPoint(curText);
      const startPt = parseStartPoint(nxtText);
      if (curText && nxtText) {
        if (!endPt) {
          push(null, null, 'warn', 'Boundary', `${label} boundary end point could not be read`);
        } else if (startPt && similarity(endPt, startPt) < 0.5) {
          push(
            null,
            null,
            'warn',
            'Boundary',
            `${label} ends at "${endPt}" but ${nlabel} starts at "${startPt}"`
          );
        }
      }

      for (const ptName of [parseStartPoint(curText), endPt]) {
        if (
          !ptName ||
          GENERIC_POINT.test(ptName.trim()) ||
          IGNORE_WORDS.test(ptName) ||
          /\bex\w{0,3}(?:lud|uld|clu)\w*/i.test(ptName)
        ) {
          continue;
        }
        if (tokens(ptName).length && !structNames.some((n) => similarity(ptName, n) >= 0.6)) {
          push(
            null,
            null,
            'warn',
            'Boundary',
            `${label} mentions "${ptName}" not found in listed structures`
          );
        }
      }
    }

    // Auxiliary information cross-check
    const auxGroups = new Set(b.bnd.aux.map(landmarkGroup).filter(Boolean));
    const groupLabels: Record<string, string> = {
      edu: 'School/education',
      bank: 'Banking',
      clinic: 'Clinic/hospital',
      comm: 'Community centre',
      bus: 'Bus station',
      hostel: 'Hostel',
    };
    lmGroups.forEach((g) => {
      if (!auxGroups.has(g)) {
        push(
          null,
          null,
          'warn',
          'Landmark',
          `${groupLabels[g] || g} landmark present in listing but missing in boundary auxiliary info`
        );
      }
    });
    auxGroups.forEach((g) => {
      if (!lmGroups.has(g)) {
        push(
          null,
          null,
          'info',
          'Landmark',
          `Auxiliary info lists ${groupLabels[g] || g} with no matching landmark in listing`
        );
      }
    });

    if (!b.bnd.type.length) {
      push(null, null, 'warn', 'Boundary', 'Type of area is empty in boundary record');
    }
    if (b.bnd.dups > 0) {
      push(
        null,
        null,
        'info',
        'Boundary',
        `${b.bnd.dups} older boundary record(s) ignored; latest timestamp used`
      );
    }
  }

  return {
    blockKey: b.key,
    issues,
    errCount: issues.filter((x) => x.sev === 'err').length,
    warnCount: issues.filter((x) => x.sev === 'warn').length,
    infoCount: issues.filter((x) => x.sev === 'info').length,
    fixableCount: issues.filter((x) => x.canAutoFix).length,
    totalHouseholds,
    cornersMarked: Object.values(cornerStatus).filter((s) => s === 'ok').length,
    remarkedCorners,
    outOfOrderCount,
    cornerStatus,
  };
}

export function scrutinizeAll(
  blocks: BlockRecord[],
  rules: ScrutinyRules
): Map<string, BlockScrutiny> {
  const map = new Map<string, BlockScrutiny>();
  for (const b of blocks) {
    map.set(b.key, scrutinizeBlock(b, blocks, rules));
  }
  return map;
}

/* ---------- Pure Immutable Correction Application ---------- */

function cloneBlock(b: BlockRecord): BlockRecord {
  return {
    ...b,
    files: [...b.files],
    rows: b.rows.map((r) => ({ ...r })),
  };
}

export function applyIssueFix(
  blocks: BlockRecord[],
  issue: Issue
): { blocks: BlockRecord[]; changes: ChangeLogEntry[] } {
  if (!issue.fixAction) return { blocks, changes: [] };
  const idx = blocks.findIndex((b) => b.key === issue.blockKey);
  if (idx < 0) return { blocks, changes: [] };

  const target = cloneBlock(blocks[idx]);
  const changes: ChangeLogEntry[] = [];
  const now = new Date().toISOString();
  const label = blockLabel(target);
  const source = issue.fixSource || 'Received data';
  const act = issue.fixAction;

  if (act.type === 'set_block_field') {
    const before = target[act.field];
    if (before === act.value) return { blocks, changes: [] };
    target[act.field] = act.value;
    changes.push({
      id: `chg_${now}_${Math.random().toString(36).slice(2, 7)}`,
      timestamp: now,
      blockKey: target.key,
      blockLabel: label,
      rowNumber: null,
      field: act.field,
      before: before || '(blank)',
      after: act.value,
      source,
    });
  } else if (act.type === 'set_field' && issue.rowId) {
    const rIdx = target.rows.findIndex((r) => r._id === issue.rowId);
    if (rIdx < 0) return { blocks, changes: [] };
    const before = target.rows[rIdx][act.field];
    if (before === act.value) return { blocks, changes: [] };
    target.rows[rIdx][act.field] = act.value;
    changes.push({
      id: `chg_${now}_${Math.random().toString(36).slice(2, 7)}`,
      timestamp: now,
      blockKey: target.key,
      blockLabel: label,
      rowNumber: rIdx + 1,
      field: act.field,
      before: before || '(blank)',
      after: act.value || '(blank)',
      source,
    });
  } else if (act.type === 'remove_empty_row' && issue.rowId) {
    const rIdx = target.rows.findIndex((r) => r._id === issue.rowId);
    if (rIdx < 0) return { blocks, changes: [] };
    target.rows.splice(rIdx, 1);
    changes.push({
      id: `chg_${now}_${Math.random().toString(36).slice(2, 7)}`,
      timestamp: now,
      blockKey: target.key,
      blockLabel: label,
      rowNumber: rIdx + 1,
      field: 'row',
      before: 'Empty row',
      after: '(removed)',
      source,
    });
  } else if (act.type === 'remove_duplicate_rows') {
    const seen = new Set<string>();
    const kept: ListingRow[] = [];
    let removed = 0;
    target.rows.forEach((r) => {
      const sig = rowSignature(r);
      if ((r.struct || r.owner || r.house) && seen.has(sig)) {
        removed++;
      } else {
        seen.add(sig);
        kept.push(r);
      }
    });
    if (!removed) return { blocks, changes: [] };
    target.rows = kept;
    changes.push({
      id: `chg_${now}_${Math.random().toString(36).slice(2, 7)}`,
      timestamp: now,
      blockKey: target.key,
      blockLabel: label,
      rowNumber: null,
      field: 'duplicates',
      before: `${removed} duplicate row(s)`,
      after: '(removed)',
      source,
    });
  } else if (act.type === 'sort_by_time') {
    const beforeIds = target.rows.map((r) => r._id).join(',');
    target.rows.sort((a, b) => {
      const da = parseCaptureDate(a.time)?.getTime() ?? Number.MAX_SAFE_INTEGER;
      const db = parseCaptureDate(b.time)?.getTime() ?? Number.MAX_SAFE_INTEGER;
      return da - db;
    });
    const afterIds = target.rows.map((r) => r._id).join(',');
    if (beforeIds === afterIds) return { blocks, changes: [] };
    changes.push({
      id: `chg_${now}_${Math.random().toString(36).slice(2, 7)}`,
      timestamp: now,
      blockKey: target.key,
      blockLabel: label,
      rowNumber: null,
      field: 'row_order',
      before: 'Out of chronological order',
      after: 'Sorted by capture time',
      source,
    });
  }

  const next = [...blocks];
  next[idx] = target;
  return { blocks: next, changes };
}

export function applyAllFixes(
  blocks: BlockRecord[],
  rules: ScrutinyRules
): { blocks: BlockRecord[]; changes: ChangeLogEntry[] } {
  let current = blocks.map(cloneBlock);
  const allChanges: ChangeLogEntry[] = [];

  // Run up to 2 passes (e.g. normalize corner/time/landmark, then remove duplicates & sort)
  for (let pass = 0; pass < 2; pass++) {
    const results = scrutinizeAll(current, rules);
    const fixable: Issue[] = [];
    results.forEach((res) => {
      for (const iss of res.issues) {
        if (iss.canAutoFix) fixable.push(iss);
      }
    });
    if (!fixable.length) break;

    let passChanged = 0;
    for (const iss of fixable) {
      const applied = applyIssueFix(current, iss);
      if (applied.changes.length) {
        current = applied.blocks;
        allChanges.push(...applied.changes);
        passChanged += applied.changes.length;
      }
    }
    if (!passChanged) break;
  }

  return { blocks: current, changes: allChanges };
}

export function updateListingCell(
  blocks: BlockRecord[],
  blockKey: string,
  rowId: string,
  field: keyof ListingRow,
  value: string
): { blocks: BlockRecord[]; change: ChangeLogEntry | null } {
  const idx = blocks.findIndex((b) => b.key === blockKey);
  if (idx < 0) return { blocks, change: null };
  const target = cloneBlock(blocks[idx]);
  const rIdx = target.rows.findIndex((r) => r._id === rowId);
  if (rIdx < 0) return { blocks, change: null };

  const before = target.rows[rIdx][field];
  if (before === value) return { blocks, change: null };

  target.rows[rIdx][field] = value;
  const next = [...blocks];
  next[idx] = target;

  return {
    blocks: next,
    change: {
      id: `chg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      blockKey: target.key,
      blockLabel: blockLabel(target),
      rowNumber: rIdx + 1,
      field,
      before: before || '(blank)',
      after: value || '(blank)',
      source: 'Manual edit in workspace',
    },
  };
}
