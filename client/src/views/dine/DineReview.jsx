import { useState } from 'react';
import PropTypes from 'prop-types';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import StarOutlineRoundedIcon from '@mui/icons-material/StarOutlineRounded';
import StarRoundedIcon from '@mui/icons-material/StarRounded';

import { assetUrl } from '../../api/qrDine';
import { cardSx, Heading } from './DineParts';

const WORDS = ['', 'Poor', 'Fair', 'Good', 'Very good', 'Excellent'];

// Shown once the bill is made: a rating kept by the restaurant, then the public review link or code
// from the company settings when there is one.
export default function DineReview({ api, visit, review, onSent }) {
  const [stars, setStars] = useState(review.mine?.stars || 0);
  const [comment, setComment] = useState(review.mine?.comment || '');
  const [sent, setSent] = useState(Boolean(review.mine));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const send = async () => {
    setBusy(true);
    setError('');
    try {
      await api.review({ visit, stars, comment: comment.trim(), name: localStorage.getItem('dineName') || '' });
      setSent(true);
      onSent();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack alignItems="center" spacing={1.25} sx={{ ...cardSx, p: 2.5, textAlign: 'center' }}>
      <Heading sx={{ fontSize: 20 }}>{sent ? 'Thank you for your review' : 'How was your visit?'}</Heading>
      <Stack direction="row" role="radiogroup" aria-label="Your rating">
        {[1, 2, 3, 4, 5].map((n) => (
          <IconButton
            key={n}
            role="radio"
            aria-checked={stars === n}
            aria-label={`${n} star${n > 1 ? 's' : ''}`}
            onClick={() => {
              setStars(n);
              setSent(false);
            }}
            sx={{ color: n <= stars ? '#f2a900' : '#cfc6b6', p: 0.5 }}
          >
            {n <= stars ? <StarRoundedIcon sx={{ fontSize: 40 }} /> : <StarOutlineRoundedIcon sx={{ fontSize: 40 }} />}
          </IconButton>
        ))}
      </Stack>
      <Typography color="text.secondary" sx={{ fontSize: 14 }}>
        {WORDS[stars] || 'Tap a star to rate us'}
      </Typography>
      {stars > 0 && !sent && (
        <>
          <TextField
            fullWidth
            multiline
            minRows={2}
            size="small"
            value={comment}
            placeholder="Tell us more (optional)"
            onChange={(e) => setComment(e.target.value.slice(0, 500))}
            slotProps={{ htmlInput: { 'aria-label': 'Your comment' } }}
          />
          <Button fullWidth size="large" variant="contained" disabled={busy} onClick={send}>
            Send review
          </Button>
        </>
      )}
      {error && (
        <Alert severity="error" sx={{ width: '100%' }}>
          {error}
        </Alert>
      )}
      {review.link && (
        <Button fullWidth variant="outlined" href={review.link} target="_blank" rel="noopener noreferrer">
          Write a public review
        </Button>
      )}
      {review.image && !review.link && (
        <>
          <Box component="img" src={assetUrl(review.image)} alt="Review code" sx={{ width: 170, height: 170, objectFit: 'contain', bgcolor: '#fff', borderRadius: 3, p: 1 }} />
          <Typography variant="caption" color="text.secondary">
            Press and hold the code to open it, or scan it with another phone.
          </Typography>
        </>
      )}
    </Stack>
  );
}

DineReview.propTypes = {
  api: PropTypes.object.isRequired,
  visit: PropTypes.string.isRequired,
  review: PropTypes.shape({ link: PropTypes.string, image: PropTypes.string, mine: PropTypes.object }).isRequired,
  onSent: PropTypes.func.isRequired
};
