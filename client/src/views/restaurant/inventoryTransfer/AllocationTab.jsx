import { Fragment, useState } from 'react';
import { useDispatch } from 'react-redux';

import BlockRoundedIcon from '@mui/icons-material/BlockRounded';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import VisibilityRoundedIcon from '@mui/icons-material/VisibilityRounded';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import TableCell from '@mui/material/TableCell';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';

import { cancelTransferRequest, fetchTransferRequests, rejectTransferRequest } from '../../../api/inventoryTransfer';
import { openSnackbar } from '../../../store/slices/snackbar';
import { BarTable, useBarList } from '../barInventory/barParts';
import ConfirmTransferDialog from './ConfirmTransferDialog';
import { RequestItemLines, StatusChip, TARGET_LABEL, auditText, fmtDate } from './transferParts';

const COLUMNS = ['Voucher No.', 'Date', 'From', 'Items', 'Status', 'By', ''];

const FILTERS = [
  { key: 'pending', label: 'Pending', match: (row) => row.status === 'pending' },
  { key: 'confirmed', label: 'Confirmed', match: (row) => row.status === 'confirmed' },
  { key: 'closed', label: 'Rejected / Cancelled', match: (row) => row.status === 'rejected' || row.status === 'cancelled' },
  { key: 'all', label: 'All', match: () => true }
];

const ACTIONS = {
  reject: { api: rejectTransferRequest, done: 'Request rejected', ask: 'Reject', button: 'Reject Request', text: 'No stock moves.' },
  cancel: {
    api: cancelTransferRequest,
    done: 'Request cancelled. Stock is back in Main.',
    ask: 'Cancel',
    button: 'Cancel Request',
    text: 'The stock goes back to the Store location it left.'
  }
};

// Main Inventory: the stock Bar / Kitchen / Puff have asked for. Confirm sends it, reject refuses it.
export default function AllocationTab() {
  const dispatch = useDispatch();
  const { rows, loading, error, reload } = useBarList(fetchTransferRequests);
  const [filter, setFilter] = useState('pending');
  const [openId, setOpenId] = useState('');
  const [confirming, setConfirming] = useState(null);
  const [pendingAction, setPendingAction] = useState(null); // { kind, request }
  const [busy, setBusy] = useState(false);

  const notify = (message, severity) => dispatch(openSnackbar({ open: true, message, severity }));
  const match = FILTERS.find((entry) => entry.key === filter).match;
  const shown = rows.filter(match);

  const runAction = async () => {
    const { kind, request } = pendingAction;
    setBusy(true);
    try {
      await ACTIONS[kind].api(request._id);
      notify(ACTIONS[kind].done, 'success');
    } catch (e) {
      notify(e?.message || `Could not ${kind} the request`, 'error');
    } finally {
      setBusy(false);
      setPendingAction(null);
      reload();
    }
  };

  return (
    <Stack spacing={1.5}>
      <Stack direction="row" flexWrap="wrap" gap={1}>
        {FILTERS.map((entry) => (
          <Chip
            key={entry.key}
            clickable
            label={`${entry.label} (${rows.filter(entry.match).length})`}
            color={filter === entry.key ? 'primary' : 'default'}
            variant={filter === entry.key ? 'filled' : 'outlined'}
            onClick={() => setFilter(entry.key)}
            sx={{ fontWeight: 700 }}
          />
        ))}
      </Stack>

      <BarTable
        columns={COLUMNS}
        loading={loading}
        error={error}
        count={shown.length}
        empty={rows.length ? 'Nothing in this view.' : 'No requests yet.'}
      >
        {shown.map((request) => (
          <Fragment key={request._id}>
            <TableRow hover sx={{ opacity: request.status === 'cancelled' || request.status === 'rejected' ? 0.55 : 1 }}>
              <TableCell sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{request.voucherNo}</TableCell>
              <TableCell>{fmtDate(request.date)}</TableCell>
              <TableCell>{TARGET_LABEL[request.toInventory]}</TableCell>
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
                  <>
                    <IconButton size="small" color="success" aria-label="Confirm request" onClick={() => setConfirming(request)}>
                      <CheckRoundedIcon fontSize="small" />
                    </IconButton>
                    <IconButton
                      size="small"
                      color="error"
                      aria-label="Reject request"
                      onClick={() => setPendingAction({ kind: 'reject', request })}
                    >
                      <CloseRoundedIcon fontSize="small" />
                    </IconButton>
                  </>
                )}
                {request.status === 'confirmed' && (
                  <IconButton
                    size="small"
                    color="error"
                    aria-label="Cancel request"
                    onClick={() => setPendingAction({ kind: 'cancel', request })}
                  >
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

      {confirming && (
        <ConfirmTransferDialog
          request={confirming}
          onClose={() => setConfirming(null)}
          onDone={(message) => {
            setConfirming(null);
            notify(message, 'success');
            reload();
          }}
        />
      )}

      <Dialog open={Boolean(pendingAction)} onClose={busy ? undefined : () => setPendingAction(null)} maxWidth="xs" fullWidth>
        <DialogContent>
          <DialogContentText>
            {pendingAction &&
              `${ACTIONS[pendingAction.kind].ask} request ${pendingAction.request.voucherNo}? ${ACTIONS[pendingAction.kind].text}`}
          </DialogContentText>
        </DialogContent>
        <DialogActions sx={{ flexWrap: 'wrap' }}>
          <Button onClick={() => setPendingAction(null)} disabled={busy}>
            Keep It
          </Button>
          <Button color="error" variant="contained" onClick={runAction} disabled={busy}>
            {pendingAction ? ACTIONS[pendingAction.kind].button : ''}
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
