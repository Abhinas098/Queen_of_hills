import React, { useState, useEffect } from 'react';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import Tooltip from '@mui/material/Tooltip';
import Popover from '@mui/material/Popover';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import WhatshotRoundedIcon from '@mui/icons-material/WhatshotRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import AccessTimeRoundedIcon from '@mui/icons-material/AccessTimeRounded';
import { CountdownBar, CountdownRing } from './ServedCountdown';

function formatElapsed(sentAt) {
  if (!sentAt) return '0s';
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(sentAt).getTime()) / 1000));
  const hrs = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;

  if (hrs > 0) {
    return `${hrs}h ${mins}m`;
  }
  if (mins > 0) {
    return `${mins}m ${secs}s`;
  }
  return `${secs}s`;
}

function parsePrepSeconds(prepStr) {
  if (!prepStr) return 20 * 60;
  const match = String(prepStr).match(/(\d+)\s*m/i);
  if (match) return parseInt(match[1], 10) * 60;
  const num = parseInt(prepStr, 10);
  return isNaN(num) ? 20 * 60 : num * 60;
}

const STATUS_OPTIONS = [
  { id: 'cooking', label: 'Cooking' },
  { id: 'ready', label: 'Ready' },
  { id: 'served', label: 'Served' }
];

export default function CookingStationCard({ ticket, onStatusChange, onDismiss, onToggleItemDone, onEditTicket, comboTexts = {}, serveOnly = false, noServe = false, leavesAt = 0, visibleMs = 0 }) {
  const [, setTick] = useState(0);
  const [anchorEl, setAnchorEl] = useState(null);

  // Live timer tick every second
  useEffect(() => {
    const timer = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  const isCooking = ticket.status === 'cooking' || !ticket.status;
  const isReady = ticket.status === 'ready';
  const isServed = ticket.status === 'served';
  const currentStatus = ticket.status || 'cooking';

  // Check if all non-cancelled items are prepared
  const items = ticket.items || [];
  const elapsedSec =
    ticket.sentAt || ticket.createdAt
      ? Math.max(0, Math.floor((Date.now() - new Date(ticket.sentAt || ticket.createdAt).getTime()) / 1000))
      : 0;

  const allItemsPrepared =
    items.length > 0 &&
    items.every((item) => {
      if (item.cancelled) return true;
      const itemPrepSec = parsePrepSeconds(item.prepTime);
      return item.done || elapsedSec >= itemPrepSec;
    });

  // Auto-transition to 'ready' when all items are prepared
  useEffect(() => {
    // A waiter's screen must never make a ticket Ready, not even through the prep timer.
    if (!serveOnly && isCooking && allItemsPrepared && onStatusChange) {
      onStatusChange(ticket.id, 'ready');
    }
  }, [serveOnly, isCooking, allItemsPrepared, ticket.id, onStatusChange]);

  // Area / Order Type subtitle
  const areaName = (ticket.area || ticket.tableArea || ticket.tableName || 'INDOOR').toUpperCase();
  const orderType = (ticket.orderType || 'dine-in').toUpperCase();
  const subtitle = `${areaName} • ${orderType}`;

  // Short table code
  const tableCode = ticket.tableCode || ticket.tableName || 'T1';

  const handleOpenMenu = (event) => {
    setAnchorEl(event.currentTarget);
  };

  const handleCloseMenu = () => {
    setAnchorEl(null);
  };

  const handleSelectStatus = (statusId) => {
    onStatusChange(ticket.id, statusId);
    handleCloseMenu();
  };

  return (
    <Box
      sx={{
        position: 'relative',
        bgcolor: isCooking ? '#FFFFFF' : isReady ? '#FFFFFF' : '#FAFAFA',
        borderRadius: '18px',
        border: isCooking ? '1.5px solid #FCDAD5' : isReady ? '1.5px solid #6EE7B7' : '1.5px solid #E2E8F0',
        opacity: isServed ? 0.75 : 1,
        p: 1.5,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        minHeight: 268,
        height: 268,
        overflow: 'hidden',
        boxShadow: isCooking
          ? '0 4px 16px rgba(222, 90, 61, 0.06)'
          : isReady
            ? '0 4px 16px rgba(15, 157, 88, 0.08)'
            : '0 2px 8px rgba(0, 0, 0, 0.03)',
        transition: 'all 0.3s cubic-bezier(0.34, 1.56, 0.64, 1)',
        '@keyframes innerFireRhythm': {
          '0%': { opacity: 0.35, transform: 'scale(1)' },
          '50%': { opacity: 0.85, transform: 'scale(1.08)' },
          '100%': { opacity: 0.35, transform: 'scale(1)' }
        },
        '@keyframes sizzlingBreathingPulse': {
          '0%, 100%': { opacity: 1 },
          '50%': { opacity: 0.4 }
        },
        '@keyframes pulseBeacon': {
          '75%, 100%': { transform: 'scale(2)', opacity: 0 }
        },
        '@keyframes pillPulse': {
          '0%, 100%': { opacity: 1 },
          '50%': { opacity: 0.82 }
        },
        '&:hover': {
          transform: 'translateY(-6px)',
          borderColor: isCooking ? '#E05338' : isReady ? '#059669' : '#94A3B8',
          borderWidth: isCooking ? '2.5px' : '2px',
          opacity: 1,
          boxShadow: isCooking
            ? '0 25px 50px -12px rgba(224, 83, 56, 0.28), 0 12px 24px -8px rgba(224, 83, 56, 0.18)'
            : isReady
              ? '0 25px 50px -12px rgba(15, 157, 88, 0.25), 0 12px 24px -8px rgba(15, 157, 88, 0.15)'
              : '0 25px 50px -12px rgba(0, 0, 0, 0.18)',
          '& .table-number-badge': {
            transform: 'scale(1.06)'
          },
          '& .item-qty-badge': {
            transform: 'rotate(6deg)'
          }
        }
      }}
    >
      {isServed && leavesAt > 0 && <CountdownBar key={leavesAt} leavesAt={leavesAt} totalMs={visibleMs} />}

      {/* Internal Fire Heat Rhythm Effect (strictly inside card, top-right expanded) */}
      {isCooking && (
        <Box
          sx={{
            position: 'absolute',
            top: -45,
            right: -45,
            width: 250,
            height: 250,
            borderRadius: '50%',
            background:
              'radial-gradient(circle, rgba(255, 87, 34, 0.20) 0%, rgba(255, 138, 101, 0.10) 50%, rgba(255, 245, 240, 0.04) 75%, rgba(255, 255, 255, 0) 100%)',
            pointerEvents: 'none',
            zIndex: 0,
            animation: 'innerFireRhythm 3.2s infinite ease-in-out'
          }}
        />
      )}

      {/* Internal Ready Green Gradient Effect (strictly inside card) */}
      {isReady && (
        <Box
          sx={{
            position: 'absolute',
            inset: 0,
            background: 'linear-gradient(180deg, rgba(240, 253, 244, 0.75) 0%, rgba(255, 255, 255, 0) 45%)',
            pointerEvents: 'none',
            zIndex: 0
          }}
        />
      )}

      {/* Top Header Row */}
      <Box sx={{ mb: 1.25, position: 'relative', zIndex: 1 }}>
        <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1}>
          {/* Left: Table Badge + Ticket Number + Subtitle */}
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Stack direction="row" alignItems="center" spacing={0.75} sx={{ minWidth: 0 }}>
              <Box
                className="table-number-badge"
                sx={{
                  bgcolor: isReady ? '#059669' : '#FF5722',
                  color: '#FFFFFF',
                  fontWeight: 900,
                  fontSize: '0.74rem',
                  px: 0.85,
                  py: 0.25,
                  borderRadius: '6px',
                  letterSpacing: '0.02em',
                  lineHeight: 1,
                  flexShrink: 0,
                  transition: 'all 0.3s cubic-bezier(0.34, 1.56, 0.64, 1)'
                }}
              >
                {tableCode}
              </Box>

              <Stack direction="row" alignItems="center" spacing={0.6}>
                <Typography
                  noWrap
                  sx={{
                    fontWeight: 800,
                    fontSize: '0.8rem',
                    color: '#0F172A',
                    letterSpacing: '0.01em'
                  }}
                >
                  {ticket.displayTicketNo || ticket.ticketNo || 'KOT'}
                </Typography>

                {/* Live Sizzling Beacon Indicator */}
                {isCooking && (
                  <Box sx={{ position: 'relative', display: 'inline-flex', width: 8, height: 8 }}>
                    <Box
                      sx={{
                        position: 'absolute',
                        width: '100%',
                        height: '100%',
                        borderRadius: '50%',
                        bgcolor: '#FB923C',
                        opacity: 0.75,
                        animation: 'pulseBeacon 1.5s cubic-bezier(0, 0, 0.2, 1) infinite'
                      }}
                    />
                    <Box
                      sx={{
                        position: 'relative',
                        width: 8,
                        height: 8,
                        borderRadius: '50%',
                        bgcolor: '#EA580C'
                      }}
                    />
                  </Box>
                )}
              </Stack>
            </Stack>

            <Typography
              noWrap
              sx={{
                mt: 0.4,
                fontSize: '0.64rem',
                fontWeight: 800,
                color: '#94A3B8',
                letterSpacing: '0.04em'
              }}
            >
              {subtitle}
            </Typography>
          </Box>

          {/* Right: Sizzling / Ready Badge & Timer */}
          <Stack alignItems="flex-end" spacing={0.4} sx={{ flexShrink: 0 }}>
            <Box
              sx={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                px: '6px',
                py: '2px',
                borderRadius: '6px',
                background: isCooking ? 'linear-gradient(to right, #FFEDD5, #FEF3C7, #FFE4E6)' : isReady ? '#D1FAE5' : '#F1F5F9',
                color: isCooking ? '#7C2D12' : isReady ? '#065F46' : '#64748B',
                border: isCooking ? '1px solid rgba(254, 215, 170, 0.8)' : isReady ? '1px solid #A7F3D0' : '1px solid #E2E8F0',
                fontSize: '9px',
                fontWeight: 900,
                whiteSpace: 'nowrap',
                boxShadow: '0 1px 2px 0 rgba(0, 0, 0, 0.05)',
                ...(isCooking && {
                  animation: 'sizzlingBreathingPulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite'
                })
              }}
            >
              {isCooking ? (
                <WhatshotRoundedIcon
                  sx={{
                    fontSize: 11,
                    color: '#EA580C',
                    fill: '#EA580C',
                    flexShrink: 0
                  }}
                />
              ) : (
                <span>{isReady ? '🍃' : '•'}</span>
              )}
              <span>{isCooking ? 'Sizzling' : isReady ? 'Ready' : 'Served'}</span>
            </Box>

            <Stack direction="row" alignItems="center" spacing={0.35}>
              <AccessTimeRoundedIcon sx={{ fontSize: 12, color: isCooking ? '#EA580C' : isReady ? '#C2410C' : '#94A3B8' }} />
              <Typography
                sx={{
                  fontSize: '0.68rem',
                  fontWeight: 800,
                  color: isCooking ? '#EA580C' : isReady ? '#C2410C' : '#94A3B8',
                  fontFamily: 'monospace',
                  whiteSpace: 'nowrap'
                }}
              >
                {formatElapsed(ticket.sentAt || ticket.createdAt)}
              </Typography>
            </Stack>
          </Stack>
        </Stack>
      </Box>

      {/* Middle Items List (Max 3 items shown, clicking opens full details) */}
      <Stack
        spacing={0.5}
        sx={{ mb: 0.75, flexGrow: 1, position: 'relative', zIndex: 1, justifyContent: 'flex-start', ...(serveOnly && { minHeight: 0, overflowY: 'auto' }) }}
      >
        {(serveOnly ? ticket.items || [] : (ticket.items || []).slice(0, 3)).map((item, index) => {
          const itemPrepSec = parsePrepSeconds(item.prepTime);
          const elapsedSec =
            ticket.sentAt || ticket.createdAt
              ? Math.max(0, Math.floor((Date.now() - new Date(ticket.sentAt || ticket.createdAt).getTime()) / 1000))
              : 0;
          // Auto-mark item as done/prepared when preparation time has elapsed
          const isItemDone = item.done || elapsedSec >= itemPrepSec;
          const isCancelled = item.cancelled;

          return (
            <Tooltip key={item.id || index} title={serveOnly ? '' : 'Click to view full Table KOT details'} arrow placement="top">
              <Box
                onClick={() => onEditTicket && onEditTicket(ticket)}
                sx={{
                  cursor: 'pointer',
                  bgcolor: isCancelled ? '#FEF2F2' : isItemDone ? '#F0FDF4' : '#FFF7F2',
                  borderRadius: '7px',
                  p: '5px 8px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  transition: 'all 0.25s ease',
                  border: isCancelled ? '1px solid #FECACA' : isItemDone ? '1px solid #BBF7D0' : '1px solid #FFE4D6',
                  opacity: isCancelled ? 0.6 : 1,
                  gap: 0.5,
                  '&:hover': {
                    bgcolor: isCancelled ? '#FEE2E2' : isItemDone ? '#DCFCE7' : '#FFF0EB',
                    borderColor: isCancelled ? '#FECACA' : isItemDone ? '#86EFAC' : '#FACDC8',
                    transform: 'translateX(2px)'
                  }
                }}
              >
                {/* Left: Qty Badge + Item Name (Ellipsis managed) */}
                <Stack direction="row" alignItems="center" spacing={0.75} sx={{ minWidth: 0, flex: 1, overflow: 'hidden' }}>
                  <Box
                    className="item-qty-badge"
                    sx={{
                      bgcolor: isCancelled ? '#DC2626' : isItemDone ? '#10B981' : '#FF5722',
                      color: '#FFFFFF',
                      fontWeight: 900,
                      fontSize: '0.66rem',
                      px: 0.55,
                      py: 0.12,
                      borderRadius: '4px',
                      lineHeight: 1,
                      flexShrink: 0,
                      transition: 'all 0.3s cubic-bezier(0.34, 1.56, 0.64, 1)'
                    }}
                  >
                    {item.quantity}x
                  </Box>

                  <Typography
                    sx={{
                      fontWeight: 700,
                      fontSize: '0.74rem',
                      color: isCancelled ? '#DC2626' : isItemDone ? '#059669' : '#1E293B',
                      textDecoration: isItemDone || isCancelled ? 'line-through' : 'none',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      display: 'block',
                      minWidth: 0,
                      flex: 1
                    }}
                  >
                    {item.name}
                    {comboTexts[String(item.itemId)] && (
                      <Box
                        component="span"
                        sx={{ display: 'block', whiteSpace: 'normal', fontSize: '0.66rem', fontWeight: 600, color: '#64748B' }}
                      >
                        {comboTexts[String(item.itemId)]}
                      </Box>
                    )}
                  </Typography>
                </Stack>

                {/* Right: Prep Time Tag / Done Tag */}
                <Box
                  sx={{
                    bgcolor: isCancelled ? '#FEE2E2' : isItemDone ? '#DCFCE7' : '#FEF3C7',
                    color: isCancelled ? '#DC2626' : isItemDone ? '#16A34A' : '#92400E',
                    fontWeight: 800,
                    fontSize: '0.6rem',
                    px: 0.6,
                    py: 0.15,
                    borderRadius: '4px',
                    flexShrink: 0,
                    lineHeight: 1,
                    whiteSpace: 'nowrap'
                  }}
                >
                  {isCancelled ? 'Cancelled' : isItemDone ? '✓ Prepared' : item.prepTime ? `${item.prepTime} prep` : '20m prep'}
                </Box>
              </Box>
            </Tooltip>
          );
        })}

        {/* More Items Indicator when > 3 items exist */}
        {!serveOnly && (ticket.items || []).length > 3 && (
          <Box
            onClick={() => onEditTicket && onEditTicket(ticket)}
            sx={{
              cursor: 'pointer',
              bgcolor: '#F8FAFC',
              border: '1px dashed #CBD5E1',
              borderRadius: '6px',
              py: 0.25,
              px: 0.75,
              textAlign: 'center',
              transition: 'all 0.2s ease',
              '&:hover': {
                bgcolor: '#FFF1EC',
                borderColor: '#FFD5C8',
                color: '#EA580C'
              }
            }}
          >
            <Typography sx={{ fontSize: '0.64rem', fontWeight: 800, color: '#64748B' }}>
              +{ticket.items.length - 3} more items (Click for details)
            </Typography>
          </Box>
        )}
      </Stack>

      {/* Bottom Action Row (Pinned to bottom) */}
      <Stack direction="row" spacing={0.75} alignItems="center" sx={{ flexShrink: 0, pt: 0.5, position: 'relative', zIndex: 1 }}>
        {/* Dish Ready / Next State Button */}
        <Button
          fullWidth
          variant="contained"
          disabled={isServed || (serveOnly && isCooking) || (noServe && isReady)}
          startIcon={
            isServed && leavesAt > 0 ? (
              <CountdownRing key={leavesAt} leavesAt={leavesAt} totalMs={visibleMs} />
            ) : (
              <CheckRoundedIcon sx={{ fontSize: 15 }} />
            )
          }
          onClick={() => {
            if (isCooking) onStatusChange(ticket.id, 'ready');
            else if (isReady) onStatusChange(ticket.id, 'served');
          }}
          sx={{
            flex: 1,
            bgcolor: isServed ? '#64748B' : isReady ? '#C25E00' : '#059669',
            color: '#FFFFFF',
            borderRadius: '9px',
            py: 0.7,
            px: 1,
            fontSize: '0.76rem',
            fontWeight: 800,
            textTransform: 'none',
            whiteSpace: 'nowrap',
            boxShadow: 'none',
            minWidth: 0,
            '&.Mui-disabled': {
              bgcolor: '#F1F5F9',
              color: '#94A3B8'
            },
            '&:hover': {
              bgcolor: isServed ? '#475569' : isReady ? '#A34E00' : '#047857'
            }
          }}
        >
          {isCooking ? 'Dish Ready' : isReady ? 'Serve Table' : 'Completed'}
        </Button>

        {/* Fire Icon Button (Opens Status Menu) */}
        <Tooltip title="Change Order Status">
          <IconButton
            onClick={handleOpenMenu}
            disabled={serveOnly}
            sx={{
              width: 34,
              height: 34,
              bgcolor: '#FFF1EC',
              border: '1px solid #FFD5C8',
              borderRadius: '8px',
              color: '#FF5722',
              flexShrink: 0,
              '&:hover': {
                bgcolor: '#FFE2D7'
              }
            }}
          >
            <WhatshotRoundedIcon sx={{ fontSize: 16 }} />
          </IconButton>
        </Tooltip>

        {/* Trash / Cancel Button */}
        <Tooltip title="Cancel / Dismiss Ticket">
          <IconButton
            onClick={() => onDismiss(ticket.id)}
            disabled={serveOnly}
            sx={{
              width: 34,
              height: 34,
              bgcolor: '#F8FAFC',
              border: '1px solid #E2E8F0',
              borderRadius: '8px',
              color: '#94A3B8',
              flexShrink: 0,
              '&:hover': {
                bgcolor: '#FEE2E2',
                borderColor: '#FECACA',
                color: '#DC2626'
              }
            }}
          >
            <DeleteOutlineRoundedIcon sx={{ fontSize: 16 }} />
          </IconButton>
        </Tooltip>
      </Stack>

      {/* Status Selection Popover Menu */}
      <Popover
        open={Boolean(anchorEl)}
        anchorEl={anchorEl}
        onClose={handleCloseMenu}
        anchorOrigin={{
          vertical: 'top',
          horizontal: 'center'
        }}
        transformOrigin={{
          vertical: 'bottom',
          horizontal: 'center'
        }}
        PaperProps={{
          sx: {
            p: 0.75,
            borderRadius: '16px',
            boxShadow: '0 12px 30px rgba(0, 0, 0, 0.12)',
            border: '1px solid #F1F5F9',
            minWidth: 140,
            mb: 1
          }
        }}
      >
        <Stack spacing={0.35}>
          {STATUS_OPTIONS.filter((opt) => !(noServe && opt.id === 'served')).map((opt) => {
            const isSelected = currentStatus === opt.id;
            return (
              <Box
                key={opt.id}
                onClick={() => handleSelectStatus(opt.id)}
                sx={{
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  px: 1.5,
                  py: 0.9,
                  borderRadius: '10px',
                  bgcolor: isSelected ? '#FFF1EC' : 'transparent',
                  color: isSelected ? '#EA580C' : '#334155',
                  fontSize: '0.85rem',
                  fontWeight: isSelected ? 800 : 700,
                  transition: 'all 0.15s ease',
                  '&:hover': {
                    bgcolor: isSelected ? '#FFE4D6' : '#F8FAFC',
                    color: isSelected ? '#EA580C' : '#0F172A'
                  }
                }}
              >
                <span>{opt.label}</span>
                {isSelected && <CheckRoundedIcon sx={{ fontSize: 16, color: '#EA580C' }} />}
              </Box>
            );
          })}
        </Stack>
      </Popover>
    </Box>
  );
}
