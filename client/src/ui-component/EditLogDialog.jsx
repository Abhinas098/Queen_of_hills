// Shared Edit Log viewer (2026-11-02, user request) — replaces the 7 near-identical
// EditLogDialog components that used to be duplicated per-file (BillingRegister, HotelBilling,
// BanquetInvoice, BanquetReservationsList, BookingRegisterReport, CancelKotReport, KotRegister).
// Redesigned to a Tally-style "Edit Log" two-screen flow: a version list (Version / Activity /
// Username / Date & Time), and — on clicking a version — a "Differences Between Edit Log
// Versions" screen comparing that version against the one before it, field by field, with a
// Back button to return to the list. Every entry's `summary` already encodes "Label: old → new"
// pairs (server/utils/editSummary.js's buildEditSummary) for manual edits, which is what the
// diff table below parses — system entries (e.g. "Bill created", "Settled via UPI") have no
// field-level before/after and are shown as a plain activity line instead.

import { useEffect, useState } from 'react';

import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import HistoryRoundedIcon from '@mui/icons-material/HistoryRounded';
import PersonRoundedIcon from '@mui/icons-material/PersonRounded';
import Box from '@mui/material/Box';
import Dialog from '@mui/material/Dialog';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';

const RESAVE_FALLBACK = 'Bill edited (no field changes detected)';

function fmtDT(dateVal) {
  if (!dateVal) return '—';
  return new Date(dateVal).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' });
}

// Audit text must never carry an order number (2026-12-08, client requirement) — records
// saved before that rule named the separate-bar-bill orders inline; clean them at display
// time so no audit view shows an order number (server also sanitizes its responses).
function cleanAuditText(summary) {
  return String(summary || '')
    .replace(/Drinks moved to \S+ for a separate bar bill/g, 'Drinks moved to a separate bar bill')
    .replace(/Drinks of \S+, billed separately/g, 'Drinks billed separately');
}

// Splits a buildEditSummary() string into rows. A segment with " → " is a real field diff
// (label/prev/curr); anything else (ref/array-type changes like "GSTIN changed", or a plain
// system message like "Bill created") is kept as a single descriptive line.
function parseSummaryRows(summary) {
  summary = cleanAuditText(summary);
  const segments = String(summary || '').split('; ').filter(Boolean);
  return segments.map((seg) => {
    const colonIdx = seg.indexOf(':');
    const label = colonIdx > -1 ? seg.slice(0, colonIdx).trim() : null;
    const rest  = colonIdx > -1 ? seg.slice(colonIdx + 1).trim() : seg;
    const arrowIdx = rest.indexOf(' → ');
    if (label && arrowIdx > -1) {
      return { label, prev: rest.slice(0, arrowIdx).trim(), curr: rest.slice(arrowIdx + 3).trim() };
    }
    return { label: label || 'Note', prev: null, curr: rest };
  });
}

function activityOf(entry, isFirst) {
  if (!entry) return null;
  if (entry.summary === RESAVE_FALLBACK) return 'Resaved (No changes)';
  return isFirst ? 'Created' : 'Altered';
}

function VersionMeta({ version, entry, isFirst, align = 'left' }) {
  if (!entry) {
    return (
      <Stack spacing={0.4} sx={{ alignItems: align === 'right' ? 'flex-end' : 'flex-start' }}>
        <Typography sx={{ fontSize: 11, fontWeight: 800, color: 'text.disabled', letterSpacing: 0.3 }}>
          VERSION: NOT AVAILABLE
        </Typography>
      </Stack>
    );
  }
  return (
    <Stack spacing={0.4} sx={{ alignItems: align === 'right' ? 'flex-end' : 'flex-start' }}>
      <Typography sx={{ fontSize: 11, fontWeight: 800, color: 'primary.main', letterSpacing: 0.3 }}>
        VERSION {version}
      </Typography>
      <Typography sx={{ fontSize: 13, fontWeight: 700 }}>{activityOf(entry, isFirst)}</Typography>
      <Stack direction="row" spacing={0.6} alignItems="center" sx={{ flexWrap: 'wrap', justifyContent: align === 'right' ? 'flex-end' : 'flex-start' }}>
        <PersonRoundedIcon sx={{ fontSize: 13, color: 'text.disabled' }} />
        <Typography sx={{ fontSize: 11.5, color: 'text.secondary', fontWeight: 600 }}>{entry.by || 'Unknown'}</Typography>
      </Stack>
      <Typography sx={{ fontSize: 11, color: 'text.disabled' }}>{fmtDT(entry.at)}</Typography>
    </Stack>
  );
}

function DiffScreen({ entries, index, onBack }) {
  const curr = entries[index];
  if (!curr) return null;
  const prev      = index > 0 ? entries[index - 1] : null;
  const isFirst   = index === 0;
  const rows      = parseSummaryRows(curr.summary);
  const hasDiff   = rows.some((r) => r.prev !== null);
  // A truly bare system message ("Bill created" with no field data, "Payment collected", ...)
  // parses down to one unlabeled row — that alone gets the plain banner treatment. Everything
  // else (a real field dump, whether diffed or not) gets the Particulars table below.
  const isPlainNote = rows.length === 1 && rows[0].label === 'Note';

  return (
    <Box>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 2 }}>
        <IconButton size="small" onClick={onBack} sx={{ bgcolor: 'action.hover', borderRadius: 2 }}>
          <ArrowBackRoundedIcon fontSize="small" />
        </IconButton>
        <Typography sx={{ fontSize: 13.5, fontWeight: 800 }}>
          {isFirst ? `Version ${index + 1}` : `Differences — Version ${index} → Version ${index + 1}`}
        </Typography>
      </Stack>

      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={2}
        sx={{ p: 2, mb: 2, borderRadius: 3, bgcolor: '#fff', border: '1px solid', borderColor: 'divider' }}
      >
        <Box sx={{ flex: 1 }}>
          <VersionMeta version={index} entry={prev} isFirst={false} />
        </Box>
        <Box sx={{ flex: 1, textAlign: { xs: 'left', sm: 'right' } }}>
          <VersionMeta version={index + 1} entry={curr} isFirst={isFirst} align="right" />
        </Box>
      </Stack>

      {isPlainNote ? (
        <Box sx={{ p: 2.5, borderRadius: 3, bgcolor: '#fff', border: '1px solid', borderColor: 'divider' }}>
          <Typography sx={{ fontSize: 13 }}>{rows[0].curr}</Typography>
        </Box>
      ) : (
        <TableContainer sx={{ borderRadius: 3, border: '1px solid', borderColor: 'divider', bgcolor: '#fff' }}>
          <Table size="small">
            <TableHead>
              <TableRow sx={{ '& th': { bgcolor: 'grey.100', fontWeight: 800, fontSize: 11.5 } }}>
                <TableCell>Particulars</TableCell>
                {hasDiff && <TableCell>Previous Value</TableCell>}
                <TableCell>{hasDiff ? 'Current Value' : 'Value'}</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((r, i) => (
                <TableRow key={i} sx={{ bgcolor: r.prev !== null ? alpha('#ffb300', 0.08) : 'transparent' }}>
                  <TableCell sx={{ fontSize: 12.5, fontWeight: 700 }}>{r.label}</TableCell>
                  {hasDiff && (
                    <TableCell sx={{ fontSize: 12.5, color: r.prev !== null ? 'error.main' : 'text.disabled' }}>
                      {r.prev !== null ? r.prev : '—'}
                    </TableCell>
                  )}
                  <TableCell sx={{ fontSize: 12.5, color: r.prev !== null ? 'success.main' : 'text.primary', fontWeight: r.prev !== null ? 700 : 400 }}>
                    {r.curr}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </Box>
  );
}

function ListScreen({ entries, onSelect }) {
  if (entries.length === 0) {
    return (
      <Box sx={{ py: 5, textAlign: 'center' }}>
        <HistoryRoundedIcon sx={{ fontSize: 40, color: 'text.disabled', mb: 1 }} />
        <Typography color="text.secondary">No edits recorded yet</Typography>
      </Box>
    );
  }
  return (
    <TableContainer sx={{ borderRadius: 3, border: '1px solid', borderColor: 'divider', bgcolor: '#fff' }}>
      <Table size="small">
        <TableHead>
          <TableRow sx={{ '& th': { bgcolor: 'grey.100', fontWeight: 800, fontSize: 11.5 } }}>
            <TableCell width={72}>Version</TableCell>
            <TableCell>Activity</TableCell>
            <TableCell>Username</TableCell>
            <TableCell>Date &amp; Time</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {entries.map((e, i) => {
            const version = i + 1;
            return (
              <TableRow
                key={i}
                hover
                onClick={() => onSelect(i)}
                sx={{ cursor: 'pointer', '&:last-of-type td': { borderBottom: 0 } }}
              >
                <TableCell sx={{ fontSize: 12.5, fontWeight: 700 }}>{version}</TableCell>
                <TableCell sx={{ fontSize: 12.5 }}>{activityOf(e, i === 0)}</TableCell>
                <TableCell sx={{ fontSize: 12.5 }}>{e.by || 'Unknown'}</TableCell>
                <TableCell sx={{ fontSize: 12.5, whiteSpace: 'nowrap' }}>{fmtDT(e.at)}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}

export default function EditLogDialog({
  open,
  onClose,
  entries: entriesProp,
  title = 'Edit Log',
  subtitle,
  icon: Icon = HistoryRoundedIcon,
  gradient = 'linear-gradient(135deg, #263238 0%, #37474f 100%)',
}) {
  const theme    = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  // Chronological order (oldest first) — matches how each controller's pushEditLog() appends,
  // so index + 1 is a stable "Version N" number. The list below displays them newest-first.
  const entries = Array.isArray(entriesProp) ? entriesProp : [];
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    if (open) setSelected(null);
  }, [open]);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullWidth
      maxWidth="sm"
      fullScreen={isMobile}
      PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}
    >
      <DialogTitle sx={{ p: 0 }}>
        <Box sx={{ background: gradient, px: { xs: 2, sm: 3 }, py: 2.5 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Stack direction="row" spacing={2} alignItems="center">
              <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                <Icon sx={{ fontSize: 26, color: '#fff' }} />
              </Box>
              <Box>
                <Typography sx={{ fontSize: 18, fontWeight: 800, color: '#fff', lineHeight: 1.2 }}>{title}</Typography>
                {subtitle && <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>{subtitle}</Typography>}
              </Box>
            </Stack>
            <IconButton size="small" onClick={onClose}
              sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}>
              <CloseRoundedIcon fontSize="small" />
            </IconButton>
          </Stack>
        </Box>
      </DialogTitle>
      <DialogContent sx={{ p: { xs: 2, sm: 2.5 }, bgcolor: 'grey.50' }}>
        {selected === null || !entries[selected] ? (
          <ListScreen entries={entries} onSelect={setSelected} />
        ) : (
          <DiffScreen entries={entries} index={selected} onBack={() => setSelected(null)} />
        )}
      </DialogContent>
    </Dialog>
  );
}
