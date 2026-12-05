import PropTypes from 'prop-types';
import { useEffect, useState } from 'react';

import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';

// A heavy page takes long to build, and until then the previous page stays on screen. This shows a
// loading screen first, so a click is answered at once.
export default function DeferredPage({ children }) {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    // The timeout runs after the frame, so the loading screen is painted before the page is built.
    let timer;
    const frame = window.requestAnimationFrame(() => {
      timer = window.setTimeout(() => setReady(true), 0);
    });
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, []);

  if (ready) return children;

  return (
    <Box role="status" sx={{ flex: 1, minHeight: '50vh', display: 'grid', placeItems: 'center', px: 2 }}>
      <Stack spacing={1.5} alignItems="center">
        <CircularProgress />
        <Typography variant="body2" color="text.secondary">
          Loading...
        </Typography>
      </Stack>
    </Box>
  );
}

DeferredPage.propTypes = {
  children: PropTypes.node.isRequired
};
