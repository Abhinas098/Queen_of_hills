// The numbered KOT (food) and BOT (bar) documents behind a bill (Tenant.botEnabled).
import { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import Divider from '@mui/material/Divider';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';

import { fetchTicketsForOrders } from '../../../../api/tickets';
import { isSavedId } from '../ticketPrint';

const idOf = (order) => String(order?.id || order?._id || '');

// `stamp` changes when the orders' contents change, so the numbers are read again.
export function useOrderTickets(enabled, orders, stamp) {
  const [tickets, setTickets] = useState([]);
  const ids = (orders || []).map(idOf).filter(isSavedId).join(',');

  useEffect(() => {
    if (!enabled || !ids) {
      setTickets([]);
      return undefined;
    }
    let stale = false;
    fetchTicketsForOrders(ids)
      .then((list) => !stale && setTickets(list))
      .catch(() => !stale && setTickets([]));
    return () => {
      stale = true;
    };
  }, [enabled, ids, stamp]);

  return tickets;
}

/** The tickets that carry this bill line. A combo's parts may sit on both a KOT and a BOT. */
export function ticketsOfLine(tickets, order, line) {
  const orderId = idOf(order);
  const key = [line.itemId || line.name, line.rateLabel || '', line.selectedUom || ''].join('|');
  return tickets.filter((ticket) => ticket.lines.some((entry) => entry.order === orderId && (entry.lineKey === key || entry.lineKey.startsWith(`${key}|`))));
}

export const ticketCount = (tickets) =>
  ['KOT', 'BOT']
    .map((kind) => [kind, tickets.filter((ticket) => ticket.kind === kind).length])
    .filter(([, count]) => count > 0)
    .map(([kind, count]) => `${count} ${kind}`)
    .join(' · ');

export function TicketChip({ ticket }) {
  const bar = ticket.kind === 'BOT';
  return (
    <Chip
      label={ticket.ticketNo}
      size="small"
      sx={{ height: 20, fontSize: 10, fontWeight: 700, bgcolor: bar ? 'rgba(147,51,234,0.12)' : 'rgba(99,102,241,0.1)', color: bar ? '#7e22ce' : '#4f46e5' }}
    />
  );
}

TicketChip.propTypes = { ticket: PropTypes.object.isRequired };

export function TicketList({ tickets }) {
  return (
    <Stack divider={<Divider />}>
      {tickets.map((ticket) => (
        <Box key={ticket.id} sx={{ px: 2, py: 1 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
              <TicketChip ticket={ticket} />
              <Typography variant="caption" sx={{ color: '#94a3b8' }}>
                {ticket.kind === 'BOT' ? 'Bar' : 'Kitchen'} · {new Date(ticket.sentAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
              </Typography>
            </Stack>
            <Typography variant="caption" fontWeight={700} sx={{ color: '#1e293b' }}>
              ₹{ticket.amount.toFixed(2)}
            </Typography>
          </Stack>
          {ticket.lines.map((line) => (
            <Stack key={`${line.order}-${line.lineKey}`} direction="row" justifyContent="space-between" spacing={1} sx={{ mt: 0.25 }}>
              <Typography variant="caption" sx={{ color: '#475569', flex: 1 }}>
                {line.name}
                {line.rateLabel ? ` (${line.rateLabel})` : ''} ×{line.quantity}
              </Typography>
              <Typography variant="caption" sx={{ color: '#475569' }}>
                ₹{line.amount.toFixed(2)}
              </Typography>
            </Stack>
          ))}
        </Box>
      ))}
    </Stack>
  );
}

TicketList.propTypes = { tickets: PropTypes.array.isRequired };
