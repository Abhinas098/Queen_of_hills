import React, { useState } from 'react';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import IconButton from '@mui/material/IconButton';
import Popover from '@mui/material/Popover';
import Tooltip from '@mui/material/Tooltip';
import FilterListRoundedIcon from '@mui/icons-material/FilterListRounded';
import WhatshotRoundedIcon from '@mui/icons-material/WhatshotRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import DoneAllRoundedIcon from '@mui/icons-material/DoneAllRounded';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';

export default function FloatingKdsFilterBadge({
  isHeaderCollapsed,
  onToggleCollapse,
  statusFilter,
  onStatusFilterChange,
  cookingCount = 0,
  readyCount = 0,
  servedCount = 0,
  totalCount = 0
}) {
  const [filterMenuAnchor, setFilterMenuAnchor] = useState(null);

  const handleContextMenu = (e) => {
    e.preventDefault();
    setFilterMenuAnchor(e.currentTarget);
  };

  const handleCloseFilterMenu = () => {
    setFilterMenuAnchor(null);
  };

  const handleSelectStatus = (status) => {
    onStatusFilterChange(status);
    handleCloseFilterMenu();
  };

  const filterOptions = [
    { id: 'all', label: 'All Orders', count: totalCount, icon: <FilterListRoundedIcon sx={{ fontSize: 16 }} /> },
    {
      id: 'cooking',
      label: 'Cooking',
      count: cookingCount,
      icon: <WhatshotRoundedIcon sx={{ fontSize: 16, color: '#EA580C' }} />
    },
    {
      id: 'ready',
      label: 'Ready',
      count: readyCount,
      icon: <CheckCircleRoundedIcon sx={{ fontSize: 16, color: '#059669' }} />
    },
    {
      id: 'served',
      label: 'Served',
      count: servedCount,
      icon: <DoneAllRoundedIcon sx={{ fontSize: 16, color: '#D97706' }} />
    }
  ];

  return (
    <>
      <Tooltip
        title={
          isHeaderCollapsed ? 'Click to show header (Right-click for quick filter)' : 'Click to hide header (Right-click for quick filter)'
        }
        placement="left"
        arrow
      >
        <Box
          onClick={onToggleCollapse}
          onContextMenu={handleContextMenu}
          sx={{
            position: 'fixed',
            top: '82px',
            right: 0,
            zIndex: 1200,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 36,
            height: 36,
            bgcolor: isHeaderCollapsed ? '#EA580C' : '#0F172A',
            color: '#FFFFFF',
            borderRadius: '18px 0 0 18px',
            boxShadow: isHeaderCollapsed ? '0 6px 20px rgba(234, 88, 12, 0.4)' : '0 4px 16px rgba(0, 0, 0, 0.25)',
            border: '1.5px solid rgba(255, 255, 255, 0.15)',
            borderRight: 'none',
            cursor: 'pointer',
            transition: 'all 0.35s cubic-bezier(0.34, 1.56, 0.64, 1)',
            backdropFilter: 'blur(8px)',
            '&:hover': {
              bgcolor: isHeaderCollapsed ? '#C2410C' : '#000000',
              transform: 'translateX(-4px) scale(1.06)',
              boxShadow: '0 8px 24px rgba(234, 88, 12, 0.4)'
            },
            '&:active': {
              transform: 'translateX(-2px) scale(0.92)'
            }
          }}
        >
          <FilterListRoundedIcon
            sx={{
              fontSize: 19,
              color: '#FFFFFF',
              transition: 'transform 0.2s ease',
              '&:hover': { transform: 'scale(1.1)' }
            }}
          />
        </Box>
      </Tooltip>

      {/* Quick KDS Filter Dropdown Popover */}
      <Popover
        open={Boolean(filterMenuAnchor)}
        anchorEl={filterMenuAnchor}
        onClose={handleCloseFilterMenu}
        anchorOrigin={{
          vertical: 'bottom',
          horizontal: 'right'
        }}
        transformOrigin={{
          vertical: 'top',
          horizontal: 'right'
        }}
        PaperProps={{
          sx: {
            mt: 1,
            p: 1,
            borderRadius: '16px',
            bgcolor: '#FFFFFF',
            boxShadow: '0 16px 36px rgba(15, 23, 42, 0.18)',
            border: '1px solid #E2E8F0',
            minWidth: 190
          }
        }}
      >
        <Typography
          sx={{
            px: 1.25,
            py: 0.5,
            fontSize: '0.68rem',
            fontWeight: 800,
            color: '#94A3B8',
            letterSpacing: '0.08em',
            textTransform: 'uppercase'
          }}
        >
          Quick Filter Tickets
        </Typography>

        <Stack spacing={0.5} sx={{ mt: 0.5 }}>
          {filterOptions.map((opt) => {
            const isSelected = statusFilter === opt.id;
            return (
              <Box
                key={opt.id}
                onClick={() => handleSelectStatus(opt.id)}
                sx={{
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  px: 1.25,
                  py: 0.75,
                  borderRadius: '10px',
                  bgcolor: isSelected ? '#FFF1EC' : 'transparent',
                  color: isSelected ? '#EA580C' : '#334155',
                  transition: 'all 0.15s ease',
                  '&:hover': {
                    bgcolor: isSelected ? '#FFE4D6' : '#F8FAFC'
                  }
                }}
              >
                <Stack direction="row" alignItems="center" spacing={1}>
                  {opt.icon}
                  <Typography sx={{ fontSize: '0.8rem', fontWeight: isSelected ? 800 : 600 }}>{opt.label}</Typography>
                </Stack>

                <Stack direction="row" alignItems="center" spacing={0.75}>
                  <Box
                    sx={{
                      px: 0.75,
                      py: 0.15,
                      borderRadius: '12px',
                      bgcolor: isSelected ? '#EA580C' : '#F1F5F9',
                      color: isSelected ? '#FFFFFF' : '#64748B',
                      fontSize: '0.7rem',
                      fontWeight: 800
                    }}
                  >
                    {opt.count}
                  </Box>
                  {isSelected && <CheckRoundedIcon sx={{ fontSize: 16, color: '#EA580C' }} />}
                </Stack>
              </Box>
            );
          })}
        </Stack>
      </Popover>
    </>
  );
}
