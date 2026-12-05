import PropTypes from 'prop-types';
import { useState } from 'react';

import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import InfoRoundedIcon from '@mui/icons-material/InfoRounded';

import Box from '@mui/material/Box';
import Dialog from '@mui/material/Dialog';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';

import { useSelector } from 'store';
import { variantKey, variantsOf } from '../../happyHourConstants';
import { comboPartsOf } from '../comboKot';

const money = (value) => `₹${Number(value || 0).toFixed(2)}`;

function Line({ label, value, strong, color }) {
  return (
    <Stack direction="row" justifyContent="space-between" spacing={2}>
      <Typography variant="body2" sx={{ fontWeight: strong ? 800 : 500, color }}>
        {label}
      </Typography>
      <Typography variant="body2" sx={{ fontWeight: strong ? 800 : 600, color, whiteSpace: 'nowrap' }}>
        {value}
      </Typography>
    </Stack>
  );
}

Line.propTypes = { label: PropTypes.string.isRequired, value: PropTypes.string.isRequired, strong: PropTypes.bool, color: PropTypes.string };

// The "i" button of a combo card: lists what is inside the combo.
export default function ComboInfoButton({ item }) {
  const [open, setOpen] = useState(false);
  const menuItems = useSelector((state) => state.restaurant.menuItems) || [];

  const parts = comboPartsOf(item.id, menuItems);
  const prices = variantsOf(menuItems.map((entry) => ({ ...entry, _id: String(entry._id || entry.id) })));
  // In the same order as parts; undefined for a part that has left the menu.
  const unitPrices = (item.comboItems || []).map(
    (part) => prices.find((v) => v.key === variantKey(String(part.menuItem?._id || part.menuItem), part.rateLabel))?.price
  );
  const allPriced = unitPrices.every((price) => price !== undefined);
  const separate = parts.reduce((sum, part, i) => sum + (Number(unitPrices[i]) || 0) * part.quantity, 0);
  const saving = separate - (Number(item.price) || 0);

  return (
    // The popup is inside the card in the component tree, so its clicks must not add the item.
    <Box component="span" onClick={(e) => e.stopPropagation()} sx={{ display: 'inline-flex', flexShrink: 0 }}>
      <Tooltip title="What is in this combo" arrow>
        <IconButton
          size="small"
          onClick={() => setOpen(true)}
          aria-label={`What is in ${item.name}`}
          sx={{ p: 0.25, color: '#C2410C', bgcolor: '#FFF7ED', '&:hover': { bgcolor: '#FFEDD5' } }}
        >
          <InfoRoundedIcon sx={{ fontSize: 18 }} />
        </IconButton>
      </Tooltip>

      <Dialog open={open} onClose={() => setOpen(false)} maxWidth="xs" fullWidth PaperProps={{ sx: { borderRadius: 3.5 } }}>
        <DialogTitle component="div" sx={{ pb: 1, pr: 6 }}>
          <Typography variant="h4" component="div" fontWeight={800} sx={{ wordBreak: 'break-word' }}>
            {item.name}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            Items in this combo
          </Typography>
          <IconButton size="small" onClick={() => setOpen(false)} aria-label="Close" sx={{ position: 'absolute', top: 10, right: 10 }}>
            <CloseRoundedIcon fontSize="small" />
          </IconButton>
        </DialogTitle>
        <DialogContent sx={{ pt: 0, pb: 2.5 }}>
          <Stack spacing={1}>
            {parts.map((part, index) => (
              <Stack
                key={`${part.name}-${index}`}
                direction="row"
                spacing={1.25}
                alignItems="center"
                sx={{ p: 1.25, borderRadius: 2.5, border: '1px solid', borderColor: 'divider' }}
              >
                <Box
                  sx={{ px: 1, py: 0.25, borderRadius: 1.5, bgcolor: '#FFF7ED', color: '#C2410C', fontWeight: 900, fontSize: '0.8rem' }}
                >
                  {part.quantity}x
                </Box>
                <Typography variant="body2" sx={{ flexGrow: 1, minWidth: 0, fontWeight: 700, wordBreak: 'break-word' }}>
                  {part.name}
                </Typography>
                {unitPrices[index] !== undefined && (
                  <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>
                    {money(unitPrices[index] * part.quantity)}
                  </Typography>
                )}
              </Stack>
            ))}
          </Stack>

          <Stack spacing={0.5} sx={{ mt: 2, pt: 1.5, borderTop: '1px solid', borderColor: 'divider' }}>
            {allPriced && <Line label="Bought separately" value={money(separate)} />}
            <Line label="Combo price" value={money(item.price)} strong />
            {allPriced && saving > 0 && <Line label="Customer saves" value={money(saving)} strong color="#15803D" />}
          </Stack>

          {item.description && (
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5, whiteSpace: 'pre-wrap' }}>
              {item.description}
            </Typography>
          )}
        </DialogContent>
      </Dialog>
    </Box>
  );
}

ComboInfoButton.propTypes = { item: PropTypes.object.isRequired };
