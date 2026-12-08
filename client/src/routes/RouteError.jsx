import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';

// Shown when a page fails to load or draw, in place of the router's developer error screen.
export default function RouteError() {
  return (
    <Box sx={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', p: 3 }}>
      <Typography variant="h3" sx={{ mb: 1, textAlign: 'center' }}>
        Something went wrong
      </Typography>
      <Typography sx={{ mb: 3, textAlign: 'center', color: 'text.secondary' }}>Reload the page to continue.</Typography>
      <Button variant="contained" onClick={() => window.location.reload()}>
        Reload
      </Button>
    </Box>
  );
}
