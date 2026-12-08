// Pieces used by both the KOT Ticket Register and the BOT Register: the drink category setting,
// print history and reprinting one ticket.
import PropTypes from 'prop-types';
import { useEffect, useState } from 'react';

import CloseRoundedIcon from '@mui/icons-material/CloseRounded';

import Alert from '@mui/material/Alert';
import Autocomplete from '@mui/material/Autocomplete';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import LinearProgress from '@mui/material/LinearProgress';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';

import { fetchRestaurantCatalog } from '../../../api/restaurant';
import { fetchTicketSettings, recordTicketReprint, saveTicketSettings } from '../../../api/tickets';
import useAuth from '../../../hooks/useAuth';
import { needsBrowserPrint } from '../printing/agentPrint';
import { ticketConfig } from '../tables/ticketPrint';
import { printReceiptsInBrowser, withAbsoluteLogo } from '../tables/utils';

const ORDER_TYPE = { 'dine-in': 'Dine In', bar: 'Bar', 'take-away': 'Take Away', delivery: 'Delivery', 'room-service': 'Room Service' };

export const dateText = (value) => new Date(value).toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' });
export const timeText = (value) => new Date(value).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
export const orderTypeText = (value) => ORDER_TYPE[value] || value;
export const errorText = (error, fallback) => error?.message || fallback;

export function Field({ label, children, sx }) {
  return (
    <Stack spacing={0.5} sx={sx}>
      <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
        {label}
      </Typography>
      {children}
    </Stack>
  );
}
Field.propTypes = { label: PropTypes.string.isRequired, children: PropTypes.node.isRequired, sx: PropTypes.object };

export function SimpleDialog({ title, onClose, children, actions }) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" fullScreen={isMobile} PaperProps={{ sx: { borderRadius: isMobile ? 0 : 3 } }}>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', px: { xs: 2, sm: 3 } }}>
        <Typography variant="h4" component="span">
          {title}
        </Typography>
        <IconButton size="small" onClick={onClose} aria-label="Close">
          <CloseRoundedIcon fontSize="small" />
        </IconButton>
      </DialogTitle>
      <DialogContent dividers sx={{ p: { xs: 2, sm: 3 } }}>
        {children}
      </DialogContent>
      {actions && <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 1.5, flexWrap: 'wrap' }}>{actions}</DialogActions>}
    </Dialog>
  );
}
SimpleDialog.propTypes = { title: PropTypes.string.isRequired, onClose: PropTypes.func.isRequired, children: PropTypes.node, actions: PropTypes.node };

export function BeverageCategoriesDialog({ onClose }) {
  const [options, setOptions] = useState([]);
  const [selected, setSelected] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    Promise.all([fetchTicketSettings(), fetchRestaurantCatalog()])
      .then(([settings, catalog]) => {
        if (cancelled) return;
        const fromMenu = (catalog.menuItems || []).map((item) => String(item.category || '').trim().toLowerCase()).filter(Boolean);
        setOptions([...new Set([...fromMenu, ...(settings.beverageCategories || [])])].sort());
        setSelected(settings.beverageCategories || []);
      })
      .catch((err) => !cancelled && setError(errorText(err, 'The settings could not be loaded.')));
    return () => {
      cancelled = true;
    };
  }, []);

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      await saveTicketSettings({ beverageCategories: selected });
      onClose();
    } catch (err) {
      setError(errorText(err, 'The settings could not be saved.'));
      setSaving(false);
    }
  };

  return (
    <SimpleDialog
      title="Drink categories"
      onClose={onClose}
      actions={
        <>
          <Button color="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="contained" onClick={save} disabled={saving || selected === null}>
            Save
          </Button>
        </>
      }
    >
      <Stack spacing={2}>
        {error && <Alert severity="error">{error}</Alert>}
        <Typography variant="body2" color="text.secondary">
          Items in these menu categories, and all liquor items, print on the BOT. Everything else prints on the KOT. A single item can be set
          differently in Menu Management.
        </Typography>
        {selected === null ? (
          !error && <LinearProgress />
        ) : (
          <Field label="Menu categories that are drinks">
            <Autocomplete
              multiple
              freeSolo
              options={options}
              value={selected}
              onChange={(_, value) => setSelected(value)}
              renderInput={(params) => <TextField {...params} placeholder="Add a category" />}
            />
          </Field>
        )}
      </Stack>
    </SimpleDialog>
  );
}
BeverageCategoriesDialog.propTypes = { onClose: PropTypes.func.isRequired };

export function PrintHistoryDialog({ ticket, onClose }) {
  return (
    <SimpleDialog title={`Print history — ${ticket.ticketNo}`} onClose={onClose}>
      {ticket.prints.length ? (
        <Stack spacing={1}>
          {ticket.prints.map((print, index) => (
            <Stack key={`${print.at}-${index}`} direction="row" justifyContent="space-between" spacing={2}>
              <Typography variant="body2">
                {index + 1}. {print.kind === 'print' ? 'Printed' : 'Reprinted'}
                {print.by ? ` by ${print.by}` : ''}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {dateText(print.at)} {timeText(print.at)}
              </Typography>
            </Stack>
          ))}
        </Stack>
      ) : (
        <Typography variant="body2" color="text.secondary">
          This ticket has not been printed.
        </Typography>
      )}
    </SimpleDialog>
  );
}
PrintHistoryDialog.propTypes = { ticket: PropTypes.object.isRequired, onClose: PropTypes.func.isRequired };

// Reprints one ticket and records it. `onSaved` gets the ticket with its new print history.
export function useTicketReprint({ onStart, onSaved, onError, onEnd }) {
  const { printConfig } = useAuth();

  const slipOf = (ticket) =>
    ticketConfig(
      {
        tableName: ticket.tableName,
        orderTypeLabel: orderTypeText(ticket.orderType).toUpperCase(),
        dateStr: dateText(ticket.sentAt),
        timeStr: timeText(ticket.sentAt),
        roomNumber: ticket.roomNumber,
        waiterName: ticket.waiterName,
        enteredByName: ticket.sentByName,
        kotShortNameEnabled: !!printConfig?.kotShortNameEnabled,
        compactKot: !!printConfig?.compactKotEnabled,
        gstRegistered: false,
        restaurant: withAbsoluteLogo(printConfig) || undefined
      },
      ticket
    );

  const reprint = async (ticket) => {
    // Opened now, inside the click, because the reprint is recorded on the server first.
    const win = needsBrowserPrint(slipOf(ticket)) ? window.open('', '_blank', 'width=360,height=700') : null;
    onStart(ticket);
    try {
      const saved = await recordTicketReprint(ticket._id);
      onSaved(saved);
      await printReceiptsInBrowser([{ ...slipOf(saved), receiptType: 'latest-kot' }], win);
    } catch (err) {
      win?.close();
      onError(errorText(err, 'The ticket could not be reprinted.'));
    } finally {
      onEnd();
    }
  };

  return reprint;
}
