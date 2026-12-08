// The KOT / BOT preview: each ticket drawn from the very document that will print, one under the other.
import PropTypes from 'prop-types';

import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';

import { buildThermalReceiptHtml } from '../utils';

// On screen the receipt page has a grey surround and fills the window; neither belongs in a preview.
const SCREEN_FIX = '<style>@media screen{html{display:block;background:#fff;min-height:0}body{box-shadow:none;width:100%;padding:12px;margin:0}}</style>';

const fit = (event) => {
  const frame = event.currentTarget;
  frame.style.height = `${(frame.contentDocument?.body?.offsetHeight || 318) + 2}px`;
};

const previewHtml = (slip) =>
  buildThermalReceiptHtml({ ...slip, compactKotNo: 'on print' })
    .replace(/<script>[\s\S]*?<\/script>/, '')
    .replace('</head>', `${SCREEN_FIX}</head>`);

export default function TicketPreviews({ slips, ready }) {
  if (!ready) {
    return (
      <Stack alignItems="center" sx={{ py: 5 }}>
        <CircularProgress size={26} />
      </Stack>
    );
  }
  return (
    <Stack spacing={1.5}>
      {slips.length > 1 && (
        <Typography variant="caption" color="text.secondary">
          Two separate tickets will print.
        </Typography>
      )}
      {slips.map((slip) => (
        <Box key={slip.ticketKind}>
          <Typography variant="caption" sx={{ display: 'block', mb: 0.5, fontWeight: 800, color: slip.ticketKind === 'BOT' ? '#7c3aed' : '#c2410c' }}>
            {slip.ticketKind === 'BOT' ? 'BOT · Bar' : 'KOT · Kitchen'}
          </Typography>
          <Box
            component="iframe"
            title={`${slip.ticketKind} preview`}
            sandbox="allow-same-origin"
            srcDoc={previewHtml(slip)}
            onLoad={fit}
            sx={{ display: 'block', width: '100%', height: 320, bgcolor: '#fff', border: '1px solid rgba(148,163,184,0.25)', borderRadius: 2 }}
          />
        </Box>
      ))}
    </Stack>
  );
}

TicketPreviews.propTypes = { slips: PropTypes.array.isRequired, ready: PropTypes.bool.isRequired };
