import PropTypes from 'prop-types';
import { useState } from 'react';

import AddRoundedIcon from '@mui/icons-material/AddRounded';
import CancelRoundedIcon from '@mui/icons-material/CancelRounded';
import RemoveRoundedIcon from '@mui/icons-material/RemoveRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import SwapHorizRoundedIcon from '@mui/icons-material/SwapHorizRounded';
import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';

import { formatCurrency } from '../utils';
import { deriveOrderItemsView } from '../useRestaurantFloor';

// Item editor embedded inside Cancel KOT / Transfer KOT (2026-08-10) — lets staff add/remove
// items or change quantities on an already-confirmed KOT round right before cancelling or
// transferring it, without needing the separate Edit KOT button. Deliberately narrower than
// OrderPanel.jsx's own item list: no per-item notes, no Open Item add — just catalog add, qty
// +/-, and (when Transfer KOT passes onTransferItem) a per-item single-item-transfer icon.
//
// Decrement is never disabled here (unlike OrderPanel.jsx's own qty button, which disables once
// _draftQuantity hits 0 — i.e. once the item has been sent to the kitchen). Every order Cancel/
// Transfer KOT deals with is already-confirmed by definition, so _draftQuantity is 0 for every
// row on entry; inheriting that gate would make every remove button permanently disabled here,
// which defeats the purpose of this editor.
//
// Stepper vs. action icon (2026-08-11) — when the caller passes onTransferItem or onCancelItem,
// that row's +/- stepper is replaced entirely by the single relevant icon. Keeping both visible
// side by side (as it briefly did) reads as two different ways to remove an item from an
// already-confirmed KOT; only one structured action should be on offer per dialog.
export default function KotItemsEditor({
  order = null,
  menuItemsCatalog = [],
  onAddItem,
  onQuantityChange,
  onTransferItem = null,
  onCancelItem = null
}) {
  const [search, setSearch] = useState('');

  const items = deriveOrderItemsView(order, menuItemsCatalog);

  const filteredCatalog = menuItemsCatalog.filter((entry) => {
    const term = search.toLowerCase();
    return !term || entry.name.toLowerCase().includes(term) || (entry.itemCode || '').toLowerCase() === term;
  });

  return (
    <Stack spacing={1.25}>
      <Box sx={{ borderRadius: 2.5, border: '1px solid rgba(148,163,184,0.25)', overflow: 'hidden' }}>
        <Box sx={{ p: 1, borderBottom: '1px solid rgba(148,163,184,0.14)' }}>
          <TextField
            size="small"
            fullWidth
            placeholder="Search menu to add an item..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            sx={{ bgcolor: '#fff', borderRadius: 2 }}
            InputProps={{ startAdornment: <SearchRoundedIcon sx={{ mr: 1, fontSize: 18, color: 'text.secondary' }} /> }}
          />
        </Box>
        {search && (
          <Box sx={{ maxHeight: 200, overflowY: 'auto' }}>
            {filteredCatalog.length === 0 && (
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', p: 1.5, textAlign: 'center' }}>
                No matching items.
              </Typography>
            )}
            {filteredCatalog.map((entry) => (
              <Stack
                key={entry.id}
                direction="row"
                alignItems="center"
                onClick={() => { onAddItem(entry.id); setSearch(''); }}
                sx={{
                  px: 1.5,
                  py: 0.9,
                  cursor: 'pointer',
                  gap: 1.25,
                  borderBottom: '1px solid rgba(148,163,184,0.1)',
                  '&:hover': { bgcolor: 'rgba(222,90,61,0.06)' },
                  '&:last-child': { borderBottom: 'none' }
                }}
              >
                <Typography variant="body2" fontWeight={600} sx={{ flex: 1 }} noWrap>
                  {entry.name}
                </Typography>
                <Typography variant="caption" sx={{ color: '#DE5A3D', fontWeight: 700 }}>
                  {formatCurrency(entry.price)}
                </Typography>
                <AddRoundedIcon sx={{ fontSize: 16, color: '#DE5A3D' }} />
              </Stack>
            ))}
          </Box>
        )}
      </Box>

      <Stack spacing={0.75}>
        {items.length === 0 && (
          <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'center', py: 2 }}>
            No items on this KOT yet.
          </Typography>
        )}
        {items.map((item) => {
          const isCancelled = item.status === 'cancelled';
          return (
          <Stack
            key={item.cartKey}
            direction="row"
            alignItems="center"
            spacing={1}
            sx={{ px: 1.5, py: 0.9, borderRadius: 2, bgcolor: isCancelled ? 'rgba(148,163,184,0.05)' : 'rgba(148,163,184,0.08)' }}
          >
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Stack direction="row" alignItems="center" spacing={0.75}>
                <Typography variant="body2" fontWeight={600} noWrap
                  sx={isCancelled ? { textDecoration: 'line-through', color: 'text.disabled' } : undefined}>
                  {item.name}
                </Typography>
                {isCancelled && (
                  <Tooltip title={item.cancelReason ? `Reason: ${item.cancelReason}` : ''} arrow>
                    <Chip
                      label="Cancelled"
                      size="small"
                      sx={{ height: 18, fontSize: 10, fontWeight: 700, bgcolor: 'rgba(220,38,38,0.1)', color: '#DC2626', '& .MuiChip-label': { px: 0.75 } }}
                    />
                  </Tooltip>
                )}
              </Stack>
              <Typography variant="caption" color="text.secondary">{formatCurrency(item.price)} each</Typography>
            </Box>
            {!isCancelled && !onTransferItem && !onCancelItem && (
              <Stack direction="row" alignItems="center" spacing={0.5} sx={{ bgcolor: '#fff', borderRadius: 2, border: '1px solid rgba(148,163,184,0.25)' }}>
                <IconButton size="small" onClick={() => onQuantityChange(item.cartKey, -1)}>
                  <RemoveRoundedIcon fontSize="small" />
                </IconButton>
                <Typography variant="body2" fontWeight={700} sx={{ minWidth: 20, textAlign: 'center' }}>
                  {item.quantity}
                </Typography>
                {/* A free Buy X Get Y line cannot be raised by hand. */}
                {!item.happyHourBuyGet?.free && (
                  <IconButton size="small" onClick={() => onQuantityChange(item.cartKey, 1)}>
                    <AddRoundedIcon fontSize="small" />
                  </IconButton>
                )}
              </Stack>
            )}
            <Typography variant="body2" fontWeight={700} sx={{ minWidth: 64, textAlign: 'right',
              textDecoration: isCancelled ? 'line-through' : 'none', color: isCancelled ? 'text.disabled' : undefined }}>
              {formatCurrency(isCancelled ? item.price * item.quantity : item.lineTotal)}
            </Typography>
            {!isCancelled && onTransferItem && (
              <IconButton size="small" onClick={() => onTransferItem(item)} sx={{ color: '#8b5cf6' }}>
                <SwapHorizRoundedIcon fontSize="small" />
              </IconButton>
            )}
            {!isCancelled && onCancelItem && (
              <IconButton size="small" onClick={() => onCancelItem(item)} sx={{ color: '#DC2626' }}>
                <CancelRoundedIcon fontSize="small" />
              </IconButton>
            )}
          </Stack>
          );
        })}
      </Stack>
    </Stack>
  );
}

KotItemsEditor.propTypes = {
  order: PropTypes.object,
  menuItemsCatalog: PropTypes.array.isRequired,
  onAddItem: PropTypes.func.isRequired,
  onQuantityChange: PropTypes.func.isRequired,
  // Optional — when provided, each item row gets its own "transfer this item only" icon (Transfer
  // KOT's item editor passes this; Cancel KOT's does not, since transferring doesn't apply there),
  // and the row's qty stepper is hidden in favor of that single icon.
  onTransferItem: PropTypes.func,
  // Optional — when provided, each item row gets its own "remove this item from the KOT" icon
  // (Cancel KOT's item editor passes this; Transfer KOT's does not). Same stepper-hiding effect
  // as onTransferItem. Mutually exclusive with onTransferItem in practice — each dialog passes
  // only the one action that applies to it.
  onCancelItem: PropTypes.func
};
