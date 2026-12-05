import React, { useState } from 'react';
import PropTypes from 'prop-types';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import Popover from '@mui/material/Popover';
import Tooltip from '@mui/material/Tooltip';
import FilterListRoundedIcon from '@mui/icons-material/FilterListRounded';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';

export default function FloatingTableFilterBadge({
  isHeaderCollapsed,
  onToggleCollapse,
  selectedStatus,
  onStatusChange,
  statusCounts = { all: 0, available: 0, occupied: 0, cleaning: 0, reserved: 0 }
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
    onStatusChange(status);
    handleCloseFilterMenu();
  };

  const filterOptions = [
    { id: 'All', label: 'All Tables', count: statusCounts.all, dotColor: '#334155' },
    { id: 'Available', label: 'Available', count: statusCounts.available, dotColor: '#0F9D58' },
    { id: 'Occupied', label: 'Occupied', count: statusCounts.occupied, dotColor: '#DE5A3D' },
    { id: 'Cleaning', label: 'Cleaning', count: statusCounts.cleaning, dotColor: '#64748B' },
    { id: 'Reserved', label: 'Reserved', count: statusCounts.reserved, dotColor: '#9333EA' }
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
            bgcolor: isHeaderCollapsed ? '#DE5A3D' : '#131E2C',
            color: '#FFFFFF',
            borderRadius: '18px 0 0 18px',
            boxShadow: isHeaderCollapsed ? '0 6px 20px rgba(222, 90, 61, 0.4)' : '0 4px 16px rgba(0, 0, 0, 0.25)',
            border: '1.5px solid rgba(255, 255, 255, 0.15)',
            borderRight: 'none',
            cursor: 'pointer',
            transition: 'all 0.35s cubic-bezier(0.34, 1.56, 0.64, 1)',
            backdropFilter: 'blur(8px)',
            '&:hover': {
              bgcolor: isHeaderCollapsed ? '#C84E34' : '#000000',
              transform: 'translateX(-4px) scale(1.06)',
              boxShadow: '0 8px 24px rgba(222, 90, 61, 0.4)'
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

      {/* Quick Table Filter Dropdown Popover */}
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
          Quick Filter Tables
        </Typography>

        <Stack spacing={0.5} sx={{ mt: 0.5 }}>
          {filterOptions.map((opt) => {
            const isSelected = selectedStatus === opt.id;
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
                  bgcolor: isSelected ? '#FFF3EE' : 'transparent',
                  color: isSelected ? '#DE5A3D' : '#334155',
                  transition: 'all 0.15s ease',
                  '&:hover': {
                    bgcolor: isSelected ? '#FFE4D6' : '#F8FAFC'
                  }
                }}
              >
                <Stack direction="row" alignItems="center" spacing={1}>
                  <Box
                    sx={{
                      width: 8,
                      height: 8,
                      borderRadius: '50%',
                      bgcolor: opt.dotColor
                    }}
                  />
                  <Typography sx={{ fontSize: '0.8rem', fontWeight: isSelected ? 800 : 600 }}>{opt.label}</Typography>
                </Stack>

                <Stack direction="row" alignItems="center" spacing={0.75}>
                  <Box
                    sx={{
                      px: 0.75,
                      py: 0.15,
                      borderRadius: '12px',
                      bgcolor: isSelected ? '#DE5A3D' : '#F1F5F9',
                      color: isSelected ? '#FFFFFF' : '#64748B',
                      fontSize: '0.7rem',
                      fontWeight: 800
                    }}
                  >
                    {opt.count}
                  </Box>
                  {isSelected && <CheckRoundedIcon sx={{ fontSize: 16, color: '#DE5A3D' }} />}
                </Stack>
              </Box>
            );
          })}
        </Stack>
      </Popover>
    </>
  );
}

FloatingTableFilterBadge.propTypes = {
  isHeaderCollapsed: PropTypes.bool.isRequired,
  onToggleCollapse: PropTypes.func.isRequired,
  selectedStatus: PropTypes.string.isRequired,
  onStatusChange: PropTypes.func.isRequired,
  statusCounts: PropTypes.object
};
