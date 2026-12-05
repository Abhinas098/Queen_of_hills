import PropTypes from 'prop-types';
import { Fragment, useCallback, useState } from 'react';
import { useDispatch } from 'react-redux';

import BlockRoundedIcon from '@mui/icons-material/BlockRounded';
import VisibilityRoundedIcon from '@mui/icons-material/VisibilityRounded';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import TableCell from '@mui/material/TableCell';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';

import { cancelTransferRequest, fetchTransferRequests } from '../../../api/inventoryTransfer';
import { openSnackbar } from '../../../store/slices/snackbar';
import { BarTable, useBarList } from '../barInventory/barParts';
import { ListToolbar, matchesSearch } from '../barInventory/barListParts';
import RequestStockDialog from './RequestStockDialog';
import { RequestItemLines, StatusChip, auditText, fmtDate } from './transferParts';

const COLUMNS = ['Voucher No.', 'Date', 'Items', 'Status', 'By', ''];

const FILTERS = [
  { key: 'all', label: 'All', match: () => true },
  { key: 'pending', label: 'Pending', match: (row) => row.status === 'pending' },
  { key: 'confirmed', label: 'Confirmed', match: (row) => row.status === 'confirmed' },
  { key: 'closed', label: 'Rejected / Cancelled', match: (row) => row.status === 'rejected' || row.status === 'cancelled' }
];

// Requests one inventory (Bar / Kitchen / Puff) has made to Main, with the button to make a new one.
export default function TransferRequestsPanel({ target }) {
  const dispatch = useDispatch();
  const load = useCallback(() => fetchTransferRequests({ inventory: target }), [target]);
  const { rows, loading, error, reload } = useBarList(load);
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState('');
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelling, setCancelling] = useState(false);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');

  const notify = (message, severity) => dispatch(openSnackbar({ open: true, message, severity }));
  const match = FILTERS.find((entry) => entry.key === filter).match;
  const shown = rows.filter(
    (row) => match(row) && matchesSearch(search, row.voucherNo, row.requestedBy, ...row.items.map((i) => i.itemName))
  );

  const handleCancel = async () => {
    setCancelling(true);
    try {
      await cancelTransferRequest(cancelTarget._id);
      notify('Request cancelled', 'success');
    } catch (e) {
      notify(e?.message || 'Could not cancel the request', 'error');
    } finally {
      setCancelling(false);
      setCancelTarget(null);
      reload();
    }
  };

  return (
    <Stack spacing={1.5}>
      <ListToolbar
        search={search}
        onSearch={setSearch}
        placeholder="Search voucher, person or item"
        filters={FILTERS.map((entry) => ({ ...entry, count: rows.filter(entry.match).length }))}
        filter={filter}
        onFilter={setFilter}
        actionLabel="Request Stock"
        onAction={() => setAdding(true)}
      />
      <BarTable
        columns={COLUMNS}
        loading={loading}
        error={error}
        count={shown.length}
        empty={rows.length ? 'Nothing matches this search or filter.' : 'No requests yet.'}
      >
        {shown.map((request) => (
          <Fragment key={request._id}>
            <TableRow hover sx={{ opacity: request.status === 'cancelled' || request.status === 'rejected' ? 0.55 : 1 }}>
              <TableCell sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{request.voucherNo}</TableCell>
              <TableCell>{fmtDate(request.date)}</TableCell>
              <TableCell>{request.items.length}</TableCell>
              <TableCell>
                <StatusChip status={request.status} />
              </TableCell>
              <TableCell>
                <Typography variant="body2">Asked by {request.requestedBy || '—'}</Typography>
                <Typography variant="caption" color="text.secondary">
                  {auditText(request)}
                </Typography>
              </TableCell>
              <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                <IconButton size="small" aria-label="View items" onClick={() => setOpenId(openId === request._id ? '' : request._id)}>
                  <VisibilityRoundedIcon fontSize="small" />
                </IconButton>
                {request.status === 'pending' && (
                  <IconButton size="small" color="error" aria-label="Cancel request" onClick={() => setCancelTarget(request)}>
                    <BlockRoundedIcon fontSize="small" />
                  </IconButton>
                )}
              </TableCell>
            </TableRow>
            {openId === request._id && (
              <TableRow>
                <TableCell colSpan={COLUMNS.length} sx={{ bgcolor: 'grey.50' }}>
                  <RequestItemLines request={request} />
                  {request.note && (
                    <Typography variant="caption" color="text.secondary">
                      Note: {request.note}
                    </Typography>
                  )}
                </TableCell>
              </TableRow>
            )}
          </Fragment>
        ))}
      </BarTable>

      {adding && (
        <RequestStockDialog
          target={target}
          onClose={() => setAdding(false)}
          onSaved={(message) => {
            setAdding(false);
            notify(message, 'success');
            reload();
          }}
        />
      )}

      <Dialog open={Boolean(cancelTarget)} onClose={cancelling ? undefined : () => setCancelTarget(null)} maxWidth="xs" fullWidth>
        <DialogContent>
          <DialogContentText>Cancel request {cancelTarget?.voucherNo}? Main Inventory will no longer see it.</DialogContentText>
        </DialogContent>
        <DialogActions sx={{ flexWrap: 'wrap' }}>
          <Button onClick={() => setCancelTarget(null)} disabled={cancelling}>
            Keep It
          </Button>
          <Button color="error" variant="contained" onClick={handleCancel} disabled={cancelling}>
            Cancel Request
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}

TransferRequestsPanel.propTypes = { target: PropTypes.oneOf(['bar', 'kitchen', 'puff']).isRequired };
