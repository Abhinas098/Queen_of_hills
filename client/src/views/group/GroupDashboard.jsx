import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import Alert from '@mui/material/Alert';
import AppBar from '@mui/material/AppBar';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Container from '@mui/material/Container';
import Grid from '@mui/material/Grid';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Toolbar from '@mui/material/Toolbar';
import Typography from '@mui/material/Typography';

import { IconBuildingSkyscraper, IconLogout } from '@tabler/icons-react';

import axios from '../../utils/axios';
import useAuth from '../../hooks/useAuth';

function PropertyCard({ property }) {
  const city = property.printConfig?.city;
  const state = property.printConfig?.stateName;
  const location = [city, state].filter(Boolean).join(', ');

  return (
    <Paper variant="outlined" sx={{ p: 2.5, borderRadius: 2, height: '100%' }}>
      <Stack direction="row" alignItems="flex-start" justifyContent="space-between" spacing={1}>
        <Box>
          <Typography variant="subtitle1" fontWeight={700}>{property.name}</Typography>
          {location && (
            <Typography variant="caption" color="text.secondary" display="block">{location}</Typography>
          )}
        </Box>
        <Chip
          label={property.active ? 'Active' : 'Inactive'}
          size="small"
          color={property.active ? 'success' : 'default'}
          sx={{ fontWeight: 600, fontSize: 11, flexShrink: 0 }}
        />
      </Stack>
      <Stack direction="row" spacing={0.75} flexWrap="wrap" gap={0.5} mt={1.5}>
        {(property.modules || []).map((m) => (
          <Chip key={m} label={m} size="small" variant="outlined" sx={{ fontSize: 10, height: 20 }} />
        ))}
      </Stack>
    </Paper>
  );
}

export default function GroupDashboard() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [properties, setProperties] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    axios
      .get('/api/v1/group-admin/properties')
      .then((res) => setProperties(res.data.data || []))
      .catch(() => setError('Failed to load properties'))
      .finally(() => setLoading(false));
  }, []);

  const handleLogout = () => {
    logout();
    navigate('/group/login', { replace: true });
  };

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: 'grey.50' }}>
      {/* Deliberately its own minimal top bar, not the operational app's Sidebar/MainLayout —
          a Group Admin has no role in the tenant RBAC model and should never see, or be one
          click away from, any operational module. See docs/FUTURE-PLAN-multi-property.md §7.3. */}
      <AppBar position="static" color="inherit" elevation={0} sx={{ borderBottom: '1px solid', borderColor: 'divider' }}>
        <Toolbar>
          <Stack direction="row" alignItems="center" spacing={1.5} sx={{ flexGrow: 1 }}>
            <Avatar sx={{ bgcolor: 'primary.main', width: 36, height: 36 }}>
              <IconBuildingSkyscraper size={20} />
            </Avatar>
            <Box>
              <Typography variant="subtitle1" fontWeight={700} lineHeight={1.2}>
                {user?.groupName || 'Group Dashboard'}
              </Typography>
              <Typography variant="caption" color="text.secondary">{user?.email}</Typography>
            </Box>
          </Stack>
          <Button startIcon={<IconLogout size={18} />} onClick={handleLogout} sx={{ textTransform: 'none' }}>
            Sign Out
          </Button>
        </Toolbar>
      </AppBar>

      <Container maxWidth="lg" sx={{ py: 4 }}>
        <Typography variant="h3" fontWeight={700} mb={0.5}>Properties</Typography>
        <Typography variant="body2" color="text.secondary" mb={3}>
          {properties.length} propert{properties.length === 1 ? 'y' : 'ies'} in your group — read-only overview.
        </Typography>

        <Alert severity="info" sx={{ mb: 3, borderRadius: 2 }}>
          Revenue and occupancy figures aren't shown here yet — that depends on a decision your
          Super Admin still needs to confirm (whether properties share one GST/legal entity).
          This view will grow once that's settled.
        </Alert>

        {error && <Alert severity="error" sx={{ mb: 3, borderRadius: 2 }}>{error}</Alert>}

        {loading ? (
          <Stack alignItems="center" py={6}><CircularProgress /></Stack>
        ) : properties.length === 0 ? (
          <Paper variant="outlined" sx={{ p: 4, borderRadius: 2, textAlign: 'center' }}>
            <Typography color="text.secondary">
              No properties are linked to your group yet. Ask your Super Admin to assign one from
              the Companies page.
            </Typography>
          </Paper>
        ) : (
          <Grid container spacing={2}>
            {properties.map((p) => (
              <Grid size={{ xs: 12, sm: 6, md: 4 }} key={p.tenantId}>
                <PropertyCard property={p} />
              </Grid>
            ))}
          </Grid>
        )}
      </Container>
    </Box>
  );
}
