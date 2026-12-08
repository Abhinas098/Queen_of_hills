import PropTypes from 'prop-types';
import Box from '@mui/material/Box';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import RemoveRoundedIcon from '@mui/icons-material/RemoveRounded';

import { assetUrl } from '../../api/qrDine';
import { money } from './dineUtils';
import { PINE, DISPLAY } from './dineTheme';

export const sheetPaper = { sx: { maxHeight: '94vh', borderRadius: '24px 24px 0 0', maxWidth: 640, mx: 'auto', bgcolor: 'background.default', overflow: 'hidden' } };

export const cardSx = { bgcolor: 'background.paper', borderRadius: '18px', boxShadow: '0 1px 2px rgba(40,30,15,0.05), 0 8px 24px rgba(40,30,15,0.06)' };

export function VegMark({ veg }) {
  const color = veg ? '#2e7d32' : '#c62828';
  return (
    <Box
      role="img"
      aria-label={veg ? 'Vegetarian' : 'Non-vegetarian'}
      sx={{ width: 15, height: 15, flex: '0 0 auto', border: `1.5px solid ${color}`, borderRadius: '4px', display: 'grid', placeItems: 'center', bgcolor: '#fff' }}
    >
      <Box sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: color }} />
    </Box>
  );
}

VegMark.propTypes = { veg: PropTypes.bool };

// A dish picture, or a calm tile with its first letter when the menu has none.
export function Thumb({ item, size }) {
  if (item.image) {
    return <Box component="img" src={assetUrl(item.image)} alt="" loading="lazy" sx={{ width: size, height: size, borderRadius: '16px', objectFit: 'cover', display: 'block' }} />;
  }
  return (
    <Box
      aria-hidden
      sx={{
        width: size,
        height: size,
        borderRadius: '16px',
        display: 'grid',
        placeItems: 'center',
        background: item.veg ? 'linear-gradient(145deg, #e7efe2, #d3e2cd)' : 'linear-gradient(145deg, #f7e6dc, #efd3c3)',
        color: item.veg ? PINE : '#8a3b1c',
        fontFamily: DISPLAY,
        fontSize: size * 0.42
      }}
    >
      {item.name.charAt(0)}
    </Box>
  );
}

Thumb.propTypes = { item: PropTypes.object.isRequired, size: PropTypes.number.isRequired };

export function Stepper({ quantity, name, onChange, filled, size = 'medium' }) {
  const small = size === 'small';
  const button = { color: 'inherit', p: small ? 0.5 : 0.9 };
  return (
    <Stack
      direction="row"
      alignItems="center"
      justifyContent="space-between"
      onClick={(event) => event.stopPropagation()}
      sx={{
        borderRadius: '12px',
        border: '1.5px solid',
        borderColor: 'primary.main',
        bgcolor: filled ? 'primary.main' : 'background.paper',
        color: filled ? 'primary.contrastText' : 'primary.main',
        minWidth: small ? 88 : 104
      }}
    >
      <IconButton aria-label={`Less ${name}`} sx={button} onClick={() => onChange(quantity - 1)}>
        <RemoveRoundedIcon fontSize="small" />
      </IconButton>
      <Typography sx={{ fontWeight: 800, minWidth: 18, textAlign: 'center' }}>{quantity}</Typography>
      <IconButton aria-label={`More ${name}`} sx={button} onClick={() => onChange(Math.min(20, quantity + 1))}>
        <AddRoundedIcon fontSize="small" />
      </IconButton>
    </Stack>
  );
}

Stepper.propTypes = { quantity: PropTypes.number.isRequired, name: PropTypes.string, onChange: PropTypes.func.isRequired, filled: PropTypes.bool, size: PropTypes.string };

export function Heading({ children, sx }) {
  return <Typography sx={{ fontFamily: DISPLAY, fontSize: 22, fontWeight: 700, lineHeight: 1.2, ...sx }}>{children}</Typography>;
}

Heading.propTypes = { children: PropTypes.node, sx: PropTypes.object };

function Row({ label, value, strong, good }) {
  const sx = { fontWeight: strong ? 800 : 500, fontSize: strong ? 17 : 14, color: good ? 'success.main' : strong ? 'text.primary' : 'text.secondary' };
  return (
    <Stack direction="row" justifyContent="space-between">
      <Typography sx={sx}>{label}</Typography>
      <Typography sx={sx}>{value}</Typography>
    </Stack>
  );
}

Row.propTypes = { label: PropTypes.string, value: PropTypes.string, strong: PropTypes.bool, good: PropTypes.bool };

// Only the rows that apply: no tax line for a restaurant that charges none.
export function Totals({ totals }) {
  const roundOff = Math.round((totals.total - totals.subtotal - (totals.tax || 0)) * 100) / 100;
  return (
    <Stack spacing={0.75}>
      <Row label="Item total" value={money(totals.subtotal)} />
      {totals.discount > 0 && <Row good label="You save" value={money(totals.discount)} />}
      {totals.cgst > 0 && <Row label="CGST" value={money(totals.cgst)} />}
      {totals.sgst > 0 && <Row label="SGST" value={money(totals.sgst)} />}
      {totals.vat > 0 && <Row label="VAT" value={money(totals.vat)} />}
      {roundOff !== 0 && <Row label="Round off" value={money(roundOff)} />}
      <Box sx={{ borderTop: '1px dashed', borderColor: 'divider', pt: 1 }}>
        <Row label="To pay" value={money(totals.total)} strong />
      </Box>
    </Stack>
  );
}

Totals.propTypes = { totals: PropTypes.object.isRequired };
