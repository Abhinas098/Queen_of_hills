import React, { useState, useEffect } from 'react';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';
import DialogActions from '@mui/material/DialogActions';
import IconButton from '@mui/material/IconButton';
import Tooltip from '@mui/material/Tooltip';
import Chip from '@mui/material/Chip';
import Divider from '@mui/material/Divider';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import AccessTimeRoundedIcon from '@mui/icons-material/AccessTimeRounded';
import RestaurantMenuRoundedIcon from '@mui/icons-material/RestaurantMenuRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import WhatshotRoundedIcon from '@mui/icons-material/WhatshotRounded';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';

function parsePrepSeconds(prepStr) {
  if (!prepStr) return 20 * 60;
  const match = String(prepStr).match(/(\d+)\s*m/i);
  if (match) return parseInt(match[1], 10) * 60;
  const num = parseInt(prepStr, 10);
  return isNaN(num) ? 20 * 60 : num * 60;
}

export default function EditTicketDialog({ open, ticket, onClose, onSave, onStatusChange }) {
  const theme = useTheme();
  const downSM = useMediaQuery(theme.breakpoints.down('sm'));
  const [, setTick] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  if (!ticket) return null;

  const areaName = (ticket.area || ticket.tableArea || ticket.tableName || 'INDOOR').toUpperCase();
  const orderType = (ticket.orderType || 'dine-in').toUpperCase();
  const tableCode = ticket.tableCode || ticket.tableName || 'T1';
  const displayNo = ticket.displayTicketNo || ticket.ticketNo || 'KOT';
  const isCooking = ticket.status === 'cooking' || !ticket.status;
  const isReady = ticket.status === 'ready';
  const isServed = ticket.status === 'served';

  // Elapsed seconds calculation
  const elapsedSec =
    ticket.sentAt || ticket.createdAt
      ? Math.max(0, Math.floor((Date.now() - new Date(ticket.sentAt || ticket.createdAt).getTime()) / 1000))
      : 0;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullWidth
      maxWidth="sm"
      fullScreen={downSM}
      PaperProps={{
        sx: {
          borderRadius: downSM ? 0 : '20px',
          boxShadow: '0 24px 48px rgba(15, 23, 42, 0.2)',
          overflow: 'hidden'
        }
      }}
    >
      {/* Dialog Header */}
      <DialogTitle
        sx={{
          p: 2.5,
          bgcolor: isReady ? '#059669' : '#FF5722',
          color: '#FFFFFF',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center'
        }}
      >
        <Stack direction="row" alignItems="center" spacing={1.5}>
          <Box
            sx={{
              bgcolor: '#FFFFFF',
              color: isReady ? '#059669' : '#FF5722',
              fontWeight: 900,
              fontSize: '0.95rem',
              px: 1.25,
              py: 0.4,
              borderRadius: '8px',
              lineHeight: 1
            }}
          >
            {tableCode}
          </Box>
          <Box>
            <Typography variant="h5" sx={{ fontWeight: 800, color: '#FFFFFF', lineHeight: 1.1 }}>
              {displayNo}
            </Typography>
            <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.85)', fontWeight: 600 }}>
              {areaName} • {orderType}
            </Typography>
          </Box>
        </Stack>

        <IconButton
          size="small"
          onClick={onClose}
          sx={{ color: '#FFFFFF', bgcolor: 'rgba(255,255,255,0.2)', '&:hover': { bgcolor: 'rgba(255,255,255,0.3)' } }}
        >
          <CloseRoundedIcon sx={{ fontSize: 20 }} />
        </IconButton>
      </DialogTitle>

      {/* Dialog Content */}
      <DialogContent sx={{ p: 2.5, bgcolor: '#FAF8F5' }}>
        <Stack spacing={2} sx={{ mt: 0.5 }}>
          {/* Order Summary & Status Banner */}
          <Box
            sx={{
              p: 1.5,
              borderRadius: '12px',
              bgcolor: '#FFFFFF',
              border: '1px solid #E2E8F0',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center'
            }}
          >
            <Stack direction="row" spacing={1} alignItems="center">
              <AccessTimeRoundedIcon sx={{ color: '#EA580C', fontSize: 18 }} />
              <Typography sx={{ fontWeight: 700, fontSize: '0.85rem', color: '#0F172A' }}>Order Elapsed Time:</Typography>
              <Typography sx={{ fontWeight: 800, fontSize: '0.85rem', color: '#EA580C', fontFamily: 'monospace' }}>
                {Math.floor(elapsedSec / 3600) > 0
                  ? `${Math.floor(elapsedSec / 3600)}h ${Math.floor((elapsedSec % 3600) / 60)}m`
                  : `${Math.floor(elapsedSec / 60)}m ${elapsedSec % 60}s`}
              </Typography>
            </Stack>

            <Chip
              icon={isCooking ? <WhatshotRoundedIcon sx={{ fontSize: 14 }} /> : <CheckCircleRoundedIcon sx={{ fontSize: 14 }} />}
              label={isCooking ? 'Cooking' : isReady ? 'Ready' : 'Served'}
              size="small"
              sx={{
                fontWeight: 800,
                fontSize: '0.74rem',
                bgcolor: isCooking ? '#FFF1EC' : isReady ? '#D1FAE5' : '#F1F5F9',
                color: isCooking ? '#EA580C' : isReady ? '#065F46' : '#64748B'
              }}
            />
          </Box>

          {/* KOT Items List & Preparation Status */}
          <Box>
            <Typography
              variant="subtitle2"
              sx={{ fontWeight: 800, color: '#475569', mb: 1, textTransform: 'uppercase', letterSpacing: '0.04em', fontSize: '0.74rem' }}
            >
              Ordered Items (KOT Details)
            </Typography>

            <Stack spacing={1}>
              {(ticket.items || []).map((item, index) => {
                const itemPrepSec = parsePrepSeconds(item.prepTime);
                const isAutoDone = item.done || elapsedSec >= itemPrepSec;

                return (
                  <Box
                    key={item.id || index}
                    sx={{
                      p: 1.5,
                      borderRadius: '12px',
                      bgcolor: isAutoDone ? '#F0FDF4' : '#FFFFFF',
                      border: isAutoDone ? '1.5px solid #BBF7D0' : '1.5px solid #FFE4D6',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      transition: 'all 0.2s ease'
                    }}
                  >
                    <Stack direction="row" alignItems="center" spacing={1.25}>
                      <Box
                        sx={{
                          bgcolor: isAutoDone ? '#10B981' : '#FF5722',
                          color: '#FFFFFF',
                          fontWeight: 900,
                          fontSize: '0.76rem',
                          px: 0.8,
                          py: 0.25,
                          borderRadius: '6px',
                          lineHeight: 1
                        }}
                      >
                        {item.quantity}x
                      </Box>
                      <Box>
                        <Typography
                          sx={{
                            fontWeight: 700,
                            fontSize: '0.9rem',
                            color: isAutoDone ? '#059669' : '#0F172A',
                            textDecoration: isAutoDone ? 'line-through' : 'none'
                          }}
                        >
                          {item.name}
                        </Typography>
                        <Typography variant="caption" sx={{ color: '#94A3B8', fontWeight: 600 }}>
                          Item #{index + 1} · Standard Kitchen Station
                        </Typography>
                      </Box>
                    </Stack>

                    <Box sx={{ textAlign: 'right' }}>
                      <Box
                        sx={{
                          display: 'inline-block',
                          bgcolor: isAutoDone ? '#DCFCE7' : '#FEF3C7',
                          color: isAutoDone ? '#16A34A' : '#92400E',
                          fontWeight: 800,
                          fontSize: '0.7rem',
                          px: 1,
                          py: 0.35,
                          borderRadius: '6px',
                          lineHeight: 1
                        }}
                      >
                        {isAutoDone ? '✓ Prepared' : `${item.prepTime || '20m'} prep`}
                      </Box>
                      <Typography variant="caption" sx={{ display: 'block', color: '#94A3B8', mt: 0.4, fontSize: '0.66rem' }}>
                        {isAutoDone ? 'Auto Completed' : `Est. ${item.prepTime || '20m'}`}
                      </Typography>
                    </Box>
                  </Box>
                );
              })}
            </Stack>
          </Box>
        </Stack>
      </DialogContent>

      {/* Dialog Actions */}
      <DialogActions sx={{ p: 2, bgcolor: '#FFFFFF', borderTop: '1px solid #E2E8F0', justifyContent: 'space-between' }}>
        <Button onClick={onClose} sx={{ color: '#64748B', fontWeight: 700, textTransform: 'none' }}>
          Close
        </Button>
        <Button
          variant="contained"
          onClick={() => {
            if (onStatusChange) {
              onStatusChange(ticket.id, isCooking ? 'ready' : isReady ? 'served' : 'cooking');
            }
            onClose();
          }}
          sx={{
            bgcolor: isReady ? '#C25E00' : '#059669',
            fontWeight: 800,
            textTransform: 'none',
            borderRadius: '10px',
            px: 2.5,
            '&:hover': { bgcolor: isReady ? '#A34E00' : '#047857' }
          }}
        >
          {isCooking ? 'Mark Dish Ready' : isReady ? 'Serve Table' : 'Completed'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
