// The restaurants assigned to this admin, in the profile menu. Absent for an admin with only one.
import { useEffect, useState } from 'react';

import Alert from '@mui/material/Alert';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Divider from '@mui/material/Divider';
import List from '@mui/material/List';
import ListItemAvatar from '@mui/material/ListItemAvatar';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';

import { fetchMyRestaurants, switchRestaurant } from '../../../../api/myRestaurants';
import useAuth from '../../../../hooks/useAuth';
import { normalizeRole } from '../../../../utils/accessControl';

const ADMIN_ROLES = ['super admin', 'super-admin', 'super_admin', 'admin'];
const SEARCH_FROM = 7;

export default function MyRestaurants() {
  const { user } = useAuth();
  const isCompanyAdmin = !user?.isSuperAdmin && !user?.isGroupAdmin && ADMIN_ROLES.includes(normalizeRole(user?.role));
  const [restaurants, setRestaurants] = useState([]);
  const [search, setSearch] = useState('');
  const [switching, setSwitching] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isCompanyAdmin) return undefined;
    let cancelled = false;
    fetchMyRestaurants()
      .then((list) => !cancelled && setRestaurants(list))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isCompanyAdmin]);

  if (!isCompanyAdmin || restaurants.length < 2) return null;

  const choose = async (restaurant) => {
    if (restaurant.current || switching) return;
    setSwitching(restaurant.tenantId);
    setError('');
    try {
      await switchRestaurant(restaurant.tenantId);
    } catch (err) {
      setError(err?.message || 'Could not switch restaurant.');
      setSwitching('');
    }
  };

  const shown = restaurants.filter((r) => `${r.name} ${r.city}`.toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <Box sx={{ pt: 1.5 }}>
      <Typography variant="subtitle1">My Restaurants ({restaurants.length})</Typography>
      {restaurants.length >= SEARCH_FROM && (
        <TextField size="small" fullWidth placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} sx={{ mt: 1 }} />
      )}
      {error && (
        <Alert severity="error" sx={{ mt: 1 }}>
          {error}
        </Alert>
      )}
      <List dense sx={{ maxHeight: 260, overflowY: 'auto', width: '100%' }}>
        {shown.map((restaurant) => (
          <ListItemButton
            key={restaurant.tenantId}
            selected={restaurant.current}
            disabled={Boolean(switching) && switching !== restaurant.tenantId}
            onClick={() => choose(restaurant)}
            sx={{ borderRadius: 2 }}
          >
            <ListItemAvatar sx={{ minWidth: 48 }}>
              <Avatar src={restaurant.logo || undefined} sx={{ width: 34, height: 34 }}>
                {restaurant.name.charAt(0).toUpperCase()}
              </Avatar>
            </ListItemAvatar>
            <ListItemText primary={restaurant.name} secondary={restaurant.city || restaurant.tenantId} />
            {switching === restaurant.tenantId && <CircularProgress size={18} />}
            {restaurant.current && <Chip size="small" color="primary" label="Current" />}
          </ListItemButton>
        ))}
      </List>
      <Divider />
    </Box>
  );
}
