import { useEffect, useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';

import Autocomplete from '@mui/material/Autocomplete';
import TextField from '@mui/material/TextField';
import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import Typography from '@mui/material/Typography';
import CircularProgress from '@mui/material/CircularProgress';
import { IconBuilding } from '@tabler/icons-react';

import useAuth from '../../../../hooks/useAuth';
import axios from '../../../../utils/axios';

const PLAN_COLORS = {
  full: 'primary',
  restaurant: 'success',
  takeaway: 'warning',
  'hotel-banquet': 'info',
  'restaurant-takeaway': 'secondary',
};

export default function CompanySelector() {
  const { user, selectedTenant, setSelectedTenant } = useAuth();
  const navigate = useNavigate();

  const [options, setOptions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [inputValue, setInputValue] = useState('');
  const debounceRef = useRef(null);

  const fetchCompanies = async (search = '') => {
    setLoading(true);
    try {
      const res = await axios.get('/api/v1/super-admin/companies', {
        params: { search, limit: 50 },
      });
      setOptions(res.data.data || []);
    } catch {
      setOptions([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user?.isSuperAdmin) fetchCompanies();
  }, [user?.isSuperAdmin]);

  // Only render for super admin — after all hooks, so hook order never changes.
  if (!user?.isSuperAdmin) return null;

  const handleInputChange = (_, value) => {
    setInputValue(value);
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => fetchCompanies(value), 300);
  };

  const handleChange = (_, company) => {
    setSelectedTenant(company);
    if (company) {
      navigate('/admin/companies');
    }
  };

  return (
    <Box sx={{ width: { xs: 180, sm: 260, md: 320 }, mx: 2 }}>
      <Autocomplete
        size="small"
        options={options}
        value={selectedTenant}
        inputValue={inputValue}
        onInputChange={handleInputChange}
        onChange={handleChange}
        loading={loading}
        getOptionLabel={(o) => o.name || ''}
        isOptionEqualToValue={(o, v) => o.tenantId === v?.tenantId}
        renderOption={(props, option) => (
          <Box component="li" {...props} key={option.tenantId} sx={{ gap: 1 }}>
            <Box
              sx={{
                width: 28, height: 28, borderRadius: 1,
                bgcolor: 'primary.light', display: 'flex',
                alignItems: 'center', justifyContent: 'center', flexShrink: 0,
              }}
            >
              <Typography variant="caption" fontWeight={700} color="primary.dark">
                {option.name?.charAt(0).toUpperCase()}
              </Typography>
            </Box>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography variant="body2" noWrap fontWeight={500}>{option.name}</Typography>
              <Typography variant="caption" color="text.secondary" noWrap>/{option.tenantId}</Typography>
            </Box>
            <Chip
              label={option.plan}
              size="small"
              color={PLAN_COLORS[option.plan] || 'default'}
              sx={{ fontSize: 10, height: 18 }}
            />
          </Box>
        )}
        renderInput={(params) => (
          <TextField
            {...params}
            placeholder="Select company..."
            InputProps={{
              ...params.InputProps,
              startAdornment: (
                <IconBuilding size={16} style={{ marginLeft: 6, marginRight: 4, opacity: 0.5 }} />
              ),
              endAdornment: (
                <>
                  {loading ? <CircularProgress size={14} /> : null}
                  {params.InputProps.endAdornment}
                </>
              ),
            }}
            sx={{
              '& .MuiOutlinedInput-root': {
                borderRadius: 6,
                bgcolor: 'background.paper',
                fontSize: 13,
              },
            }}
          />
        )}
        clearOnEscape
        blurOnSelect
      />
    </Box>
  );
}
