// import { Link as RouterLink } from 'react-router-dom';

// material-ui
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';

export default function Footer() {
  return (
    <Stack
      direction={{ xs: 'column', sm: 'row' }}
      spacing={1}
      sx={{
        alignItems: { xs: 'flex-start', sm: 'center' },
        justifyContent: 'space-between',
        pt: 3,
        mt: 'auto'
      }}
    >
      <Typography variant="caption">
        &copy; All rights reserved{' '}
        <Typography component={Link} href="https://softynex.in/" underline="hover" target="_blank" color="secondary.main">
          Softynex Pvt Ltd
        </Typography>
      </Typography>
      {/* <Typography variant="caption" color="text.secondary">
        Developed by{' '}
        <Link
          href="https://www.linkedin.com/in/tanmay-gain"
          underline="hover"
          target="_blank"
          rel="noreferrer"
          color="secondary.main"
        >
          Gain
        </Link>
      </Typography> */}
    </Stack>
  );
}
