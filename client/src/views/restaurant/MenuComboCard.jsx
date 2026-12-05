import PropTypes from 'prop-types';

import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import FastfoodRoundedIcon from '@mui/icons-material/FastfoodRounded';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';

import { variantKey, variantsOf } from './happyHourConstants';
import { comboPartsOf } from './tables/comboKot';

const money = (value) => `₹${Number(value || 0).toFixed(2)}`;

// One combo in the Combos list.
export default function MenuComboCard({ combo, menuItems, onEdit, onDelete }) {
  const parts = comboPartsOf(combo.id, menuItems);
  const prices = variantsOf(menuItems.map((item) => ({ ...item, _id: String(item._id || item.id) })));
  const unitPrices = (combo.comboItems || []).map(
    (part) => prices.find((v) => v.key === variantKey(String(part.menuItem?._id || part.menuItem), part.rateLabel))?.price
  );
  // A part that has left the menu makes the separate total unknown.
  const separate = unitPrices.every((price) => price !== undefined)
    ? parts.reduce((sum, part, i) => sum + unitPrices[i] * part.quantity, 0)
    : 0;
  const saving = separate - Number(combo.price || 0);
  const units = parts.reduce((sum, part) => sum + part.quantity, 0);
  const isVeg = combo.dietaryType === 'veg';
  const foodColor = isVeg ? '#16A34A' : '#DC2626';

  return (
    <Box
      sx={{
        borderRadius: 3,
        border: '1px solid #E2E8F0',
        bgcolor: '#fff',
        overflow: 'hidden',
        transition: 'box-shadow 0.18s, border-color 0.18s',
        '&:hover': { borderColor: '#FDBA74', boxShadow: '0 8px 20px rgba(194,65,12,0.12)' }
      }}
    >
      <Stack direction="row" spacing={1.5} sx={{ p: { xs: 1.5, sm: 2 } }}>
        {combo.image ? (
          <Box
            component="img"
            loading="lazy"
            decoding="async"
            src={combo.image}
            alt=""
            sx={{ width: { xs: 56, sm: 76 }, height: { xs: 56, sm: 76 }, borderRadius: 2.5, objectFit: 'cover', flexShrink: 0 }}
          />
        ) : (
          <Box
            sx={{
              width: { xs: 56, sm: 76 },
              height: { xs: 56, sm: 76 },
              borderRadius: 2.5,
              bgcolor: '#FFF7ED',
              color: '#EA580C',
              display: 'grid',
              placeItems: 'center',
              flexShrink: 0
            }}
          >
            <FastfoodRoundedIcon sx={{ fontSize: 30 }} />
          </Box>
        )}

        <Box sx={{ flexGrow: 1, minWidth: 0 }}>
          <Stack direction="row" spacing={1} alignItems="center">
            <Box
              title={isVeg ? 'Veg' : 'Non-Veg'}
              sx={{
                width: 15,
                height: 15,
                border: `1.5px solid ${foodColor}`,
                borderRadius: '3px',
                display: 'grid',
                placeItems: 'center',
                flexShrink: 0
              }}
            >
              <Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: foodColor }} />
            </Box>
            <Typography sx={{ fontWeight: 800, fontSize: 16, wordBreak: 'break-word' }}>{combo.name}</Typography>
          </Stack>
          <Typography variant="caption" color="text.secondary">
            {[combo.categoryLabel, `${units} items`].filter(Boolean).join(' · ')}
          </Typography>

          <Stack direction="row" alignItems="baseline" flexWrap="wrap" useFlexGap spacing={1} sx={{ mt: 0.75 }}>
            <Typography sx={{ fontWeight: 900, fontSize: 20, color: '#C2410C' }}>{money(combo.price)}</Typography>
            {saving > 0 && (
              <>
                <Typography variant="body2" sx={{ color: 'text.disabled', textDecoration: 'line-through' }}>
                  {money(separate)}
                </Typography>
                <Chip
                  size="small"
                  label={`Save ${money(saving)} (${Math.round((saving / separate) * 100)}%)`}
                  sx={{ height: 20, fontSize: 11, fontWeight: 800, bgcolor: '#F0FDF4', color: '#15803D' }}
                />
              </>
            )}
          </Stack>
        </Box>
      </Stack>

      <Stack direction="row" flexWrap="wrap" useFlexGap spacing={0.75} sx={{ px: { xs: 1.5, sm: 2 }, pb: 1.5 }}>
        {parts.map((part, index) => (
          <Stack
            key={`${part.name}-${index}`}
            direction="row"
            spacing={0.75}
            alignItems="center"
            sx={{ pl: 0.5, pr: 1.25, py: 0.4, borderRadius: 2, bgcolor: '#F8FAFC', border: '1px solid #E2E8F0', maxWidth: '100%' }}
          >
            <Box sx={{ px: 0.75, borderRadius: 1.25, bgcolor: '#FFEDD5', color: '#C2410C', fontWeight: 900, fontSize: 11 }}>
              {part.quantity}x
            </Box>
            <Typography variant="caption" sx={{ fontWeight: 700, minWidth: 0, wordBreak: 'break-word' }}>
              {part.name}
            </Typography>
          </Stack>
        ))}
      </Stack>

      <Stack
        direction="row"
        justifyContent="flex-end"
        spacing={1}
        sx={{ px: { xs: 1.5, sm: 2 }, py: 1, bgcolor: '#FAFAF9', borderTop: '1px solid #F1F5F9' }}
      >
        <Button size="small" color="error" startIcon={<DeleteOutlineRoundedIcon />} onClick={onDelete} aria-label={`Delete ${combo.name}`}>
          Delete
        </Button>
        <Button
          size="small"
          variant="outlined"
          startIcon={<EditRoundedIcon />}
          onClick={onEdit}
          aria-label={`Edit ${combo.name}`}
          sx={{ borderRadius: 2, color: '#C2410C', borderColor: '#FDBA74', '&:hover': { borderColor: '#EA580C', bgcolor: '#FFF7ED' } }}
        >
          Edit
        </Button>
      </Stack>
    </Box>
  );
}

MenuComboCard.propTypes = {
  combo: PropTypes.object.isRequired,
  menuItems: PropTypes.array.isRequired,
  onEdit: PropTypes.func.isRequired,
  onDelete: PropTypes.func.isRequired
};
