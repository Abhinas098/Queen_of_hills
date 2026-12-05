import { useState } from 'react';

import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import PictureAsPdfRoundedIcon from '@mui/icons-material/PictureAsPdfRounded';
import TableChartRoundedIcon from '@mui/icons-material/TableChartRounded';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';

// Shared "Export ▾" button + menu (PDF / Excel) reused across hotel report pages, so every report
// offers the same two export formats the same way instead of each page inventing its own button.
export default function ReportExportMenu({ label = 'Export', onExportPdf, onExportExcel, disabled = false, exporting = false, sx }) {
  const [anchorEl, setAnchorEl] = useState(null);
  const open = Boolean(anchorEl);

  const handleClose = () => setAnchorEl(null);

  return (
    <>
      <Button
        variant="contained"
        size="small"
        disabled={disabled || exporting}
        startIcon={exporting ? <CircularProgress size={14} color="inherit" /> : <DownloadRoundedIcon />}
        onClick={(e) => setAnchorEl(e.currentTarget)}
        sx={{
          borderRadius: 2,
          background: 'linear-gradient(135deg, #1565c0 0%, #1976d2 100%)',
          textTransform: 'none',
          fontWeight: 700,
          ...sx,
        }}
      >
        {exporting ? 'Exporting…' : label}
      </Button>
      <Menu anchorEl={anchorEl} open={open} onClose={handleClose} anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}>
        <MenuItem onClick={() => { handleClose(); onExportPdf?.(); }}>
          <ListItemIcon><PictureAsPdfRoundedIcon fontSize="small" sx={{ color: '#c62828' }} /></ListItemIcon>
          <ListItemText>Export as PDF</ListItemText>
        </MenuItem>
        <MenuItem onClick={() => { handleClose(); onExportExcel?.(); }}>
          <ListItemIcon><TableChartRoundedIcon fontSize="small" sx={{ color: '#2e7d32' }} /></ListItemIcon>
          <ListItemText>Export as Excel</ListItemText>
        </MenuItem>
      </Menu>
    </>
  );
}
