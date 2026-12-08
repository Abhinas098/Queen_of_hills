// GST Reports (2026-10-04) — B2B / B2C / Nil Rated / HSN-SAC / Document Summary, laid out after the
// client's GST_Reports_Format.xlsx. Company-wide (Room, Restaurant, Bar, Banquet, Other Services).
// All aggregation happens server-side (gstReportController.js + utils/gstReportBuilders.js): this
// page only receives finished report rows, and B2C / Nil Rated drill-down vouchers one page at a
// time — a full-year range never ships every bill to the browser.
// Bar bills carry no GST — reported as Exempted (Nil Rated) but still listed in the HSN summary at
// 0% (user-confirmed 2026-10-04).
import PropTypes from 'prop-types';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import InputAdornment from '@mui/material/InputAdornment';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Tab from '@mui/material/Tab';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Tabs from '@mui/material/Tabs';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';
import Grid from '@mui/system/Grid';

import { gstReportApi } from '../../../api/hotel';
import useAuth from '../../../hooks/useAuth';
import MainCard from '../../../ui-component/cards/MainCard';
import ReportExportMenu from '../../../ui-component/ReportExportMenu';
import { exportMultiSheetExcel, printReport } from '../../../utils/reportExport';

// Teal — same billing/tax color as GuestWiseGstReport.jsx.
const ACCENT = '#00695c';
const HEADER_GRADIENT = 'linear-gradient(135deg, #00695c 0%, #00897b 100%)';
const PAGE_OPTIONS = [10, 50, 100, 'ALL'];

const GST_TABS = [
  { key: 'b2b', label: 'B2B Invoices' },
  { key: 'b2bv', label: 'B2B Vouchers' },
  { key: 'b2c', label: 'B2C Invoices' },
  { key: 'nil', label: 'Nil Rated Invoices' },
  { key: 'hsn', label: 'HSN/SAC Summary' },
  { key: 'docs', label: 'Document Summary' }
];

// ─── helpers ──────────────────────────────────────────────────────────────────
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const fmt = (n) => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function fmtD(dateStr) {
  if (!dateStr) return '—';
  const [y, m, d] = dateStr.split('-');
  return `${d}-${m}-${y}`;
}
function toLocalDateStr(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// ─── column definitions (on-screen, print and Excel share these) ──────────────
const AMT = (key, header) => ({ key, header, align: 'right', width: 14, money: true });
const TAX_COLS = [
  AMT('taxable', 'Taxable Amount'),
  AMT('igst', 'IGST'),
  AMT('cgst', 'CGST'),
  AMT('sgst', 'SGST/UTGST'),
  AMT('cess', 'Cess'),
  AMT('tax', 'Tax Amount')
];

const COLS = {
  b2b: [
    { key: 'gstin', header: 'GSTIN/UIN of Recipient', width: 20 },
    { key: 'partyName', header: 'Party Name', width: 32 },
    { key: 'count', header: 'Voucher Count', align: 'center', width: 10, count: true },
    ...TAX_COLS,
    AMT('invoice', 'Invoice Amount')
  ],
  b2c: [{ key: 'particulars', header: 'Particulars (State - Rate)', width: 26 }, ...TAX_COLS, AMT('invoice', 'Invoice Amount')],
  b2bDetail: [
    { key: 'gstin', header: 'GST No', width: 20 },
    { key: 'partyName', header: 'Party Name', width: 28 },
    { key: 'vchType', header: 'Vch Type', width: 14 },
    { key: 'billNo', header: 'Bill No', width: 18 },
    { key: 'dateFmt', header: 'Bill Date', align: 'center', width: 12 },
    AMT('taxable', 'Taxable Amount'),
    AMT('cgst', 'CGST'),
    AMT('sgst', 'SGST/UTGST'),
    AMT('tax', 'Tax Amount'),
    AMT('invoice', 'Invoice Amount')
  ],
  b2cDetail: [
    { key: 'dateFmt', header: 'Date', align: 'center', width: 12 },
    { key: 'partyName', header: 'Particulars (Party)', width: 28 },
    { key: 'vchType', header: 'Vch Type', width: 14 },
    { key: 'billNo', header: 'Vch No.', width: 18 },
    ...TAX_COLS,
    AMT('invoice', 'Invoice Amount')
  ],
  nil: [{ key: 'label', header: 'Particulars', width: 42 }, AMT('nil', 'Nil Rated'), AMT('exempt', 'Exempted'), AMT('nonGst', 'Non-GST')],
  nilDetail: [
    { key: 'dateFmt', header: 'Date', align: 'center', width: 12 },
    { key: 'partyName', header: 'Particulars (Party)', width: 28 },
    { key: 'vchType', header: 'Vch Type', width: 14 },
    { key: 'billNo', header: 'Vch No.', width: 18 },
    AMT('nil', 'Nil Rated'),
    AMT('exempt', 'Exempted'),
    AMT('nonGst', 'Non-GST'),
    AMT('invoice', 'Invoice Amount')
  ],
  hsn: [
    { key: 'hsn', header: 'HSN/SAC', width: 12 },
    { key: 'desc', header: 'Description', width: 14 },
    { key: 'uqc', header: 'UQC', width: 14 },
    { key: 'qtyFmt', header: 'Quantity', align: 'right', width: 10 },
    AMT('total', 'Total Amount'),
    { key: 'rateFmt', header: 'Tax Rate', align: 'center', width: 9 },
    ...TAX_COLS
  ],
  docs: [
    { key: 'vchType', header: 'Nature of Document', width: 26 },
    { key: 'from', header: 'Vch No. From', width: 20 },
    { key: 'to', header: 'Vch No. To', width: 20 },
    { key: 'count', header: 'Voucher Count', align: 'center', width: 12, count: true },
    { key: 'cancelled', header: 'Cancelled', align: 'center', width: 11, count: true },
    { key: 'net', header: 'Nett Issued', align: 'center', width: 12, count: true }
  ]
};

// Totals over the FULL row set (never just the visible page).
function totalsOf(rows, cols, labelKey) {
  const t = { [labelKey]: 'TOTAL' };
  cols.forEach((c) => {
    if (c.money) t[c.key] = r2(rows.reduce((s, r) => s + (Number(r[c.key]) || 0), 0));
    else if (c.count) t[c.key] = rows.reduce((s, r) => s + (Number(r[c.key]) || 0), 0);
  });
  return t;
}
const cellText = (c, v) => (c.money ? fmt(v) : (v ?? ''));
const excelVal = (c, v) => (c.money ? r2(v) : (v ?? ''));

// Display-only decorations of server rows.
const decorateHsn = (r, section) => ({ ...r, section, desc: '', qtyFmt: r.qty ? r.qty : '', rateFmt: `${r.rate}%` });
const decorateDetail = (d) => ({ ...d, dateFmt: fmtD(d.date) });

// ─── table UI ─────────────────────────────────────────────────────────────────
const HDR = {
  fontWeight: 700,
  fontSize: '0.72rem',
  py: 1,
  px: 1,
  bgcolor: ACCENT,
  color: '#fff !important',
  lineHeight: 1.25,
  whiteSpace: 'nowrap'
};
const CELL = { py: 0.7, px: 1, fontSize: '0.76rem', whiteSpace: 'nowrap' };
const PAGER_BTN = { minWidth: 32, borderRadius: 2, py: 0.3, px: 0.8, fontSize: '0.72rem' };

function ReportTable({ cols, rows, totals, onRowClick, sectioned }) {
  const renderRow = (r, i) => (
    <TableRow
      key={i}
      hover={!!onRowClick}
      onClick={onRowClick ? () => onRowClick(r) : undefined}
      sx={{ cursor: onRowClick ? 'pointer' : 'default', '&:nth-of-type(even)': { bgcolor: alpha(ACCENT, 0.025) } }}
    >
      {cols.map((c) => (
        <TableCell key={c.key} align={c.align || 'left'} sx={CELL}>
          {cellText(c, r[c.key])}
        </TableCell>
      ))}
      {onRowClick && (
        <TableCell sx={{ ...CELL, width: 1 }}>
          <Stack direction="row" alignItems="center" sx={{ color: ACCENT, fontWeight: 700, fontSize: '0.72rem' }}>
            View Vouchers <ChevronRightRoundedIcon sx={{ fontSize: 16 }} />
          </Stack>
        </TableCell>
      )}
    </TableRow>
  );

  // HSN: a section bar (B2B / B2C Supplies) whenever the section changes within the visible page.
  const body = [];
  let prevSection;
  rows.forEach((r, i) => {
    if (sectioned && r.section !== prevSection) {
      prevSection = r.section;
      body.push(
        <TableRow key={`h-${r.section}-${i}`}>
          <TableCell colSpan={cols.length} sx={{ ...CELL, fontWeight: 800, bgcolor: alpha(ACCENT, 0.08), color: ACCENT }}>
            {r.section}
          </TableCell>
        </TableRow>
      );
    }
    body.push(renderRow(r, i));
  });

  return (
    <TableContainer
      component={Paper}
      elevation={0}
      sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, overflowX: 'auto' }}
    >
      <Table size="small" stickyHeader>
        <TableHead>
          <TableRow>
            {cols.map((c) => (
              <TableCell key={c.key} align={c.align || 'left'} sx={HDR}>
                {c.header}
              </TableCell>
            ))}
            {onRowClick && <TableCell sx={HDR}>Drill-down</TableCell>}
          </TableRow>
        </TableHead>
        <TableBody>
          {!rows.length && (
            <TableRow>
              <TableCell colSpan={cols.length + (onRowClick ? 1 : 0)} align="center" sx={{ py: 5, color: 'text.secondary' }}>
                No data for the selected period / filters.
              </TableCell>
            </TableRow>
          )}
          {body}
          {rows.length > 0 && totals && (
            <TableRow>
              {cols.map((c) => (
                <TableCell key={c.key} align={c.align || 'left'} sx={{ ...CELL, fontWeight: 800, bgcolor: alpha(ACCENT, 0.1) }}>
                  {cellText(c, totals[c.key])}
                </TableCell>
              ))}
              {onRowClick && <TableCell sx={{ ...CELL, bgcolor: alpha(ACCENT, 0.1) }} />}
            </TableRow>
          )}
        </TableBody>
      </Table>
    </TableContainer>
  );
}

// Same pagination bar as GuestWiseGstReport.jsx. rpp -1 = ALL.
function Pager({ page, setPage, rpp, setRpp, total }) {
  const totalPages = rpp === -1 ? 1 : Math.max(1, Math.ceil(total / rpp));
  const inactive = { borderColor: 'divider', color: 'text.secondary' };
  const active = { background: HEADER_GRADIENT, color: '#fff' };
  return (
    <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}>
      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" rowGap={0.5}>
        <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
          Rows per page:
        </Typography>
        {PAGE_OPTIONS.map((opt) => {
          const val = opt === 'ALL' ? -1 : opt;
          return (
            <Button
              key={opt}
              size="small"
              variant={rpp === val ? 'contained' : 'outlined'}
              onClick={() => {
                setRpp(val);
                setPage(0);
              }}
              sx={{ ...PAGER_BTN, minWidth: 44, px: 1.2, fontWeight: 700, ...(rpp === val ? active : inactive) }}
            >
              {opt}
            </Button>
          );
        })}
      </Stack>

      {rpp !== -1 && totalPages > 1 && (
        <Stack direction="row" spacing={0.5} alignItems="center" flexWrap="wrap" rowGap={0.5}>
          <Button size="small" variant="outlined" disabled={page === 0} onClick={() => setPage(0)} sx={{ ...PAGER_BTN, ...inactive }}>
            «
          </Button>
          <Button
            size="small"
            variant="outlined"
            disabled={page === 0}
            onClick={() => setPage((p) => p - 1)}
            sx={{ ...PAGER_BTN, ...inactive }}
          >
            ‹
          </Button>
          {Array.from({ length: totalPages }, (_, idx) => idx)
            .filter((idx) => idx === 0 || idx === totalPages - 1 || Math.abs(idx - page) <= 1)
            .reduce((acc, idx, i, arr) => {
              if (i > 0 && idx - arr[i - 1] > 1) acc.push('…');
              acc.push(idx);
              return acc;
            }, [])
            .map((item, i) =>
              item === '…' ? (
                <Typography key={`e-${i}`} sx={{ fontSize: '0.72rem', color: 'text.disabled', px: 0.5 }}>
                  …
                </Typography>
              ) : (
                <Button
                  key={item}
                  size="small"
                  variant={item === page ? 'contained' : 'outlined'}
                  onClick={() => setPage(item)}
                  sx={{ ...PAGER_BTN, fontWeight: 700, ...(item === page ? active : inactive) }}
                >
                  {item + 1}
                </Button>
              )
            )}
          <Button
            size="small"
            variant="outlined"
            disabled={page >= totalPages - 1}
            onClick={() => setPage((p) => p + 1)}
            sx={{ ...PAGER_BTN, ...inactive }}
          >
            ›
          </Button>
          <Button
            size="small"
            variant="outlined"
            disabled={page >= totalPages - 1}
            onClick={() => setPage(totalPages - 1)}
            sx={{ ...PAGER_BTN, ...inactive }}
          >
            »
          </Button>
          <Typography variant="caption" color="text.secondary" sx={{ ml: 1 }}>
            {page * rpp + 1}–{Math.min((page + 1) * rpp, total)} of {total}
          </Typography>
        </Stack>
      )}
      {(rpp === -1 || totalPages <= 1) && (
        <Typography variant="caption" color="text.secondary">
          Showing all {total} records
        </Typography>
      )}
    </Stack>
  );
}

// ─── page ─────────────────────────────────────────────────────────────────────
// scope "restaurant" is the restaurant menu's copy: food and bar bills only.
const SCOPES = {
  hotel: { api: gstReportApi('/api/v1/hotel/gst-reports'), path: '/hotel/report/gst', title: 'GST Reports', file: 'gst-reports' },
  restaurant: { api: gstReportApi('/api/v1/reports/gst'), path: '/report/gst', title: 'Restaurant GST Reports', file: 'restaurant-gst-reports' }
};

export default function GstReports({ scope = 'hotel' }) {
  const { api, path, title, file } = SCOPES[scope];
  const { tab: tabParam } = useParams();
  const navigate = useNavigate();
  const { printConfig } = useAuth();
  const tab = GST_TABS.some((t) => t.key === tabParam) ? tabParam : 'b2b';

  const today = toLocalDateStr(new Date());
  const firstOfMonth = today.slice(0, 8) + '01';

  const [fromDate, setFromDate] = useState(firstOfMonth);
  const [toDate, setToDate] = useState(today);
  const [partySearch, setPartySearch] = useState('');
  const [partyQuery, setPartyQuery] = useState('');
  const [vchFilter, setVchFilter] = useState('ALL');
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [refreshTick, setRefreshTick] = useState(0);
  // One-shot: only the fetch triggered by the Refresh button bypasses the server cache.
  const forceFresh = useRef(false);
  const [exporting, setExporting] = useState(false);
  // Drill-down target: { kind: 'b2b', key: gstin, label } | { kind: 'b2c', key: rate, label } | { kind: 'nil', key: category, label } | null
  const [drill, setDrill] = useState(null);
  const [detail, setDetail] = useState({ rows: [], total: 0, totals: {} });
  const [detailLoading, setDetailLoading] = useState(false);
  const [page, setPage] = useState(0);
  const [rpp, setRpp] = useState(50);

  const datesValid = !!fromDate && !!toDate && fromDate <= toDate;
  // Shared query params — the same filters drive the summary, drill-down and export calls.
  const baseParams = useMemo(
    () => ({ dateFrom: fromDate, dateTo: toDate, party: partyQuery || undefined, vchType: vchFilter === 'ALL' ? undefined : vchFilter }),
    [fromDate, toDate, partyQuery, vchFilter]
  );

  // Party search is typed — wait for a pause before asking the server.
  useEffect(() => {
    const t = setTimeout(() => setPartyQuery(partySearch.trim()), 400);
    return () => clearTimeout(t);
  }, [partySearch]);

  useEffect(() => {
    if (!datesValid) return undefined;
    let cancelled = false;
    setLoading(true);
    setError('');
    const fresh = forceFresh.current;
    forceFresh.current = false;
    api.summary({ ...baseParams, ...(fresh ? { fresh: 1 } : {}) })
      .then((res) => {
        if (!cancelled) setSummary(res);
      })
      .catch((e) => {
        if (!cancelled) setError(e?.message || 'Failed to load GST reports');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [api, baseParams, datesValid, refreshTick]);

  // Back to page 1 whenever what's being listed changes.
  useEffect(() => {
    setPage(0);
  }, [tab, drill, baseParams]);
  useEffect(() => {
    setDrill(null);
  }, [tab]);

  // B2B Vouchers tab — all B2B invoices individually, server-paged (reuses drill detail state).
  useEffect(() => {
    if (tab !== 'b2bv' || drill || !datesValid) return undefined;
    let cancelled = false;
    setDetailLoading(true);
    api.details({ ...baseParams, kind: 'b2b', key: 'all', page, limit: rpp === -1 ? 0 : rpp })
      .then((res) => {
        if (!cancelled) setDetail({ rows: (res?.rows || []).map(decorateDetail), total: res?.total || 0, totals: res?.totals || {} });
      })
      .catch((e) => { if (!cancelled) setError(e?.message || 'Failed to load B2B vouchers'); })
      .finally(() => { if (!cancelled) setDetailLoading(false); });
    return () => { cancelled = true; };
  }, [api, tab, drill, page, rpp, baseParams, datesValid, refreshTick]);

  // Drill-down vouchers are paginated by the server.
  useEffect(() => {
    if (!drill || !datesValid) return undefined;
    let cancelled = false;
    setDetailLoading(true);
    api.details({ ...baseParams, kind: drill.kind, key: drill.key, page, limit: rpp === -1 ? 0 : rpp })
      .then((res) => {
        if (!cancelled) setDetail({ rows: (res?.rows || []).map(decorateDetail), total: res?.total || 0, totals: res?.totals || {} });
      })
      .catch((e) => {
        if (!cancelled) setError(e?.message || 'Failed to load vouchers');
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [api, drill, page, rpp, baseParams, datesValid, refreshTick]);

  const gstRegistered = summary?.gstRegistered !== false;
  const company = summary?.company || {};
  const stateLabel = company.stateName || 'Local';
  const vchTypes = summary?.vchTypes || [];

  const b2b = useMemo(() => summary?.b2b || [], [summary]);
  const b2cSummary = useMemo(
    () => (summary?.b2cSummary || []).map((r) => ({ ...r, particulars: `${stateLabel} - ${r.rate}%` })),
    [summary, stateLabel]
  );
  const nilSummary = useMemo(() => summary?.nilSummary || [], [summary]);
  const hsnRows = useMemo(
    () => [
      ...(summary?.hsn?.B2B || []).map((r) => decorateHsn(r, 'B2B Supplies')),
      ...(summary?.hsn?.B2C || []).map((r) => decorateHsn(r, 'B2C Supplies'))
    ],
    [summary]
  );
  const docs = useMemo(() => summary?.docs || [], [summary]);

  const period = `${fmtD(fromDate)} to ${fmtD(toDate)}`;
  const subtitle = `${company.name || ''}${company.gstin ? `   GSTIN: ${company.gstin}` : ''}   Period: ${period}`.trim();

  // What's on screen right now. `rows` = full set for client-paged views; `paged` marks the views
  // whose rows come one page at a time from the server (drill-downs).
  const view = useMemo(() => {
    if (drill) {
      const cols = drill.kind === 'b2b' ? COLS.b2bDetail : drill.kind === 'b2c' ? COLS.b2cDetail : COLS.nilDetail;
      const title =
        drill.kind === 'b2b' ? `B2B Invoices — ${drill.label}` :
        drill.kind === 'b2c' ? `B2C Invoices — ${drill.label}` :
        `Nil Rated / Exempted — ${drill.label}`;
      return {
        title,
        cols,
        rows: detail.rows,
        total: detail.total,
        totals: { dateFmt: 'TOTAL', ...detail.totals },
        paged: true
      };
    }
    if (tab === 'b2b')
      return { title: 'B2B Invoices', cols: COLS.b2b, rows: b2b, totals: totalsOf(b2b, COLS.b2b, 'gstin'), paginate: true, drillable: true };
    if (tab === 'b2bv')
      return { title: 'B2B Invoices — All Vouchers', cols: COLS.b2bDetail, rows: detail.rows, total: detail.total, totals: { dateFmt: 'TOTAL', ...detail.totals }, paged: true };
    if (tab === 'b2c')
      return {
        title: 'B2C (Small) Invoices',
        cols: COLS.b2c,
        rows: b2cSummary,
        totals: totalsOf(b2cSummary, COLS.b2c, 'particulars'),
        drillable: true
      };
    if (tab === 'nil')
      return {
        title: 'Nil Rated Invoices',
        cols: COLS.nil,
        rows: nilSummary,
        totals: totalsOf(nilSummary, COLS.nil, 'label'),
        drillable: true
      };
    if (tab === 'hsn')
      return {
        title: 'HSN/SAC Summary (B2B - B2C Supplies)',
        cols: COLS.hsn,
        rows: hsnRows,
        totals: totalsOf(hsnRows, COLS.hsn, 'hsn'),
        paginate: true,
        sectioned: true
      };
    return { title: 'Document Summary', cols: COLS.docs, rows: docs, totals: totalsOf(docs, COLS.docs, 'vchType') };
  }, [tab, drill, detail, b2b, b2cSummary, nilSummary, hsnRows, docs]);

  const visibleRows = view.paginate && rpp !== -1 ? view.rows.slice(page * rpp, page * rpp + rpp) : view.rows;
  const rowCount = view.paged ? view.total : view.rows.length;

  function handleRowClick(r) {
    if (tab === 'b2b') setDrill({ kind: 'b2b', key: r.gstin, label: r.partyName });
    else if (tab === 'b2c') setDrill({ kind: 'b2c', key: r.rate, label: `${stateLabel} (${r.rate}%)` });
    else if (tab === 'nil') setDrill({ kind: 'nil', key: r.key, label: r.label });
  }

  // PDF = the current view in full (a drill-down's every page, not just the visible one).
  async function handleExportPdf() {
    let rows = view.rows;
    if (view.paged) {
      setExporting(true);
      try {
        const pdfKind = drill ? drill.kind : 'b2b';
        const pdfKey  = drill ? drill.key  : 'all';
        const res = await api.details({ ...baseParams, kind: pdfKind, key: pdfKey, page: 0, limit: 0 });
        rows = (res?.rows || []).map(decorateDetail);
      } catch (e) {
        setError(e?.message || 'Failed to load vouchers');
        return;
      } finally {
        setExporting(false);
      }
    }
    const toArr = (r) => view.cols.map((c) => cellText(c, r[c.key]));
    printReport({
      printConfig,
      title: view.title,
      subtitle,
      columns: [...(view.sectioned ? [{ header: 'Section' }] : []), ...view.cols.map((c) => ({ header: c.header, align: c.align }))],
      rows: rows.map((r) => [...(view.sectioned ? [r.section] : []), ...toArr(r)]),
      totalsRow: view.totals ? [...(view.sectioned ? [''] : []), ...toArr(view.totals)] : undefined,
      accent: ACCENT,
      ...(view.sectioned ? { groupByColumnIndex: 0 } : {})
    });
  }

  // Whole workbook, one tab per report (+ voucher-level detail tabs), like the format file.
  async function handleExportExcel() {
    setExporting(true);
    try {
      const full = await api.export(baseParams);
      const b2bDetails = (full?.b2bDetails || []).map(decorateDetail);
      const b2cDetails = (full?.b2cDetails || []).map((d) => ({ ...decorateDetail(d), particulars: `${stateLabel} - ${d.rate}%` }));
      const catLabel = Object.fromEntries(nilSummary.map((c) => [c.key, c.label]));
      const nilDetails = (full?.nilDetails || []).map((d) => ({ ...decorateDetail(d), catLabel: catLabel[d.category] || '' }));

      const xCols = (cols) => cols.map((c) => ({ header: c.header, key: c.key, width: c.width, align: c.align }));
      const xRows = (rows, cols) => rows.map((r) => Object.fromEntries(cols.map((c) => [c.key, excelVal(c, r[c.key])])));
      const sheet = (sheetName, title, sections) => ({ sheetName, title, subtitle, sections });
      const sec = (heading, cols, rows, labelKey) => ({
        heading,
        columns: xCols(cols),
        rows: xRows(rows, cols),
        totalsRow: xRows([totalsOf(rows, cols, labelKey)], cols)[0]
      });
      const b2cDetCols = [{ key: 'particulars', header: 'State - Rate', width: 18 }, ...COLS.b2cDetail];
      const nilDetCols = [{ key: 'catLabel', header: 'Particulars', width: 40 }, ...COLS.nilDetail];
      const hsnB2B = hsnRows.filter((r) => r.section === 'B2B Supplies');
      const hsnB2C = hsnRows.filter((r) => r.section === 'B2C Supplies');

      await exportMultiSheetExcel({
        fileName: `${file}-${fromDate}_to_${toDate}.xlsx`,
        sheets: [
          sheet('B2B Invoices', 'B2B INVOICES', [sec('B2B Invoices', COLS.b2b, b2b, 'gstin')]),
          sheet('B2B Details', 'B2B INVOICES — VOUCHERS', [sec('B2B Vouchers', COLS.b2bDetail, b2bDetails, 'dateFmt')]),
          sheet('B2C Summary', 'B2C (SMALL) INVOICES', [sec('B2C Summary', COLS.b2c, b2cSummary, 'particulars')]),
          sheet('B2C Details', 'B2C INVOICES — VOUCHERS', [sec('B2C Vouchers', b2cDetCols, b2cDetails, 'particulars')]),
          sheet('Nil Rated Summary', 'NIL RATED INVOICES', [sec('Nil Rated Summary', COLS.nil, nilSummary, 'label')]),
          sheet('Nil Rated Details', 'NIL RATED / EXEMPTED / NON-GST — VOUCHERS', [
            sec('Nil Rated Vouchers', nilDetCols, nilDetails, 'catLabel')
          ]),
          sheet('HSN-SAC Summary', 'HSN/SAC SUMMARY (B2B - B2C SUPPLIES)', [
            sec('B2B Supplies', COLS.hsn, hsnB2B, 'hsn'),
            sec('B2C Supplies', COLS.hsn, hsnB2C, 'hsn')
          ]),
          sheet('Document Summary', 'DOCUMENT SUMMARY', [sec('Invoices for Outward Supply', COLS.docs, docs, 'vchType')])
        ]
      });
    } catch (e) {
      setError(e?.message || 'Export failed');
    } finally {
      setExporting(false);
    }
  }

  async function handleDownloadMissingHsn() {
    setExporting(true);
    try {
      const blob = await api.missingHsnCsv();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = 'missing-hsn-items.csv'; a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(e?.message || 'Download failed');
    } finally {
      setExporting(false);
    }
  }

  const fieldSx = { '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } };
  const label = (t) => (
    <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
      {t}
    </Typography>
  );
  const busy = loading || (view.paged && detailLoading);
  const showPager = view.paged || view.paginate;

  return (
    <Box sx={{ mx: { xs: -2, sm: -3, md: -3 }, px: { xs: 1, sm: 1.5, md: 2 } }}>
      <MainCard
        border
        boxShadow
        title={title}
        secondary={
          gstRegistered && (
            <Stack direction="row" spacing={1} alignItems="center">
              <Button
                size="small"
                variant="outlined"
                startIcon={<RefreshRoundedIcon />}
                disabled={loading || !datesValid}
                onClick={() => {
                  forceFresh.current = true;
                  setRefreshTick((t) => t + 1);
                }}
                sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 700, color: ACCENT, borderColor: alpha(ACCENT, 0.4) }}
              >
                Refresh
              </Button>
              <Button
                size="small"
                variant="outlined"
                disabled={exporting}
                onClick={handleDownloadMissingHsn}
                sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 700, color: ACCENT, borderColor: alpha(ACCENT, 0.4) }}
              >
                Missing HSN ↓
              </Button>
              <ReportExportMenu
                disabled={loading || !summary}
                exporting={exporting}
                onExportPdf={handleExportPdf}
                onExportExcel={handleExportExcel}
                sx={{ background: HEADER_GRADIENT }}
              />
            </Stack>
          )
        }
      >
        <Stack spacing={2}>
          {/* ── Company / period strip ── */}
          <Box sx={{ background: HEADER_GRADIENT, borderRadius: 2.5, px: { xs: 2, sm: 2.5 }, py: 1.5 }}>
            <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', rowGap: 0.75 }} alignItems="center">
              <Typography sx={{ color: '#fff', fontWeight: 800, fontSize: 15, mr: 1 }}>{company.name || 'Company'}</Typography>
              {company.gstin && (
                <Chip
                  size="small"
                  label={`GSTIN: ${company.gstin}`}
                  sx={{ bgcolor: 'rgba(255,255,255,0.15)', color: '#fff', fontWeight: 700 }}
                />
              )}
              <Chip size="small" label={`Period: ${period}`} sx={{ bgcolor: 'rgba(255,255,255,0.15)', color: '#fff', fontWeight: 700 }} />
            </Stack>
          </Box>

          {/* ── Filters ── */}
          <Paper elevation={0} sx={{ p: { xs: 1.5, sm: 2 }, borderRadius: 2.5, border: '1px solid', borderColor: 'divider' }}>
            <Grid container spacing={1.5} alignItems="flex-end">
              <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                <Stack spacing={0.5}>
                  {label('Date From')}
                  <TextField
                    fullWidth
                    size="small"
                    type="date"
                    value={fromDate}
                    onChange={(e) => setFromDate(e.target.value)}
                    InputLabelProps={{ shrink: true }}
                    sx={fieldSx}
                  />
                </Stack>
              </Grid>
              <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                <Stack spacing={0.5}>
                  {label('Date To')}
                  <TextField
                    fullWidth
                    size="small"
                    type="date"
                    value={toDate}
                    onChange={(e) => setToDate(e.target.value)}
                    InputLabelProps={{ shrink: true }}
                    sx={fieldSx}
                  />
                </Stack>
              </Grid>
              <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                <Stack spacing={0.5}>
                  {label('Party Name / GSTIN')}
                  <TextField
                    fullWidth
                    size="small"
                    placeholder="Search party…"
                    value={partySearch}
                    onChange={(e) => setPartySearch(e.target.value)}
                    InputProps={{
                      startAdornment: (
                        <InputAdornment position="start">
                          <SearchRoundedIcon sx={{ fontSize: 18 }} />
                        </InputAdornment>
                      )
                    }}
                    sx={fieldSx}
                  />
                </Stack>
              </Grid>
              <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                <Stack spacing={0.5}>
                  {label('Voucher Type')}
                  <TextField select fullWidth size="small" value={vchFilter} onChange={(e) => setVchFilter(e.target.value)} sx={fieldSx}>
                    <MenuItem value="ALL">All Voucher Types</MenuItem>
                    {vchTypes.map((t) => (
                      <MenuItem key={t} value={t}>
                        {t}
                      </MenuItem>
                    ))}
                  </TextField>
                </Stack>
              </Grid>
            </Grid>
            {!datesValid && (
              <Typography variant="caption" color="error" sx={{ mt: 1, display: 'block' }}>
                Date From must not be after Date To.
              </Typography>
            )}
          </Paper>

          {/* ── Report tabs ── */}
          <Tabs
            value={tab}
            onChange={(_, v) => navigate(`${path}/${v}`)}
            variant="scrollable"
            scrollButtons="auto"
            allowScrollButtonsMobile
            sx={{
              borderBottom: '1px solid',
              borderColor: 'divider',
              '& .MuiTab-root': { textTransform: 'none', fontWeight: 700, minHeight: 44 },
              '& .Mui-selected': { color: `${ACCENT} !important` },
              '& .MuiTabs-indicator': { bgcolor: ACCENT }
            }}
          >
            {GST_TABS.map((t) => (
              <Tab key={t.key} value={t.key} label={t.label} />
            ))}
          </Tabs>

          {summary?.platformSales?.count > 0 && (
            <Alert severity="info">
              {summary.platformSales.count} online bill(s) worth ₹{summary.platformSales.value.toLocaleString('en-IN')} had their GST paid by the
              platform (section 9(5)). They are not in the taxable figures below; they are counted in the Document Summary.
            </Alert>
          )}
          {summary?.adjustedBills > 0 && (
            <Alert severity="warning">
              {summary.adjustedBills} bill(s) were charged a different tax than today&apos;s Stock Group rates give. The tax on the bill is reported.
            </Alert>
          )}

          {error && (
            <Alert severity="error" onClose={() => setError('')}>
              {error}
            </Alert>
          )}

          {!gstRegistered ? (
            <Alert severity="info">This company is not GST registered, so GST reports do not apply.</Alert>
          ) : (
            <Stack spacing={1.5}>
              <Stack direction="row" alignItems="center" spacing={1} sx={{ flexWrap: 'wrap', rowGap: 1 }}>
                {drill && (
                  <Button
                    size="small"
                    startIcon={<ArrowBackRoundedIcon />}
                    onClick={() => setDrill(null)}
                    sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 700, color: ACCENT }}
                  >
                    Back to {drill.kind === 'b2c' ? 'B2C Summary' : 'Nil Rated Summary'}
                  </Button>
                )}
                <Typography sx={{ fontWeight: 800, fontSize: 15, color: ACCENT }}>{view.title}</Typography>
                <Chip
                  size="small"
                  label={`${rowCount} row${rowCount !== 1 ? 's' : ''}`}
                  sx={{ fontWeight: 700, bgcolor: alpha(ACCENT, 0.1), color: ACCENT }}
                />
                {busy && <CircularProgress size={16} sx={{ color: ACCENT }} />}
              </Stack>

              {busy && !summary ? (
                <Stack alignItems="center" sx={{ py: 6 }}>
                  <CircularProgress size={28} sx={{ color: ACCENT }} />
                </Stack>
              ) : (
                <Box sx={{ opacity: busy ? 0.55 : 1, transition: 'opacity .15s' }}>
                  <ReportTable
                    cols={view.cols}
                    rows={visibleRows}
                    totals={view.totals}
                    sectioned={view.sectioned}
                    onRowClick={view.drillable ? handleRowClick : undefined}
                  />
                </Box>
              )}

              {showPager && <Pager page={page} setPage={setPage} rpp={rpp} setRpp={setRpp} total={rowCount} />}
              {view.drillable && (
                <Typography variant="caption" color="text.secondary">
                  Click a row to view its vouchers.
                </Typography>
              )}
              {tab === 'nil' && !drill && (
                <Typography variant="caption" color="text.secondary">
                  Bar bills carry no GST and are reported as Exempted supplies.
                </Typography>
              )}
            </Stack>
          )}
        </Stack>
      </MainCard>
    </Box>
  );
}

GstReports.propTypes = { scope: PropTypes.oneOf(['hotel', 'restaurant']) };
