import React from 'react';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import IconButton from '@mui/material/IconButton';
import FilterListRoundedIcon from '@mui/icons-material/FilterListRounded';
import WhatshotRoundedIcon from '@mui/icons-material/WhatshotRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import DoneAllRoundedIcon from '@mui/icons-material/DoneAllRounded';

export default function KitchenHeader({
  statusFilter,
  onStatusFilterChange,
  cookingCount = 0,
  readyCount = 0,
  servedCount = 0,
  totalCount = 0
}) {
  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: { xs: 'column', md: 'row' },
        justifyContent: 'space-between',
        alignItems: { xs: 'stretch', md: 'center' },
        gap: 1.5,
        mb: 2
      }}
    >
      {/* Title & Live Badge */}
      <Box>
        <Stack direction="row" alignItems="center" spacing={1.2} sx={{ flexWrap: 'wrap' }}>
          <Typography
            variant="h3"
            sx={{
              fontWeight: 900,
              fontSize: { xs: '1.25rem', sm: '1.65rem' },
              color: '#0F172A',
              letterSpacing: '-0.02em',
              lineHeight: 1.1
            }}
          >
            Kitchen Display
          </Typography>

          <Box
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 0.5,
              px: 1,
              py: 0.25,
              borderRadius: '20px',
              bgcolor: '#ECFDF5',
              border: '1px solid #A7F3D0',
              color: '#059669',
              fontSize: '0.68rem',
              fontWeight: 800,
              letterSpacing: '0.04em'
            }}
          >
            <Box
              sx={{
                width: 6,
                height: 6,
                borderRadius: '50%',
                bgcolor: '#10B981',
                boxShadow: '0 0 0 2px rgba(16, 185, 129, 0.25)',
                animation: 'pulse 2s infinite',
                '@keyframes pulse': {
                  '0%': { opacity: 1, transform: 'scale(1)' },
                  '50%': { opacity: 0.4, transform: 'scale(1.2)' },
                  '100%': { opacity: 1, transform: 'scale(1)' }
                }
              }}
            />
            LIVE SYNC
          </Box>
        </Stack>

        <Typography
          variant="body2"
          sx={{
            color: '#64748B',
            mt: 0.35,
            fontSize: '0.76rem',
            fontWeight: 500,
            display: { xs: 'none', sm: 'block' }
          }}
        >
          One card per table order with item-level tracking and real-time kitchen timers.
        </Typography>
      </Box>

      {/* Top-Right Status Pills */}
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 0.75,
          overflowX: 'auto',
          width: { xs: '100%', md: 'auto' },
          pb: { xs: 0.25, md: 0 },
          '::-webkit-scrollbar': { display: 'none' }
        }}
      >
        {/* All Pill */}
        <Box
          onClick={() => onStatusFilterChange('all')}
          sx={{
            cursor: 'pointer',
            px: { xs: 1.2, sm: 1.6 },
            py: 0.5,
            borderRadius: '24px',
            bgcolor: statusFilter === 'all' ? '#1E293B' : '#F1F5F9',
            color: statusFilter === 'all' ? '#FFFFFF' : '#475569',
            fontSize: '0.74rem',
            fontWeight: 800,
            transition: 'all 0.2s ease',
            userSelect: 'none',
            whiteSpace: 'nowrap',
            flexShrink: 0,
            '&:hover': {
              bgcolor: statusFilter === 'all' ? '#0F172A' : '#E2E8F0'
            }
          }}
        >
          All ({totalCount})
        </Box>

        {/* Cooking Pill */}
        <Box
          onClick={() => onStatusFilterChange('cooking')}
          sx={{
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: 0.5,
            px: { xs: 1.1, sm: 1.4 },
            py: 0.5,
            borderRadius: '24px',
            bgcolor: statusFilter === 'cooking' ? '#EF4444' : '#FEE2E2',
            color: statusFilter === 'cooking' ? '#FFFFFF' : '#DC2626',
            border: statusFilter === 'cooking' ? 'none' : '1px solid #FECACA',
            fontSize: '0.74rem',
            fontWeight: 800,
            transition: 'all 0.2s ease',
            userSelect: 'none',
            whiteSpace: 'nowrap',
            flexShrink: 0,
            '&:hover': {
              bgcolor: statusFilter === 'cooking' ? '#DC2626' : '#FCDAD7'
            }
          }}
        >
          <WhatshotRoundedIcon sx={{ fontSize: 14 }} />
          {cookingCount} Cooking
        </Box>

        {/* Ready Pill */}
        <Box
          onClick={() => onStatusFilterChange('ready')}
          sx={{
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: 0.5,
            px: { xs: 1.1, sm: 1.4 },
            py: 0.5,
            borderRadius: '24px',
            bgcolor: statusFilter === 'ready' ? '#10B981' : '#DCFCE7',
            color: statusFilter === 'ready' ? '#FFFFFF' : '#16A34A',
            border: statusFilter === 'ready' ? 'none' : '1px solid #BBF7D0',
            fontSize: '0.74rem',
            fontWeight: 800,
            transition: 'all 0.2s ease',
            userSelect: 'none',
            whiteSpace: 'nowrap',
            flexShrink: 0,
            '&:hover': {
              bgcolor: statusFilter === 'ready' ? '#059669' : '#D1FAE5'
            }
          }}
        >
          <CheckCircleRoundedIcon sx={{ fontSize: 14 }} />
          {readyCount} Ready
        </Box>

        {/* Served Pill */}
        <Box
          onClick={() => onStatusFilterChange('served')}
          sx={{
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: 0.5,
            px: { xs: 1.1, sm: 1.4 },
            py: 0.5,
            borderRadius: '24px',
            bgcolor: statusFilter === 'served' ? '#F59E0B' : '#FEF3C7',
            color: statusFilter === 'served' ? '#FFFFFF' : '#D97706',
            border: statusFilter === 'served' ? 'none' : '1px solid #FDE68A',
            fontSize: '0.74rem',
            fontWeight: 800,
            transition: 'all 0.2s ease',
            userSelect: 'none',
            whiteSpace: 'nowrap',
            flexShrink: 0,
            '&:hover': {
              bgcolor: statusFilter === 'served' ? '#D97706' : '#FEEBC8'
            }
          }}
        >
          <DoneAllRoundedIcon sx={{ fontSize: 14 }} />
          {servedCount} Served
        </Box>
      </Box>
    </Box>
  );
}
