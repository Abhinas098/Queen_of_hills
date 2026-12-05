import React from 'react';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import Button from '@mui/material/Button';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';

export default function KitchenToolbar({ zones = [], selectedZone = 'all', onZoneChange, cookingCount = 0, onMarkAllReady }) {
  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: { xs: 'column', md: 'row' },
        justifyContent: 'space-between',
        alignItems: { xs: 'stretch', md: 'center' },
        gap: 1.25,
        mb: 2
      }}
    >
      {/* ZONE Filter Section */}
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 0.6,
          overflowX: 'auto',
          maxWidth: '100%',
          pb: { xs: 0.25, md: 0 },
          '::-webkit-scrollbar': { display: 'none' }
        }}
      >
        <Typography
          variant="caption"
          sx={{
            fontWeight: 800,
            fontSize: '0.72rem',
            color: '#94A3B8',
            letterSpacing: '0.06em',
            mr: 0.25,
            flexShrink: 0
          }}
        >
          ZONE:
        </Typography>

        {/* All Zones */}
        <Box
          onClick={() => onZoneChange('all')}
          sx={{
            cursor: 'pointer',
            px: 1.3,
            py: 0.4,
            borderRadius: '20px',
            bgcolor: selectedZone === 'all' ? '#0F172A' : '#FFFFFF',
            color: selectedZone === 'all' ? '#FFFFFF' : '#475569',
            border: selectedZone === 'all' ? '1px solid #0F172A' : '1px solid #E2E8F0',
            fontSize: '0.72rem',
            fontWeight: 700,
            transition: 'all 0.15s ease',
            userSelect: 'none',
            whiteSpace: 'nowrap',
            flexShrink: 0,
            '&:hover': {
              bgcolor: selectedZone === 'all' ? '#000000' : '#F8FAFC'
            }
          }}
        >
          All Zones
        </Box>

        {/* Dynamic Zones */}
        {zones.map((zone) => {
          const zoneKey = zone.toLowerCase();
          const isSelected = selectedZone === zoneKey;
          return (
            <Box
              key={zone}
              onClick={() => onZoneChange(zoneKey)}
              sx={{
                cursor: 'pointer',
                px: 1.2,
                py: 0.4,
                borderRadius: '20px',
                bgcolor: isSelected ? '#0F172A' : '#FFFFFF',
                color: isSelected ? '#FFFFFF' : '#64748B',
                border: isSelected ? '1px solid #0F172A' : '1px solid #E2E8F0',
                fontSize: '0.72rem',
                fontWeight: 600,
                textTransform: 'capitalize',
                transition: 'all 0.15s ease',
                userSelect: 'none',
                whiteSpace: 'nowrap',
                flexShrink: 0,
                '&:hover': {
                  bgcolor: isSelected ? '#000000' : '#F8FAFC'
                }
              }}
            >
              {zone}
            </Box>
          );
        })}
      </Box>

      {/* Mark All Ready Button */}
      {onMarkAllReady && cookingCount > 0 && (
        <Button
          variant="contained"
          startIcon={<CheckRoundedIcon sx={{ fontSize: 15 }} />}
          onClick={onMarkAllReady}
          sx={{
            bgcolor: '#059669',
            color: '#FFFFFF',
            borderRadius: '20px',
            px: 1.8,
            py: 0.5,
            fontSize: '0.74rem',
            fontWeight: 800,
            textTransform: 'none',
            whiteSpace: 'nowrap',
            alignSelf: { xs: 'flex-start', md: 'center' },
            boxShadow: '0 4px 12px rgba(5, 150, 105, 0.25)',
            '&:hover': {
              bgcolor: '#047857'
            }
          }}
        >
          Mark All Ready ({cookingCount})
        </Button>
      )}
    </Box>
  );
}
