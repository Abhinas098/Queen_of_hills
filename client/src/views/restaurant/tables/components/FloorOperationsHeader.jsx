import React, { useMemo } from 'react';
import PropTypes from 'prop-types';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import Button from '@mui/material/Button';
import Tooltip from '@mui/material/Tooltip';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import RestaurantMenuRoundedIcon from '@mui/icons-material/RestaurantMenuRounded';
import LocalBarRoundedIcon from '@mui/icons-material/LocalBarRounded';
import ViewStreamRoundedIcon from '@mui/icons-material/ViewStreamRounded';
import GridViewRoundedIcon from '@mui/icons-material/GridViewRounded';
import MoreHorizRoundedIcon from '@mui/icons-material/MoreHorizRounded';
import TableRowsRoundedIcon from '@mui/icons-material/TableRowsRounded';
import TableZoomButton from './TableZoomButton';

export default function FloorOperationsHeader({
  // Channel Master (2026-11-22) — pills is now the source of the segmented switcher below;
  // defaults mirror the old hardcoded two-option Dining/Bar switcher for callers that don't pass it.
  pills = [
    { key: 'dine-in', label: 'Dine In', emoji: '🍽️', color: '#DE5A3D' },
    { key: 'bar', label: 'Bar', emoji: '🍸', color: '#0F766E' }
  ],
  selectedTableView = 'dine-in',
  onTableViewChange,
  selectedStatus = 'All',
  onStatusChange,
  selectedZone = 'All',
  onZoneChange,
  layoutMode = 'ribbon',
  onLayoutModeChange,
  floorZones = [],
  zoneCounts = {},
  statusCounts = { all: 0, available: 0, occupied: 0, cleaning: 0, reserved: 0 },
  canCreateTables = false,
  onCreateTable,
  isCashierTableView = false,
  tableZoom,
  onTableZoomChange
}) {
  const statusPills = useMemo(
    () => [
      { id: 'All', label: 'All', count: statusCounts.all || 0, dotColor: '#334155' },
      { id: 'Available', label: 'Available', count: statusCounts.available || 0, dotColor: '#0F9D58' },
      { id: 'Occupied', label: 'Occupied', count: statusCounts.occupied || 0, dotColor: '#DE5A3D' },
      { id: 'Cleaning', label: 'Cleaning', count: statusCounts.cleaning || 0, dotColor: '#64748B' },
      { id: 'Reserved', label: 'Reserved', count: statusCounts.reserved || 0, dotColor: '#9333EA' }
    ],
    [statusCounts]
  );

  const layoutOptions = [
    { id: 'ribbon', label: '1. Ribbon' },
    { id: 'smart-pod', label: '2. Smart Pod' },
    { id: 'seat-dots', label: '3. Seat Dots' },
    { id: 'compact', label: '4. Compact' }
  ];

  return (
    <Box
      sx={{
        width: '100%',
        mb: 1.5,
        bgcolor: '#FFFFFF',
        borderRadius: '20px',
        p: { xs: 1.5, sm: 2 },
        border: '1px solid #F1ECE8',
        boxShadow: '0 2px 12px rgba(19, 30, 44, 0.03)'
      }}
    >
      {/* Top Header Row */}
      <Box
        sx={{
          display: 'flex',
          flexDirection: { xs: 'column', lg: 'row' },
          justifyContent: 'space-between',
          alignItems: { xs: 'stretch', lg: 'center' },
          gap: 1.5,
          mb: 1.5
        }}
      >
        {/* Left: Title + Live Badge + Subtitle */}
        <Box sx={{ minWidth: 0 }}>
          <Stack direction="row" alignItems="center" spacing={1} sx={{ flexWrap: 'wrap', gap: 0.75 }}>
            {/* Orange Fork/Knife Icon Badge */}
            <Box
              sx={{
                width: 32,
                height: 32,
                borderRadius: '50%',
                bgcolor: '#FFF3EE',
                border: '1.5px solid #FFD5C8',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#DE5A3D',
                boxShadow: '0 2px 8px rgba(222, 90, 61, 0.12)',
                flexShrink: 0
              }}
            >
              <RestaurantMenuRoundedIcon sx={{ fontSize: 17 }} />
            </Box>

            <Typography
              variant="h3"
              sx={{
                fontWeight: 900,
                fontSize: { xs: '1.15rem', sm: '1.45rem', md: '1.55rem' },
                color: '#131E2C',
                letterSpacing: '-0.02em',
                lineHeight: 1.1
              }}
            >
              Floor Operations
            </Typography>

            {/* Pulsating Live POS Feed Active Pill */}
            <Box
              sx={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 0.5,
                px: 0.9,
                py: 0.2,
                borderRadius: '20px',
                bgcolor: '#FFF3EE',
                border: '1px solid #FFD5C8',
                color: '#DE5A3D',
                fontSize: '0.65rem',
                fontWeight: 800,
                letterSpacing: '0.01em',
                whiteSpace: 'nowrap'
              }}
            >
              <Box
                sx={{
                  width: 5,
                  height: 5,
                  borderRadius: '50%',
                  bgcolor: '#DE5A3D',
                  boxShadow: '0 0 0 2px rgba(222, 90, 61, 0.25)',
                  animation: 'pulse 2s infinite',
                  '@keyframes pulse': {
                    '0%': { opacity: 1, transform: 'scale(1)' },
                    '50%': { opacity: 0.4, transform: 'scale(1.25)' },
                    '100%': { opacity: 1, transform: 'scale(1)' }
                  }
                }}
              />
              Live Feed
            </Box>
          </Stack>

          <Typography
            variant="body2"
            sx={{
              color: '#64748B',
              mt: 0.35,
              fontSize: '0.74rem',
              fontWeight: 500,
              display: { xs: 'none', sm: 'block' }
            }}
          >
            Manage live seating capacity, active bills, and table turnover speed in real time.
          </Typography>
        </Box>

        {/* Right: Status Filter Pills + Create Button */}
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            width: { xs: '100%', lg: 'auto' },
            justifyContent: { xs: 'space-between', lg: 'flex-end' }
          }}
        >
          <TableZoomButton zoom={tableZoom} onChange={onTableZoomChange} />

          {/* Status Pills wrapped in Terracotta / Orange Container */}
          <Box
            sx={{
              p: 0.4,
              borderRadius: '24px',
              bgcolor: '#FFF7ED',
              border: '1.2px solid #FFEDD5',
              display: 'flex',
              alignItems: 'center',
              gap: 0.5,
              overflowX: 'auto',
              flex: { xs: 1, sm: 'none' },
              minWidth: 0,
              maxWidth: '100%',
              '::-webkit-scrollbar': { display: 'none' }
            }}
          >
            {statusPills.map((pill) => {
              const isSelected = selectedStatus === pill.id;
              return (
                <Box
                  key={pill.id}
                  onClick={() => onStatusChange(pill.id)}
                  sx={{
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 0.5,
                    px: { xs: 0.8, sm: 1.1 },
                    py: 0.35,
                    borderRadius: '20px',
                    bgcolor: isSelected ? '#DE5A3D' : '#FFFFFF',
                    color: isSelected ? '#FFFFFF' : '#334155',
                    border: isSelected ? '1px solid #DE5A3D' : '1px solid #FED7AA',
                    fontSize: '0.72rem',
                    fontWeight: 800,
                    transition: 'all 0.18s ease',
                    userSelect: 'none',
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                    boxShadow: isSelected ? '0 4px 12px rgba(222, 90, 61, 0.25)' : '0 1px 2px rgba(0,0,0,0.02)',
                    '&:hover': {
                      bgcolor: isSelected ? '#C5472B' : '#FFF9F7',
                      borderColor: isSelected ? '#C5472B' : '#FDBA74'
                    }
                  }}
                >
                  <Box
                    sx={{
                      width: 5,
                      height: 5,
                      borderRadius: '50%',
                      bgcolor: isSelected ? '#FFFFFF' : pill.dotColor,
                      flexShrink: 0
                    }}
                  />
                  <Typography sx={{ fontSize: '0.72rem', fontWeight: 800, lineHeight: 1 }}>{pill.label}</Typography>
                  <Box
                    sx={{
                      px: 0.5,
                      py: 0.05,
                      borderRadius: '10px',
                      bgcolor: isSelected ? 'rgba(255,255,255,0.25)' : '#F1F5F9',
                      color: isSelected ? '#FFFFFF' : '#475569',
                      fontSize: '0.64rem',
                      fontWeight: 800,
                      lineHeight: 1.2
                    }}
                  >
                    {pill.count}
                  </Box>
                </Box>
              );
            })}
          </Box>

          {/* Create Table Primary Terracotta Button */}
          {canCreateTables && !isCashierTableView && (
            <Button
              variant="contained"
              startIcon={<AddRoundedIcon sx={{ fontSize: 15 }} />}
              onClick={onCreateTable}
              sx={{
                bgcolor: '#DE5A3D',
                color: '#FFFFFF',
                borderRadius: '20px',
                px: { xs: 1.2, sm: 1.5 },
                py: 0.4,
                fontSize: '0.72rem',
                fontWeight: 800,
                textTransform: 'none',
                whiteSpace: 'nowrap',
                flexShrink: 0,
                boxShadow: '0 4px 12px rgba(222, 90, 61, 0.3)',
                '&:hover': {
                  bgcolor: '#C84E34',
                  boxShadow: '0 6px 16px rgba(222, 90, 61, 0.4)'
                }
              }}
            >
              Create
            </Button>
          )}
        </Box>
      </Box>

      {/* Secondary Controls Row (Floor Switcher, Layout Selector, Zone Filter Chips) */}
      <Stack
        direction={{ xs: 'column', md: 'row' }}
        justifyContent="space-between"
        alignItems={{ xs: 'stretch', md: 'center' }}
        spacing={1.2}
        sx={{
          py: 0.25,
          gap: 1
        }}
      >
        {/* Left Side: Segmented Floor Switcher + Layout Selector */}
        <Stack direction="row" alignItems="center" spacing={1.5} sx={{ flexWrap: 'wrap', gap: 1 }}>
          {/* Segmented Floor Switcher (2026-11-22) — one pill per Channel Master entry (Dine In/Bar
              are seeded rows, same system as any tenant-added channel), plus Event when enabled. */}
          <Box
            sx={{
              display: 'inline-flex',
              flexWrap: 'wrap',
              p: 0.4,
              borderRadius: '24px',
              bgcolor: '#F3ECE7',
              border: '1px solid #E5DCD5'
            }}
          >
            {pills.map((pill) => (
              <Box
                key={pill.key}
                onClick={() => onTableViewChange(pill.key)}
                sx={{
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 0.75,
                  px: 1.5,
                  py: 0.45,
                  borderRadius: '20px',
                  bgcolor: selectedTableView === pill.key ? pill.color : 'transparent',
                  color: selectedTableView === pill.key ? '#FFFFFF' : '#64748B',
                  fontSize: '0.76rem',
                  fontWeight: 800,
                  transition: 'all 0.2s ease',
                  userSelect: 'none',
                  boxShadow: selectedTableView === pill.key ? `0 2px 8px ${pill.color}4D` : 'none'
                }}
              >
                <span>{pill.emoji}</span> {pill.label}
              </Box>
            ))}
          </Box>
        </Stack>

        {/* Right Side: Zone Filter Chips (Wrapped in Clean Container with Black/Dark Charcoal Active Pill) */}
        <Box
          sx={{
            p: 0.4,
            borderRadius: '24px',
            bgcolor: '#F8FAFC',
            border: '1.2px solid #E2E8F0',
            display: 'flex',
            alignItems: 'center',
            overflowX: 'auto',
            width: { xs: '100%', md: 'auto' },
            '::-webkit-scrollbar': { display: 'none' }
          }}
        >
          <Stack direction="row" alignItems="center" spacing={0.75} sx={{ minWidth: 'max-content' }}>
            {floorZones.map((zone) => {
              const isSelected = selectedZone === zone;
              const count = zoneCounts[zone] ?? 0;
              return (
                <Box
                  key={zone}
                  onClick={() => onZoneChange(zone)}
                  sx={{
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 0.65,
                    px: 1.35,
                    py: 0.45,
                    borderRadius: '20px',
                    bgcolor: isSelected ? '#131E2C' : '#FFFFFF',
                    color: isSelected ? '#FFFFFF' : '#475569',
                    border: isSelected ? '1px solid #131E2C' : '1px solid #E2E8F0',
                    fontSize: '0.76rem',
                    fontWeight: 800,
                    transition: 'all 0.15s ease',
                    userSelect: 'none',
                    boxShadow: isSelected ? '0 2px 8px rgba(19, 30, 44, 0.25)' : 'none',
                    '&:hover': {
                      bgcolor: isSelected ? '#1E293B' : '#F1F5F9',
                      borderColor: isSelected ? '#1E293B' : '#CBD5E1'
                    }
                  }}
                >
                  <Typography sx={{ fontSize: '0.76rem', fontWeight: 800 }}>{zone}</Typography>
                  <Box
                    sx={{
                      px: 0.7,
                      py: 0.05,
                      borderRadius: '10px',
                      bgcolor: isSelected ? 'rgba(255,255,255,0.2)' : '#F1F5F9',
                      color: isSelected ? '#FFFFFF' : '#64748B',
                      fontSize: '0.68rem',
                      fontWeight: 800
                    }}
                  >
                    {count}
                  </Box>
                </Box>
              );
            })}
          </Stack>
        </Box>
      </Stack>
    </Box>
  );
}

FloorOperationsHeader.propTypes = {
  pills: PropTypes.arrayOf(PropTypes.shape({
    key: PropTypes.string,
    label: PropTypes.string,
    emoji: PropTypes.string,
    color: PropTypes.string
  })),
  selectedTableView: PropTypes.string,
  onTableViewChange: PropTypes.func.isRequired,
  selectedStatus: PropTypes.string,
  onStatusChange: PropTypes.func.isRequired,
  selectedZone: PropTypes.string,
  onZoneChange: PropTypes.func.isRequired,
  layoutMode: PropTypes.string,
  onLayoutModeChange: PropTypes.func.isRequired,
  floorZones: PropTypes.array,
  zoneCounts: PropTypes.object,
  statusCounts: PropTypes.object,
  canCreateTables: PropTypes.bool,
  onCreateTable: PropTypes.func,
  isCashierTableView: PropTypes.bool,
  tableZoom: PropTypes.number.isRequired,
  onTableZoomChange: PropTypes.func.isRequired
};
