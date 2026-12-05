import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DeliveryDiningRoundedIcon from '@mui/icons-material/DeliveryDiningRounded';
import TakeoutDiningRoundedIcon from '@mui/icons-material/TakeoutDiningRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import MeetingRoomRoundedIcon from '@mui/icons-material/MeetingRoomRounded';
import Box from '@mui/material/Box';
import Divider from '@mui/material/Divider';
import Drawer from '@mui/material/Drawer';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';

import RestaurantTablesPOSModule from './tables/RestaurantTablesPOSModule';
import RoomServicePendingPanel from './tables/components/RoomServicePendingPanel';
import useAuth from '../../hooks/useAuth';

const ALL_ORDER_TYPES = [
  {
    key: 'take-away',
    label: 'Take Away',
    subtitle: 'Walk-in counter pickup orders',
    Icon: TakeoutDiningRoundedIcon,
    color: '#FF6B35',
    gradient: 'linear-gradient(135deg, #FF6B35 0%, #f7931e 100%)',
    lightBg: 'rgba(255,107,53,0.07)',
    border: 'rgba(255,107,53,0.22)',
    tag: 'Counter'
  },
  {
    key: 'delivery',
    label: 'Delivery',
    subtitle: 'Doorstep home delivery orders',
    Icon: DeliveryDiningRoundedIcon,
    color: '#6366f1',
    gradient: 'linear-gradient(135deg, #6366f1 0%, #818cf8 100%)',
    lightBg: 'rgba(99,102,241,0.07)',
    border: 'rgba(99,102,241,0.22)',
    tag: 'Delivery'
  },
  {
    key: 'room-service',
    label: 'Room Service',
    subtitle: 'Food delivered to hotel room',
    Icon: MeetingRoomRoundedIcon,
    color: '#1565c0',
    gradient: 'linear-gradient(135deg, #1565c0 0%, #1e88e5 100%)',
    lightBg: 'rgba(21,101,192,0.07)',
    border: 'rgba(21,101,192,0.22)',
    tag: 'Room',
    requiresHotel: true
  }
];

function QuickOrderCard({ type, onClick }) {
  const { label, subtitle, Icon, color, gradient, lightBg, border, tag } = type;
  const [hovered, setHovered] = useState(false);

  return (
    <Box
      onClick={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      sx={{
        position: 'relative',
        borderRadius: 3,
        border: `1.5px solid ${hovered ? color : border}`,
        bgcolor: hovered ? lightBg : '#FAFAFA',
        cursor: 'pointer',
        overflow: 'hidden',
        transition: 'all 0.2s ease',
        transform: hovered ? 'translateY(-2px)' : 'none',
        boxShadow: hovered ? `0 8px 24px ${color}22` : '0 1px 4px rgba(0,0,0,0.06)'
      }}
    >
      {/* Left color bar */}
      <Box
        sx={{
          position: 'absolute',
          left: 0,
          top: 0,
          bottom: 0,
          width: 4,
          background: gradient,
          borderRadius: '3px 0 0 3px'
        }}
      />

      <Stack direction="row" alignItems="center" spacing={2} sx={{ px: 2.5, py: 2, pl: 3 }}>
        {/* Icon circle */}
        <Box
          sx={{
            width: 52,
            height: 52,
            borderRadius: 3,
            background: hovered ? gradient : `${color}14`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
            transition: 'all 0.2s ease',
            boxShadow: hovered ? `0 6px 16px ${color}40` : 'none'
          }}
        >
          <Icon sx={{ fontSize: 26, color: hovered ? '#fff' : color, transition: 'color 0.2s' }} />
        </Box>

        {/* Text */}
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.25 }}>
            <Typography variant="h5" sx={{ fontWeight: 800, color: hovered ? color : 'text.primary', transition: 'color 0.2s', lineHeight: 1.2 }}>
              {label}
            </Typography>
            <Box
              sx={{
                px: 0.75,
                py: 0.1,
                borderRadius: 1,
                bgcolor: `${color}14`,
                border: `1px solid ${color}30`
              }}
            >
              <Typography sx={{ fontSize: 9, fontWeight: 800, color, letterSpacing: 0.8, lineHeight: 1.6 }}>
                {tag}
              </Typography>
            </Box>
          </Stack>
          <Typography variant="caption" color="text.secondary" sx={{ fontSize: 12, lineHeight: 1.4 }}>
            {subtitle}
          </Typography>
        </Box>

        {/* Arrow */}
        <Box
          sx={{
            width: 32,
            height: 32,
            borderRadius: '50%',
            bgcolor: hovered ? gradient : 'rgba(148,163,184,0.1)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
            transition: 'all 0.2s ease',
            transform: hovered ? 'translateX(2px)' : 'none'
          }}
        >
          <ChevronRightRoundedIcon sx={{ fontSize: 18, color: hovered ? '#fff' : 'text.disabled', transition: 'color 0.2s' }} />
        </Box>
      </Stack>
    </Box>
  );
}

export default function Table() {
  const navigate = useNavigate();
  const { user, modules } = useAuth();
  const [quickPosOpen, setQuickPosOpen] = useState(false);
  const normalizedRole = String(user?.role || '').trim().toLowerCase();
  const hasHotelModule = Array.isArray(modules) && modules.includes('hotel');
  const ORDER_TYPES = ALL_ORDER_TYPES.filter((t) => !t.requiresHotel || hasHotelModule);
  const isWaiterRole = normalizedRole.includes('waiter');
  const isCashierRole =
    normalizedRole.includes('cashier') ||
    normalizedRole.includes('biller') ||
    normalizedRole.includes('billing') ||
    normalizedRole.includes('cahier');

  const handleOpen = (orderType) => {
    setQuickPosOpen(false);
    navigate('/pos', { state: { orderType } });
  };

  return (
    <>
      <RestaurantTablesPOSModule cashierView={isCashierRole} />

      {/* Floating trigger tab */}
      {!isWaiterRole && (
        <Box
          onClick={() => setQuickPosOpen(true)}
          sx={{
            position: 'fixed',
            right: 0,
            top: '50%',
            transform: 'translateY(-50%)',
            zIndex: 1200,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: 0,
            borderRadius: '16px 0 0 16px',
            background: 'linear-gradient(135deg, #FF6B35 0%, #f7931e 100%)',
            boxShadow: '0 10px 28px rgba(255,107,53,0.32)',
            px: 1.25,
            py: 1.75,
            transition: 'all 0.2s ease',
            '&:hover': {
              background: 'linear-gradient(135deg, #e85c28 0%, #e8820f 100%)',
              boxShadow: '0 14px 32px rgba(255,107,53,0.42)',
              transform: 'translateY(-50%) translateX(-2px)'
            }
          }}
        >
          <Stack alignItems="center" spacing={0.5}>
            <ReceiptLongRoundedIcon sx={{ color: '#fff', fontSize: 20 }} />
            <Typography
              sx={{
                color: '#fff',
                fontSize: 8,
                fontWeight: 800,
                letterSpacing: 0.8,
                writingMode: 'vertical-rl',
                textOrientation: 'mixed',
                transform: 'rotate(180deg)',
                lineHeight: 1
              }}
            >
              QUICK BILL
            </Typography>
          </Stack>
        </Box>
      )}

      {/* Quick Billing Drawer */}
      <Drawer
        anchor="right"
        open={!isWaiterRole && quickPosOpen}
        onClose={() => setQuickPosOpen(false)}
        PaperProps={{
          sx: {
            width: { xs: 300, sm: 340 },
            borderRadius: '16px 0 0 16px',
            overflow: 'hidden',
            boxShadow: '-8px 0 40px rgba(0,0,0,0.12)'
          }
        }}
      >
        {/* Header */}
        <Box
          sx={{
            background: 'linear-gradient(135deg, #1e293b 0%, #334155 100%)',
            px: 3,
            pt: 3,
            pb: 2.5,
            position: 'relative'
          }}
        >
          <IconButton
            size="small"
            onClick={() => setQuickPosOpen(false)}
            sx={{
              position: 'absolute',
              top: 12,
              right: 12,
              color: 'rgba(255,255,255,0.5)',
              bgcolor: 'rgba(255,255,255,0.08)',
              '&:hover': { color: '#fff', bgcolor: 'rgba(255,255,255,0.15)' }
            }}
          >
            <CloseRoundedIcon fontSize="small" />
          </IconButton>

          <Stack direction="row" spacing={1.5} alignItems="center">
            <Box
              sx={{
                width: 44,
                height: 44,
                borderRadius: 3,
                background: 'linear-gradient(135deg, #FF6B35 0%, #f7931e 100%)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 6px 16px rgba(255,107,53,0.4)'
              }}
            >
              <ReceiptLongRoundedIcon sx={{ color: '#fff', fontSize: 22 }} />
            </Box>
            <Box>
              <Typography variant="overline" sx={{ color: 'rgba(255,255,255,0.45)', fontSize: 10, letterSpacing: 1.5, lineHeight: 1.2, display: 'block' }}>
                POINT OF SALE
              </Typography>
              <Typography variant="h4" sx={{ color: '#fff', fontWeight: 800, letterSpacing: -0.3 }}>
                Quick Billing
              </Typography>
            </Box>
          </Stack>

          <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.5)', mt: 1.5, fontSize: 12 }}>
            Select an order type to open the POS counter instantly.
          </Typography>
        </Box>

        {/* Body */}
        <Box sx={{ p: 2.5, bgcolor: '#F8FAFC', flex: 1 }}>
          <Typography variant="overline" sx={{ fontSize: 10, fontWeight: 800, color: 'text.disabled', letterSpacing: 1.2, px: 0.5, display: 'block', mb: 1.5 }}>
            CHOOSE ORDER TYPE
          </Typography>

          <Stack spacing={1.5}>
            {ORDER_TYPES.map((type) => (
              <QuickOrderCard
                key={type.key}
                type={type}
                onClick={() => handleOpen(type.key)}
              />
            ))}
          </Stack>

          <Divider sx={{ my: 2.5 }} />

          {hasHotelModule && <RoomServicePendingPanel />}

          <Box
            sx={{
              p: 1.75,
              borderRadius: 2.5,
              mt: hasHotelModule ? 2.5 : 0,
              bgcolor: 'rgba(255,107,53,0.05)',
              border: '1px dashed rgba(255,107,53,0.25)'
            }}
          >
            <Typography variant="caption" sx={{ color: '#FF6B35', fontWeight: 700, fontSize: 11 }}>
              Tip
            </Typography>
            <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 0.25, fontSize: 11, lineHeight: 1.6 }}>
              Add items, confirm KOT, then use <strong>Process Payment</strong> to print receipt and save to Billing Register automatically.
            </Typography>
          </Box>
        </Box>
      </Drawer>
    </>
  );
}
