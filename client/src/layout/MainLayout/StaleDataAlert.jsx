import { useDispatch, useSelector } from 'react-redux';

import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';

import { fetchRestaurantData } from '../../store/slices/restaurant';

// Shown when a restaurant refresh failed in part and the screen still holds the earlier data.
export default function StaleDataAlert() {
  const dispatch = useDispatch();
  const failed = useSelector((state) => state.restaurant.operationsFailed || state.restaurant.catalogFailed);
  const loading = useSelector((state) => state.restaurant.loading);

  if (!failed) return null;

  return (
    <Alert
      severity="warning"
      sx={{ mb: 2, alignItems: 'center' }}
      action={
        <Button color="inherit" size="small" disabled={loading} onClick={() => dispatch(fetchRestaurantData())}>
          Retry
        </Button>
      }
    >
      Could not refresh some restaurant data. What you see may be out of date.
    </Alert>
  );
}
