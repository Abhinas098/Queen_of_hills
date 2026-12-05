import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import ExcelJS from 'exceljs';

import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import BarChartRoundedIcon from '@mui/icons-material/BarChartRounded';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Divider from '@mui/material/Divider';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import Grid from '@mui/system/Grid';
import { useSnackbar } from 'notistack';

import MainCard from '../../ui-component/cards/MainCard';
import axios from '../../utils/axios';
import ReportExportSendButton from '../restaurant/components/ReportExportSendButton';

// Sales Report — headers kept EXACTLY as the user's own Tally import template sample (including
// its own "Round Off " trailing space and "invocie total" spelling) so a file exported here can be
// dropped straight into whatever already reads that template, unchanged.
const SALES_REPORT = {
  title: 'Sales Report',
  desc: 'Line-item Sales Voucher export (Restaurant + Hotel Room + Hotel Other Services + Banquet), matching the Tally import template.',
  endpoint: '/api/v1/sync-tally-export/sales',
  sheetName: 'Accounting Voucher',
  fileName: 'Sales',
  columns: [
    { header: 'Date', key: 'date' },
    { header: 'Bill Number', key: 'billNumber' },
    { header: 'Supplier - Name', key: 'supplierName' },
    { header: 'Supplier - Address', key: 'supplierAddress' },
    { header: 'Supplier - Pincode', key: 'supplierPincode' },
    { header: 'Supplier - GST Number', key: 'supplierGst' },
    { header: 'Item Name', key: 'itemName' },
    { header: 'Stock Group', key: 'stockGroup' },
    { header: 'Unit', key: 'unit' },
    { header: 'HSN/SAC', key: 'hsn' },
    { header: 'GST Rate', key: 'gstRate' },
    { header: 'Type of Supply', key: 'typeOfSupply' },
    { header: 'Quantity', key: 'quantity' },
    { header: 'Item Rate per', key: 'rate' },
    { header: 'Discount', key: 'discount' },
    { header: 'Item Amount', key: 'itemAmount' },
    { header: 'CGST', key: 'cgst' },
    { header: 'SGST', key: 'sgst' },
    { header: 'gross total', key: 'grossTotal' },
    { header: 'Round Off ', key: 'roundOff' },
    { header: 'invocie total', key: 'invoiceTotal' },
  ],
};

// Receipt Report — no sample template was given for this one; mirrors the Sales sheet's own
// party-column naming for consistency, with payment mode/amount in place of item lines.
// Receipt Report — headers match the user's own sample exactly: Bill no / Receipt Date / Party
// Name / Payment Method / Against Ref / Card No/UPI Details / Amount / Narration.
const RECEIPT_REPORT = {
  title: 'Receipt Report',
  desc: 'Combined Receipt Voucher export (Restaurant + Hotel + Other Services + Banquet) — one row per payment leg actually collected, dated by when the money actually came in.',
  endpoint: '/api/v1/sync-tally-export/receipts',
  sheetName: 'Receipt Voucher',
  fileName: 'Receipts',
  columns: [
    { header: 'Bill no', key: 'billNumber' },
    { header: 'Receipt Date', key: 'receiptDate' },
    { header: 'Party Name', key: 'partyName' },
    { header: 'Payment Method', key: 'paymentMethod' },
    { header: 'Against Ref', key: 'againstRef' },
    { header: 'Card No/UPI Details', key: 'cardOrUpi' },
    { header: 'Amount', key: 'amount' },
    { header: 'Narration', key: 'narration' },
  ],
};

const REPORTS_BY_PATH = {
  '/sync/tally/sales-report':   SALES_REPORT,
  '/sync/tally/receipt-report': RECEIPT_REPORT,
};

// Same border style as reportExport.js's exportReportToExcel, for visual consistency with every
// other Excel export in this app.
const THIN_BORDER = {
  top: { style: 'thin', color: { argb: 'FF999999' } },
  left: { style: 'thin', color: { argb: 'FF999999' } },
  bottom: { style: 'thin', color: { argb: 'FF999999' } },
  right: { style: 'thin', color: { argb: 'FF999999' } },
};

async function downloadRawExcel({ columns, rows, sheetName, fileName }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'ServeOps';
  wb.created = new Date();
  const ws = wb.addWorksheet(sheetName);

  // Deliberately NO title/subtitle rows here (unlike exportReportToExcel elsewhere in this app) —
  // row 1 must be the raw header row to match the Tally import template exactly. Styling below
  // (border/fill/zebra) matches that same shared helper's look, just without the title rows.
  const headerRow = ws.addRow(columns.map((c) => c.header));
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0D1B2A' } };
    cell.border = THIN_BORDER;
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  });
  ws.columns = columns.map((c) => ({ key: c.key, width: Math.max(12, c.header.trim().length + 4) }));

  rows.forEach((r, i) => {
    const row = ws.addRow(columns.map((c) => r[c.key] ?? ''));
    row.eachCell((cell) => {
      cell.border = THIN_BORDER;
      cell.alignment = { vertical: 'middle' };
      if (i % 2 === 1) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF5F5F5' } };
    });
  });
  ws.views = [{ state: 'frozen', ySplit: 1 }];

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${fileName}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export default function SyncTallyReport() {
  const { pathname } = useLocation();
  const { enqueueSnackbar } = useSnackbar();
  const report = REPORTS_BY_PATH[pathname] || SALES_REPORT;

  const today = new Date().toISOString().split('T')[0];
  const firstOfMonth = today.slice(0, 8) + '01';

  const [fromDate, setFromDate] = useState(firstOfMonth);
  const [toDate, setToDate] = useState(today);
  const [loading, setLoading] = useState(false);
  const [rows, setRows] = useState(null);

  const generateReport = async () => {
    setLoading(true);
    try {
      const { data } = await axios.get(report.endpoint, { params: { dateFrom: fromDate, dateTo: toDate } });
      setRows(data.data || []);
    } catch (err) {
      enqueueSnackbar(err?.response?.data?.message || 'Failed to generate report', { variant: 'error' });
      setRows(null);
    } finally {
      setLoading(false);
    }
  };

  const exportExcel = async () => {
    if (!rows || !rows.length) return;
    await downloadRawExcel({
      columns: report.columns, rows, sheetName: report.sheetName,
      fileName: `${report.fileName}_${fromDate}_to_${toDate}`,
    });
  };

  return (
    <Grid container spacing={3}>
      <Grid size={12}>
        <Alert severity="info" sx={{ borderRadius: 2 }}>
          <Typography variant="subtitle2">{report.title}</Typography>
          <Typography variant="body2" sx={{ mt: 0.25 }}>{report.desc}</Typography>
        </Alert>
      </Grid>

      <Grid size={12}>
        <MainCard
          border
          boxShadow
          title={report.title}
          secondary={
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap justifyContent="flex-end">
              <Button
                variant="outlined"
                startIcon={<DownloadRoundedIcon />}
                size="small"
                disabled={!rows || !rows.length}
                onClick={exportExcel}
              >
                Export
              </Button>
              <ReportExportSendButton
                title={report.title}
                subtitle={`${fromDate} to ${toDate}`}
                columns={report.columns}
                rows={rows || []}
              />
            </Stack>
          }
        >
          <Stack spacing={3}>
            <Grid container spacing={2} alignItems="center">
              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField
                  fullWidth label="From Date" type="date" value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)} InputLabelProps={{ shrink: true }}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField
                  fullWidth label="To Date" type="date" value={toDate}
                  onChange={(e) => setToDate(e.target.value)} InputLabelProps={{ shrink: true }}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <Button variant="contained" fullWidth onClick={generateReport} disabled={loading}>
                  {loading ? <CircularProgress size={22} color="inherit" /> : 'Generate Report'}
                </Button>
              </Grid>
            </Grid>

            <Divider />

            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    {report.columns.map((c) => (
                      <TableCell key={c.key} sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{c.header.trim()}</TableCell>
                    ))}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {rows && rows.length ? rows.map((r, i) => (
                    <TableRow key={i} hover>
                      {report.columns.map((c) => (
                        <TableCell key={c.key} sx={{ whiteSpace: 'nowrap' }}>{r[c.key] ?? ''}</TableCell>
                      ))}
                    </TableRow>
                  )) : (
                    <TableRow>
                      <TableCell colSpan={report.columns.length}>
                        <Box sx={{ py: 7, textAlign: 'center' }}>
                          <BarChartRoundedIcon sx={{ fontSize: 48, color: 'text.disabled', mb: 1.5 }} />
                          <Typography variant="h5" color="text.secondary" sx={{ mb: 0.5 }}>
                            {rows ? 'No Report Data' : 'Pick a date range and click Generate Report'}
                          </Typography>
                        </Box>
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </TableContainer>
          </Stack>
        </MainCard>
      </Grid>
    </Grid>
  );
}
