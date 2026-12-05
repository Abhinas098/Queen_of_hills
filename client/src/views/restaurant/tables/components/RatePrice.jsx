import PropTypes from 'prop-types';

import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';

const money = (value) => `₹${Number(value).toFixed(2)}`;

// The price side of one rate choice: the actual price, and what a running Happy Hour makes of it.
export default function RatePrice({ price, offer }) {
  const reduced = Boolean(offer) && offer.offerPrice < Number(price);
  const note = offer && [offer.buyGetText, offer.atBill && 'at billing'].filter(Boolean).join(' · ');

  return (
    <Box sx={{ textAlign: 'right' }}>
      <Stack direction="row" justifyContent="flex-end" alignItems="baseline" flexWrap="wrap" useFlexGap spacing={1}>
        <Typography
          fontWeight={700}
          sx={reduced ? { color: 'text.disabled', textDecoration: 'line-through', fontSize: '0.8rem' } : { color: '#6366f1' }}
        >
          {money(price)}
        </Typography>
        {reduced && (
          <Typography fontWeight={800} sx={{ color: '#5B21B6' }}>
            {money(offer.offerPrice)}
          </Typography>
        )}
      </Stack>
      {note && <Typography sx={{ fontSize: '0.7rem', fontWeight: 800, color: '#5B21B6' }}>{note}</Typography>}
    </Box>
  );
}

RatePrice.propTypes = {
  price: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
  offer: PropTypes.shape({ offerPrice: PropTypes.number, buyGetText: PropTypes.string, atBill: PropTypes.bool })
};
