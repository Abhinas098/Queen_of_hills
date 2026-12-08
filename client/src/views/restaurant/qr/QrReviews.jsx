import { useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import LinearProgress from '@mui/material/LinearProgress';
import Paper from '@mui/material/Paper';
import Rating from '@mui/material/Rating';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';

import { fetchQrReviews } from '../../../api/qrOrdering';
import { ago } from './QrOrderCard';
import { CARD_GRID } from './QrParts';

// What guests said after their bill, from the table ordering page.
export default function QrReviews() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const load = () =>
      document.visibilityState === 'visible' &&
      fetchQrReviews()
        .then((result) => {
          setData(result);
          setError('');
        })
        .catch((failure) => setError(failure?.message || 'Could not load the reviews'));
    load();
    const timer = window.setInterval(load, 30000);
    return () => window.clearInterval(timer);
  }, []);

  if (error && !data) return <Alert severity="error">{error}</Alert>;
  if (!data) return <LinearProgress />;
  if (!data.count) {
    return (
      <Typography color="text.secondary" sx={{ py: 6, textAlign: 'center' }}>
        No reviews yet. Guests can rate their visit on their phone once the bill is made.
      </Typography>
    );
  }
  return (
    <Stack spacing={1.5}>
      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
        <Typography sx={{ fontSize: 24, fontWeight: 800 }}>{data.average}</Typography>
        <Rating value={data.average} precision={0.1} readOnly />
        <Typography color="text.secondary">
          from {data.count} review{data.count === 1 ? '' : 's'}
        </Typography>
      </Stack>
      <Box sx={CARD_GRID}>
        {data.reviews.map((review) => (
          <Paper key={review.id} variant="outlined" sx={{ p: 1.25, borderRadius: 2.5 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Typography sx={{ fontWeight: 700, fontSize: 13.5 }}>
                Table {review.tableName}
                {review.name ? ` · ${review.name}` : ''}
              </Typography>
              <Rating size="small" value={review.stars} readOnly />
            </Stack>
            {review.comment && <Typography sx={{ mt: 0.5, fontSize: 13, wordBreak: 'break-word' }}>“{review.comment}”</Typography>}
            <Typography variant="caption" color="text.secondary">
              {[review.billNo, ago(review.createdAt)].filter(Boolean).join(' · ')}
            </Typography>
          </Paper>
        ))}
      </Box>
    </Stack>
  );
}
