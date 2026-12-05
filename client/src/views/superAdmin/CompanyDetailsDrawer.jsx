import PropTypes from 'prop-types';

import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Drawer from '@mui/material/Drawer';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';

import {
  IconBuilding,
  IconCalendar,
  IconEdit,
  IconLayersLinked,
  IconLink,
  IconMail,
  IconSettings,
  IconShieldCheck,
  IconUsers,
  IconX,
} from '@tabler/icons-react';

const PLAN_LABELS = {
  full: 'Full',
  restaurant: 'Restaurant',
  takeaway: 'Take Away',
  'hotel-restaurant': 'Hotel + Restaurant',
  'hotel-restaurant-banquet': 'Hotel + Rest. + Banquet',
  'hotel-banquet': 'Hotel + Banquet',
  'restaurant-takeaway': 'Rest. + Take Away',
};

const PLAN_COLORS = {
  full: '#1976d2',
  restaurant: '#388e3c',
  takeaway: '#f57c00',
  'hotel-banquet': '#00838f',
  'restaurant-takeaway': '#7b1fa2',
};

function CompanyAvatar({ name, size = 56 }) {
  const letter = (name || '?').charAt(0).toUpperCase();
  const palette = ['#1976d2', '#388e3c', '#f57c00', '#7b1fa2', '#c62828', '#00838f'];
  const bg = palette[letter.charCodeAt(0) % palette.length];
  return (
    <Avatar sx={{ width: size, height: size, bgcolor: bg, fontSize: size * 0.38, fontWeight: 700 }}>
      {letter}
    </Avatar>
  );
}

function InfoCard({ icon, iconColor, label, value, valueColor, span }) {
  return (
    <Box sx={{
      display: 'flex',
      alignItems: 'center',
      gap: 1.75,
      p: 1.75,
      bgcolor: 'background.paper',
      borderRadius: 2,
      border: '1px solid',
      borderColor: 'divider',
      ...(span && { gridColumn: '1 / -1' }),
    }}>
      <Box sx={{
        width: 42,
        height: 42,
        borderRadius: '50%',
        bgcolor: `${iconColor}18`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        color: iconColor,
      }}>
        {icon}
      </Box>
      <Box sx={{ minWidth: 0 }}>
        <Typography variant="caption" color="text.secondary" fontWeight={500} display="block" noWrap>
          {label}
        </Typography>
        <Typography
          variant="body2"
          fontWeight={700}
          color={valueColor || 'text.primary'}
          sx={{ wordBreak: 'break-word' }}
        >
          {value || '—'}
        </Typography>
      </Box>
    </Box>
  );
}

const fmt = (d) =>
  d ? new Date(d).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }) : null;

export default function CompanyDetailsDrawer({ company, open, onClose, onEdit }) {
  if (!company) return null;

  const planLabel = PLAN_LABELS[company.plan] || company.plan;
  const planColor = PLAN_COLORS[company.plan] || '#1976d2';
  const billingStatus = company.billing?.status || (company.active ? 'active' : 'inactive');
  const maxUsers = company.billing?.maxUsers ?? null;
  const expiresAt = company.billing?.expiresAt ?? null;
  const contact = company.contact || {};
  const modules = company.modules?.join(', ') || planLabel;

  const statusColor = {
    active: 'success.main',
    inactive: 'text.secondary',
    suspended: 'error.main',
  };

  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={onClose}
      PaperProps={{ sx: { width: { xs: '100%', sm: 460 }, display: 'flex', flexDirection: 'column' } }}
    >
      {/* Header */}
      <Box sx={{
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        p: 2.5,
        borderBottom: '1px solid',
        borderColor: 'divider',
        flexShrink: 0,
      }}>
        <Stack direction="row" spacing={2} alignItems="center">
          <CompanyAvatar name={company.name} />
          <Box>
            <Typography variant="h5" fontWeight={700} lineHeight={1.3}>{company.name}</Typography>
            <Stack direction="row" spacing={0.75} mt={0.75} flexWrap="wrap" gap={0.5}>
              <Chip
                label={company.active ? 'active' : 'inactive'}
                size="small"
                color={company.active ? 'success' : 'default'}
                sx={{ fontSize: 11, height: 22, fontWeight: 600 }}
              />
              <Chip
                label={planLabel}
                size="small"
                variant="outlined"
                sx={{ fontSize: 11, height: 22, borderColor: planColor, color: planColor, fontWeight: 600 }}
              />
              {company.groupId && (
                <Chip
                  label={`Group: ${company.groupId}`}
                  size="small"
                  variant="outlined"
                  sx={{ fontSize: 11, height: 22, fontWeight: 600 }}
                />
              )}
            </Stack>
          </Box>
        </Stack>
        <IconButton size="small" onClick={onClose} sx={{ mt: -0.5, ml: 1, flexShrink: 0 }}>
          <IconX size={18} />
        </IconButton>
      </Box>

      {/* Scrollable content */}
      <Box sx={{ p: 2.5, overflowY: 'auto', flex: 1 }}>
        {/* Edit button */}
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', mb: 3 }}>
          <Button
            variant="contained"
            size="small"
            startIcon={<IconEdit size={15} />}
            onClick={() => { onClose(); onEdit(company); }}
            sx={{ borderRadius: 2, textTransform: 'none', px: 2, fontWeight: 600 }}
          >
            Edit Info
          </Button>
        </Box>

        {/* General Information */}
        <Typography
          variant="caption"
          fontWeight={700}
          color="text.secondary"
          display="block"
          mb={1.5}
          sx={{ letterSpacing: 1, textTransform: 'uppercase' }}
        >
          General Information
        </Typography>
        <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.25, mb: 3 }}>
          <InfoCard icon={<IconBuilding size={19} />} iconColor="#1976d2" label="Company Name" value={company.name} />
          <InfoCard icon={<IconLink size={19} />} iconColor="#7b1fa2" label="URL Key" value={company.tenantId} />
          <InfoCard
            icon={<IconShieldCheck size={19} />}
            iconColor={company.active ? '#388e3c' : '#9e9e9e'}
            label="Status"
            value={company.active ? 'Active' : 'Inactive'}
            valueColor={company.active ? 'success.main' : 'text.secondary'}
            span={!contact.email}
          />
          {contact.email && (
            <InfoCard icon={<IconMail size={19} />} iconColor="#f57c00" label="Contact Email" value={contact.email} />
          )}
          {contact.phone && (
            <InfoCard icon={<IconUsers size={19} />} iconColor="#00838f" label="Contact Phone" value={contact.phone} span />
          )}
        </Box>

        {/* Plan & Billing */}
        <Typography
          variant="caption"
          fontWeight={700}
          color="text.secondary"
          display="block"
          mb={1.5}
          sx={{ letterSpacing: 1, textTransform: 'uppercase' }}
        >
          Plan & Billing
        </Typography>
        <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.25 }}>
          <InfoCard
            icon={<IconShieldCheck size={19} />}
            iconColor={billingStatus === 'active' ? '#388e3c' : billingStatus === 'suspended' ? '#c62828' : '#9e9e9e'}
            label="Status"
            value={billingStatus.charAt(0).toUpperCase() + billingStatus.slice(1)}
            valueColor={statusColor[billingStatus]}
          />
          <InfoCard icon={<IconSettings size={19} />} iconColor={planColor} label="Current Plan" value={planLabel} />
          <InfoCard icon={<IconCalendar size={19} />} iconColor="#00838f" label="Expiry Date" value={expiresAt ? fmt(expiresAt) : 'Never'} />
          <InfoCard icon={<IconUsers size={19} />} iconColor="#1976d2" label="Max Users" value={maxUsers != null ? String(maxUsers) : 'Unlimited'} />
          <InfoCard icon={<IconLayersLinked size={19} />} iconColor="#7b1fa2" label="Modules" value={modules} span />
        </Box>
      </Box>
    </Drawer>
  );
}

CompanyDetailsDrawer.propTypes = {
  company: PropTypes.object,
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onEdit: PropTypes.func.isRequired,
};
