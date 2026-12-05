import React, { useState } from 'react';
import PropTypes from 'prop-types';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import Popover from '@mui/material/Popover';
import Tooltip from '@mui/material/Tooltip';
import ButtonBase from '@mui/material/ButtonBase';
import TextField from '@mui/material/TextField';
import CalendarMonthRoundedIcon from '@mui/icons-material/CalendarMonthRounded';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import RestartAltRoundedIcon from '@mui/icons-material/RestartAltRounded';
import DoneAllRoundedIcon from '@mui/icons-material/DoneAllRounded';
import DateRangeRoundedIcon from '@mui/icons-material/DateRangeRounded';
import TodayRoundedIcon from '@mui/icons-material/TodayRounded';

const PRESET_GROUPS = [
  {
    title: 'Days',
    presets: [
      { id: 'today', label: 'Today', short: 'Today' },
      { id: 'yesterday', label: 'Yesterday', short: 'Yest' },
      { id: '3 d', label: 'Last 3 Days', short: '3 Days' },
      { id: '7 d', label: 'Last 7 Days', short: '7 Days' },
      { id: '15 d', label: 'Last 15 Days', short: '15 Days' }
    ]
  },
  {
    title: 'Months & Years',
    presets: [
      { id: '1 m', label: 'Last 30 Days', short: '1 Month' },
      { id: '3 m', label: 'Last 3 Months', short: '3 Months' },
      { id: '6 m', label: 'Last 6 Months', short: '6 Months' },
      { id: '1 y', label: 'Last 1 Year', short: '1 Year' }
    ]
  }
];

export default function FloatingDashboardDateFilter({
  selectedRange = { from: '', to: '' },
  timeframe = 'today',
  onApplyRange,
  onResetToday
}) {
  const [anchorEl, setAnchorEl] = useState(null);
  const [customFrom, setCustomFrom] = useState(selectedRange.from || '');
  const [customTo, setCustomTo] = useState(selectedRange.to || '');

  const handleOpen = (e) => {
    setCustomFrom(selectedRange.from || '');
    setCustomTo(selectedRange.to || '');
    setAnchorEl(e.currentTarget);
  };

  const handleClose = () => {
    setAnchorEl(null);
  };

  const handleSelectPreset = (presetId) => {
    onApplyRange({ preset: presetId });
    handleClose();
  };

  const handleApplyCustom = () => {
    if (customFrom && customTo) {
      onApplyRange({
        preset: 'custom',
        from: customFrom,
        to: customTo
      });
      handleClose();
    }
  };

  const handleReset = () => {
    onResetToday();
    handleClose();
  };

  const isToday = timeframe === 'today';
  const isCustomActive = timeframe === 'custom';

  return (
    <>
      <Tooltip title="Filter & Sync Dashboard by Date" placement="left" arrow>
        <Box
          onClick={handleOpen}
          sx={{
            position: 'fixed',
            top: '82px',
            right: 0,
            zIndex: 1200,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 0.5,
            px: !isToday ? 1.4 : 1.1,
            height: 38,
            bgcolor: !isToday ? '#DE5A3D' : '#131E2C',
            color: '#FFFFFF',
            borderRadius: '20px 0 0 20px',
            boxShadow: !isToday ? '0 8px 24px -2px rgba(222, 90, 61, 0.5)' : '0 6px 20px -2px rgba(19, 30, 44, 0.35)',
            border: '1.5px solid rgba(255, 255, 255, 0.22)',
            borderRight: 'none',
            cursor: 'pointer',
            transition: 'all 0.3s cubic-bezier(0.34, 1.56, 0.64, 1)',
            backdropFilter: 'blur(10px)',
            '&:hover': {
              bgcolor: !isToday ? '#C84E34' : '#000000',
              transform: 'translateX(-4px) scale(1.04)',
              boxShadow: !isToday ? '0 10px 28px rgba(222, 90, 61, 0.6)' : '0 8px 24px rgba(0, 0, 0, 0.45)'
            },
            '&:active': {
              transform: 'translateX(-2px) scale(0.95)'
            }
          }}
        >
          <CalendarMonthRoundedIcon sx={{ fontSize: 18, color: '#FFFFFF' }} />
          {!isToday && (
            <Typography
              sx={{ fontSize: '0.68rem', fontWeight: 900, color: '#FFFFFF', letterSpacing: '0.02em', textTransform: 'uppercase' }}
            >
              {timeframe === 'custom' ? 'Custom' : timeframe}
            </Typography>
          )}
        </Box>
      </Tooltip>

      {/* Date Filter Sleek Popover */}
      <Popover
        open={Boolean(anchorEl)}
        anchorEl={anchorEl}
        onClose={handleClose}
        anchorOrigin={{
          vertical: 'top',
          horizontal: 'left'
        }}
        transformOrigin={{
          vertical: 'top',
          horizontal: 'right'
        }}
        PaperProps={{
          sx: {
            p: 2.2,
            width: 340,
            borderRadius: '24px',
            boxShadow: '0 24px 48px -12px rgba(15, 23, 42, 0.25), 0 0 0 1px rgba(15, 23, 42, 0.08)',
            bgcolor: '#FFFFFF',
            border: '1px solid #F1ECE8',
            mt: 0.5,
            mr: 1.5,
            overflow: 'hidden'
          }
        }}
      >
        <Stack spacing={2}>
          {/* Header */}
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Stack direction="row" spacing={1} alignItems="center">
              <Box
                sx={{
                  width: 32,
                  height: 32,
                  borderRadius: '10px',
                  bgcolor: '#FFF1EE',
                  display: 'grid',
                  placeItems: 'center'
                }}
              >
                <CalendarMonthRoundedIcon sx={{ fontSize: 18, color: '#DE5A3D' }} />
              </Box>
              <Box>
                <Typography sx={{ fontSize: '0.85rem', fontWeight: 900, color: '#0F172A', letterSpacing: '-0.01em', lineHeight: 1.1 }}>
                  SYNC DASHBOARD
                </Typography>
                <Typography sx={{ fontSize: '0.65rem', fontWeight: 600, color: '#94A3B8' }}>Filter metrics by date period</Typography>
              </Box>
            </Stack>

            <ButtonBase
              onClick={handleReset}
              sx={{
                px: 1,
                py: 0.5,
                borderRadius: '10px',
                bgcolor: '#F8FAFC',
                border: '1px solid #E2E8F0',
                color: '#334155',
                fontSize: '0.68rem',
                fontWeight: 800,
                display: 'flex',
                alignItems: 'center',
                gap: 0.4,
                transition: 'all 0.15s',
                '&:hover': { bgcolor: '#0F172A', color: '#FFFFFF', borderColor: '#0F172A' }
              }}
            >
              <RestartAltRoundedIcon sx={{ fontSize: 13 }} />
              Today
            </ButtonBase>
          </Stack>

          {/* Preset Buttons Grouped */}
          {PRESET_GROUPS.map((group) => (
            <Box key={group.title}>
              <Typography
                sx={{
                  fontSize: '0.64rem',
                  fontWeight: 800,
                  color: '#94A3B8',
                  mb: 0.8,
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em'
                }}
              >
                {group.title}
              </Typography>
              <Stack direction="row" flexWrap="wrap" gap={0.6}>
                {group.presets.map((preset) => {
                  const isSelected = timeframe === preset.id;
                  return (
                    <ButtonBase
                      key={preset.id}
                      onClick={() => handleSelectPreset(preset.id)}
                      sx={{
                        flex: '1 1 auto',
                        py: 0.65,
                        px: 1,
                        borderRadius: '10px',
                        fontSize: '0.72rem',
                        fontWeight: 800,
                        bgcolor: isSelected ? '#DE5A3D' : '#F8FAFC',
                        color: isSelected ? '#FFFFFF' : '#334155',
                        border: '1px solid',
                        borderColor: isSelected ? '#DE5A3D' : '#E2E8F0',
                        boxShadow: isSelected ? '0 4px 12px rgba(222, 90, 61, 0.25)' : 'none',
                        transition: 'all 0.15s ease',
                        '&:hover': {
                          bgcolor: isSelected ? '#C84E34' : '#F1F5F9',
                          borderColor: isSelected ? '#C84E34' : '#CBD5E1',
                          transform: 'translateY(-1px)'
                        }
                      }}
                    >
                      <Stack direction="row" spacing={0.4} alignItems="center" justifyContent="center">
                        {isSelected && <CheckRoundedIcon sx={{ fontSize: 13, color: '#FFFFFF' }} />}
                        <span>{preset.label}</span>
                      </Stack>
                    </ButtonBase>
                  );
                })}
              </Stack>
            </Box>
          ))}

          {/* Custom Date Range Card */}
          <Box
            sx={{
              p: 1.4,
              borderRadius: '16px',
              bgcolor: '#FAF8F7',
              border: '1px solid #F1ECE8'
            }}
          >
            <Stack direction="row" spacing={0.6} alignItems="center" sx={{ mb: 1 }}>
              <DateRangeRoundedIcon sx={{ fontSize: 15, color: '#DE5A3D' }} />
              <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#0F172A', textTransform: 'uppercase' }}>
                Custom Date Range
              </Typography>
            </Stack>

            <Stack spacing={1}>
              <Stack direction="row" spacing={0.8}>
                <Box sx={{ flex: 1 }}>
                  <Typography sx={{ fontSize: '0.62rem', fontWeight: 700, color: '#64748B', mb: 0.3 }}>From</Typography>
                  <TextField
                    type="date"
                    size="small"
                    value={customFrom}
                    onChange={(e) => setCustomFrom(e.target.value)}
                    fullWidth
                    sx={{
                      '& .MuiInputBase-root': {
                        borderRadius: '10px',
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        bgcolor: '#FFFFFF',
                        height: 34
                      }
                    }}
                  />
                </Box>
                <Box sx={{ flex: 1 }}>
                  <Typography sx={{ fontSize: '0.62rem', fontWeight: 700, color: '#64748B', mb: 0.3 }}>To</Typography>
                  <TextField
                    type="date"
                    size="small"
                    value={customTo}
                    onChange={(e) => setCustomTo(e.target.value)}
                    fullWidth
                    sx={{
                      '& .MuiInputBase-root': {
                        borderRadius: '10px',
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        bgcolor: '#FFFFFF',
                        height: 34
                      }
                    }}
                  />
                </Box>
              </Stack>

              <ButtonBase
                onClick={handleApplyCustom}
                disabled={!customFrom || !customTo}
                sx={{
                  width: '100%',
                  py: 0.8,
                  borderRadius: '10px',
                  bgcolor: isCustomActive ? '#DE5A3D' : '#131E2C',
                  color: '#FFFFFF',
                  fontSize: '0.72rem',
                  fontWeight: 800,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 0.5,
                  boxShadow: isCustomActive ? '0 4px 14px rgba(222, 90, 61, 0.35)' : 'none',
                  transition: 'all 0.2s',
                  '&:hover': {
                    bgcolor: isCustomActive ? '#C84E34' : '#000000',
                    transform: 'translateY(-1px)'
                  },
                  '&.Mui-disabled': {
                    bgcolor: '#E2E8F0',
                    color: '#94A3B8',
                    cursor: 'not-allowed'
                  }
                }}
              >
                <DoneAllRoundedIcon sx={{ fontSize: 14 }} />
                Sync Entire Dashboard
              </ButtonBase>
            </Stack>
          </Box>

          {/* Active Period Status Bar */}
          <Box
            sx={{
              py: 0.7,
              px: 1.2,
              borderRadius: '10px',
              bgcolor: '#F1F5F9',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 0.5
            }}
          >
            <TodayRoundedIcon sx={{ fontSize: 14, color: '#64748B' }} />
            <Typography sx={{ fontSize: '0.66rem', fontWeight: 700, color: '#475569' }}>
              Active Period:{' '}
              <span style={{ color: '#0F172A', fontWeight: 900 }}>
                {selectedRange.from} {selectedRange.to && selectedRange.to !== selectedRange.from ? `➔ ${selectedRange.to}` : ''}
              </span>
            </Typography>
          </Box>
        </Stack>
      </Popover>
    </>
  );
}

FloatingDashboardDateFilter.propTypes = {
  selectedRange: PropTypes.shape({
    from: PropTypes.string,
    to: PropTypes.string
  }),
  timeframe: PropTypes.string,
  onApplyRange: PropTypes.func.isRequired,
  onResetToday: PropTypes.func.isRequired
};
