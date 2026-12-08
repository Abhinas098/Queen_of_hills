// One live order on Order Management.
import { memo, useState } from 'react';
import PropTypes from 'prop-types';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import AccessTimeRoundedIcon from '@mui/icons-material/AccessTimeRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import DoneAllRoundedIcon from '@mui/icons-material/DoneAllRounded';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import KeyboardArrowDownRoundedIcon from '@mui/icons-material/KeyboardArrowDownRounded';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';
import PeopleAltRoundedIcon from '@mui/icons-material/PeopleAltRounded';

import { TicketChip } from '../tables/components/TicketHistory';

export const DISPLAY_FONT = "'Poppins', 'Inter', sans-serif";
export const BODY_FONT = "'Inter', 'Roboto', sans-serif";
export const SHOWN_ITEMS = 3;
const LATE_MS = 25 * 60 * 1000;

export const STATUS = {
  ordering: { label: 'Draft', color: '#475569', soft: '#f1f5f9' },
  selected: { label: 'Placed', color: '#6d28d9', soft: '#f5f3ff' },
  pending: { label: 'Pending', color: '#b45309', soft: '#fffbeb' },
  cooking: { label: 'Cooking', color: '#c2410c', soft: '#fff4ed' },
  ready: { label: 'Ready', color: '#15803d', soft: '#effdf3' },
  served: { label: 'Completed', color: '#0f766e', soft: '#effcfa' }
};
const CHOICES = ['cooking', 'ready', 'served'];
const NEXT = {
  ready: { to: 'served', label: 'Mark served', icon: DoneAllRoundedIcon },
  served: null
};
const TO_READY = { to: 'ready', label: 'Mark ready', icon: CheckCircleRoundedIcon };

const rupees = (value) => `₹${(Number(value) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function waited(startedAt, now) {
  const minutes = Math.max(0, Math.floor((now - new Date(startedAt || now).getTime()) / 60000));
  if (minutes < 1) return 'Just now';
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

function IconAction({ title, color, onClick, disabled, children }) {
  return (
    <Tooltip title={title}>
      <span>
        <IconButton aria-label={title} onClick={onClick} disabled={disabled} sx={{ width: 30, height: 30, borderRadius: '8px', border: '1px solid #e8e2da', bgcolor: '#fff', color }}>
          {children}
        </IconButton>
      </span>
    </Tooltip>
  );
}

IconAction.propTypes = { title: PropTypes.string, color: PropTypes.string, onClick: PropTypes.func, disabled: PropTypes.bool, children: PropTypes.node };

function OrderCard({ row, number, tickets, now, busy, onStatus, onTable, onPos, onRemove }) {
  const status = STATUS[row.status] || STATUS.cooking;
  const next = row.status in NEXT ? NEXT[row.status] : TO_READY;
  const late = row.status !== 'served' && now - new Date(row.startedAt || now).getTime() > LATE_MS;
  const items = row.items || [];
  const orderNo = row.order?.orderNo;
  const [all, setAll] = useState(false);
  const started = new Date(row.startedAt || now);

  return (
    <Box
      component="article"
      sx={{
        display: 'flex',
        flexDirection: 'column',
        minWidth: 0,
        bgcolor: '#fff',
        borderRadius: '12px',
        border: '1px solid #ece6de',
        borderTop: `3px solid ${status.color}`,
        overflow: 'hidden',
        fontFamily: BODY_FONT,
        transition: 'box-shadow .15s ease',
        '&:hover': { boxShadow: '0 8px 20px rgba(15,23,42,0.1)' }
      }}
    >
      <Stack direction="row" spacing={1} alignItems="center" sx={{ px: 1.25, pt: 1, pb: 0.75 }}>
        <Box sx={{ minWidth: 38, maxWidth: 80, height: 38, px: 0.75, flexShrink: 0, borderRadius: '10px', display: 'grid', placeItems: 'center', bgcolor: status.soft, color: status.color }}>
          <Typography noWrap sx={{ maxWidth: '100%', fontFamily: DISPLAY_FONT, fontWeight: 700, fontSize: String(row.tableCode).length > 4 ? 11.5 : 15, color: 'inherit' }}>
            {row.tableCode}
          </Typography>
        </Box>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography noWrap title={orderNo || number} sx={{ fontFamily: DISPLAY_FONT, fontWeight: 600, fontSize: 13, color: '#101828', lineHeight: 1.3 }}>
            {orderNo || number}
          </Typography>
          <Typography noWrap sx={{ fontFamily: BODY_FONT, fontSize: 11.5, color: '#667085', textTransform: 'capitalize' }}>
            {row.orderType} · {row.tableArea}
          </Typography>
        </Box>
        <Stack
          direction="row"
          spacing={0.4}
          alignItems="center"
          title={started.toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
          sx={{ px: 0.75, py: 0.25, borderRadius: 99, bgcolor: late ? '#fef3f2' : '#f6f3ee', color: late ? '#b42318' : '#475467', flexShrink: 0 }}
        >
          <AccessTimeRoundedIcon sx={{ fontSize: 13 }} />
          <Typography sx={{ fontFamily: BODY_FONT, fontWeight: 700, fontSize: 11.5, color: 'inherit', whiteSpace: 'nowrap' }}>{waited(row.startedAt, now)}</Typography>
        </Stack>
      </Stack>

      {(tickets.length > 0 || (orderNo && number !== orderNo) || row.qrNo) && (
        <Stack direction="row" flexWrap="wrap" useFlexGap spacing={0.5} sx={{ px: 1.25, pb: 0.75 }}>
          {tickets.length > 0 ? tickets.map((ticket) => <TicketChip key={ticket.id} ticket={ticket} />) : orderNo && number !== orderNo && <TicketChip ticket={{ ticketNo: number }} />}
          {row.qrNo && <Chip size="small" color="primary" variant="outlined" label={row.qrNo} sx={{ height: 20, fontSize: 10, fontWeight: 700 }} />}
        </Stack>
      )}

      <Box sx={{ flex: 1, mx: 1.25, py: 0.75, borderTop: '1px dashed #e4ddd3' }}>
        {!items.length && <Typography sx={{ fontFamily: BODY_FONT, fontSize: 12.5, color: '#98a2b3' }}>No items added</Typography>}
        {(all ? items : items.slice(0, SHOWN_ITEMS)).map((item, index) => (
          <Stack key={`${item.itemId || item.name}-${index}`} direction="row" spacing={0.75} alignItems="baseline" sx={{ py: 0.15 }}>
            <Typography sx={{ minWidth: 22, fontFamily: BODY_FONT, fontSize: 12, fontWeight: 800, color: '#667085' }}>{item.quantity}×</Typography>
            <Typography sx={{ flex: 1, minWidth: 0, fontFamily: BODY_FONT, fontSize: 12.5, fontWeight: 600, color: '#344054', lineHeight: 1.45, overflowWrap: 'anywhere' }}>
              {item.name || item.itemId}
              {item.rateLabel ? ` (${item.rateLabel})` : ''}
              {item.notes && (
                <Box component="span" sx={{ display: 'block', fontSize: 11.5, fontWeight: 500, color: '#b54708', lineHeight: 1.3 }}>
                  {item.notes}
                </Box>
              )}
            </Typography>
          </Stack>
        ))}
        {items.length > SHOWN_ITEMS && (
          <Button size="small" aria-expanded={all} onClick={() => setAll((open) => !open)} sx={{ p: 0, minWidth: 0, textTransform: 'none', fontFamily: BODY_FONT, fontSize: 12, fontWeight: 700 }}>
            {all ? 'Show less' : `+ ${items.length - SHOWN_ITEMS} more`}
          </Button>
        )}
      </Box>

      <Box sx={{ px: 1.25, py: 1, bgcolor: '#fbf9f6', borderTop: '1px solid #f0ebe4' }}>
        <Stack direction="row" spacing={0.5} alignItems="center">
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography noWrap sx={{ fontFamily: DISPLAY_FONT, fontWeight: 700, fontSize: 15, color: '#101828', lineHeight: 1.2 }}>
              {rupees(row.amount)}
            </Typography>
            <Stack direction="row" spacing={0.4} alignItems="center" sx={{ color: '#667085' }}>
              <PeopleAltRoundedIcon sx={{ fontSize: 13 }} />
              <Typography noWrap sx={{ fontFamily: BODY_FONT, fontSize: 11.5, color: 'inherit' }}>
                {row.guests} · {row.totalItems} item{row.totalItems === 1 ? '' : 's'}
              </Typography>
            </Stack>
          </Box>
          <IconAction title="Edit / Print" color="#344054" onClick={() => onPos(row)}>
            <EditOutlinedIcon sx={{ fontSize: 16 }} />
          </IconAction>
          <IconAction title="View table order" color="#175cd3" onClick={() => onTable(row)}>
            <OpenInNewRoundedIcon sx={{ fontSize: 16 }} />
          </IconAction>
          <IconAction title={row.ticketId ? 'Cancel order' : 'Delete order'} color="#b42318" disabled={busy} onClick={() => onRemove(row)}>
            <DeleteOutlineRoundedIcon sx={{ fontSize: 16 }} />
          </IconAction>
        </Stack>
        <Stack direction="row" spacing={0.75} sx={{ mt: 0.9 }}>
          <Select
            size="small"
            value={row.status}
            onChange={(event) => onStatus(row, event.target.value)}
            IconComponent={KeyboardArrowDownRoundedIcon}
            inputProps={{ 'aria-label': 'Order status' }}
            sx={{ flex: next ? '0 0 106px' : 1, height: 32, borderRadius: '8px', bgcolor: status.soft, '& fieldset': { border: 'none' }, '& .MuiSelect-select': { bgcolor: 'transparent', color: status.color, fontFamily: BODY_FONT, fontWeight: 700, fontSize: 12, py: 0.5 }, '& .MuiSelect-icon': { color: status.color } }}
          >
            {(CHOICES.includes(row.status) ? CHOICES : [row.status, ...CHOICES]).map((key) => (
              <MenuItem key={key} value={key} sx={{ fontWeight: 600, color: STATUS[key]?.color }}>
                {STATUS[key]?.label || key}
              </MenuItem>
            ))}
          </Select>
          {next && (
            <Button
              size="small"
              variant="contained"
              disableElevation
              startIcon={<next.icon />}
              disabled={busy}
              onClick={() => onStatus(row, next.to)}
              sx={{ flex: 1, minWidth: 0, height: 32, whiteSpace: 'nowrap', borderRadius: '8px', textTransform: 'none', fontFamily: DISPLAY_FONT, fontWeight: 600, fontSize: 12, color: '#fff', bgcolor: STATUS[next.to].color, '&:hover': { bgcolor: STATUS[next.to].color, filter: 'brightness(0.93)' } }}
            >
              {next.label}
            </Button>
          )}
        </Stack>
      </Box>
    </Box>
  );
}

OrderCard.propTypes = {
  row: PropTypes.object.isRequired,
  number: PropTypes.string.isRequired,
  tickets: PropTypes.array.isRequired,
  now: PropTypes.number.isRequired,
  busy: PropTypes.bool,
  onStatus: PropTypes.func.isRequired,
  onTable: PropTypes.func.isRequired,
  onPos: PropTypes.func.isRequired,
  onRemove: PropTypes.func.isRequired
};

// A live read replaces the rows even when nothing in them moved: draw a card again only when it did.
const seen = ({ row, number, tickets, now, busy }) =>
  JSON.stringify([number, busy, waited(row.startedAt, now), row.status, row.amount, row.totalItems, row.tableCode, row.tableArea, row.orderType, row.guests, row.qrNo, row.ticketId, row.order?.orderNo, row.order?.updatedAt, row.items, tickets.map((t) => [t.id, t.status, t.ticketNo])]);
const handlers = ['onStatus', 'onTable', 'onPos', 'onRemove'];

export default memo(OrderCard, (a, b) => handlers.every((key) => a[key] === b[key]) && seen(a) === seen(b));
