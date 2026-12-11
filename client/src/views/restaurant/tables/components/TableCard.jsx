import tableNetPayable from '../tableNetPayable';
import useAuth from '../../../../hooks/useAuth';
import { useSelector } from 'store';
import React, { useState, useEffect, useRef, useMemo } from 'react';
import PropTypes from 'prop-types';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import Tooltip from '@mui/material/Tooltip';
import Popover from '@mui/material/Popover';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';

// Icons
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import AccessTimeRoundedIcon from '@mui/icons-material/AccessTimeRounded';
import CreditCardRoundedIcon from '@mui/icons-material/CreditCardRounded';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import MoreHorizRoundedIcon from '@mui/icons-material/MoreHorizRounded';
import PersonOutlineRoundedIcon from '@mui/icons-material/PersonOutlineRounded';
import TableRestaurantRoundedIcon from '@mui/icons-material/TableRestaurantRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import EventSeatRoundedIcon from '@mui/icons-material/EventSeatRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import VisibilityRoundedIcon from '@mui/icons-material/VisibilityRounded';
import CurrencyRupeeRoundedIcon from '@mui/icons-material/CurrencyRupeeRounded';
// Table Operations Lockdown / Undo Bill Printed (Super Admin) — kept from the pre-redesign
// TableCard.jsx, not part of the new design's own icon set.
import ReplayRoundedIcon from '@mui/icons-material/ReplayRounded';

import { formatCurrency, formatElapsed } from '../utils';

// Helper to calculate real live countdown from reservation date & time
function formatReservationCountdown(resTime, resDate, currentTime) {
  if (!resTime) return '--';
  
  const now = currentTime ? new Date(currentTime) : new Date();
  let targetDate = new Date();

  // If reservation has a specific date string (YYYY-MM-DD), parse it
  if (resDate && typeof resDate === 'string' && resDate.includes('-')) {
    const [y, m, d] = resDate.split('-').map(Number);
    if (y && m && d) {
      targetDate = new Date(y, m - 1, d);
    }
  }

  // Parse time (supports '12:25 PM', '5:00 AM', '19:30', '03:00')
  const timeStr = String(resTime).trim();
  const m12 = timeStr.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  const m24 = timeStr.match(/^(\d{1,2}):(\d{2})$/);

  if (m12) {
    let hours = parseInt(m12[1], 10);
    const mins = parseInt(m12[2], 10);
    const period = m12[3].toUpperCase();
    if (period === 'PM' && hours !== 12) hours += 12;
    if (period === 'AM' && hours === 12) hours = 0;
    targetDate.setHours(hours, mins, 0, 0);
  } else if (m24) {
    const hours = parseInt(m24[1], 10);
    const mins = parseInt(m24[2], 10);
    targetDate.setHours(hours, mins, 0, 0);
  } else {
    return timeStr;
  }

  const diffMs = targetDate.getTime() - now.getTime();

  // If already past the reservation time
  if (diffMs < 0) {
    const pastMin = Math.floor(Math.abs(diffMs) / 60000);
    if (pastMin < 60) return `${pastMin}m ago`;
    const pastH = Math.floor(pastMin / 60);
    const remM = pastMin % 60;
    return `${pastH}h ${remM}m ago`;
  }

  const totalMinutes = Math.floor(diffMs / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  return `${minutes}m`;
}

// Helper to calculate minutes remaining until reservation (positive = upcoming, negative = past)
function getReservationMinutesUntil(resTime, resDate, currentTime) {
  if (!resTime) return null;
  const now = currentTime ? new Date(currentTime) : new Date();
  let targetDate = new Date();

  if (resDate && typeof resDate === 'string' && resDate.includes('-')) {
    const [y, m, d] = resDate.split('-').map(Number);
    if (y && m && d) {
      targetDate = new Date(y, m - 1, d);
    }
  }

  const timeStr = String(resTime).trim();
  const m12 = timeStr.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  const m24 = timeStr.match(/^(\d{1,2}):(\d{2})$/);

  if (m12) {
    let hours = parseInt(m12[1], 10);
    const mins = parseInt(m12[2], 10);
    const period = m12[3].toUpperCase();
    if (period === 'PM' && hours !== 12) hours += 12;
    if (period === 'AM' && hours === 12) hours = 0;
    targetDate.setHours(hours, mins, 0, 0);
  } else if (m24) {
    const hours = parseInt(m24[1], 10);
    const mins = parseInt(m24[2], 10);
    targetDate.setHours(hours, mins, 0, 0);
  } else {
    return null;
  }

  const diffMs = targetDate.getTime() - now.getTime();
  return Math.floor(diffMs / 60000);
}

const NO_ORDERS = [];

function TableCard({
  table,
  orders = NO_ORDERS,
  currentTime,
  isActive = false,
  onOpenTable,
  onReserve,
  onMarkAvailable,
  onDeleteTable,
  onEditTable,
  onClearBillPrinted,
  onQuickKot,
  onQuickPay,
  showDeleteAction = false,
  showEditAction = false,
  showReserveAction = true,
  showClearBillPrintedAction = false
}) {
  const [menuAnchorEl, setMenuAnchorEl] = useState(null);
  const [summaryAnchorEl, setSummaryAnchorEl] = useState(null);
  const [reservationAnchorEl, setReservationAnchorEl] = useState(null);
  const summaryCloseTimer = useRef(null);
  const reservationCloseTimer = useRef(null);

  const isOccupied = table.status === 'Occupied';
  const isAvailable = table.status === 'Available';
  const isReserved = table.status === 'Reserved';
  const isCleaning = table.status === 'Cleaning';
  const hasSplitSession = Boolean(table.splitBillSession && isOccupied);
  const isSplitPrinted = Boolean(
    hasSplitSession && (
      (Array.isArray(table.splitBillSession?.printedIndices) && table.splitBillSession.printedIndices.length > 0) ||
      (Array.isArray(table.splitBillSession?.paidIndices) && table.splitBillSession.paidIndices.length > 0)
    )
  );
  const isBillPrinted = Boolean((table.billPrinted || isSplitPrinted) && isOccupied);

  // Status Colors & Border config
  let statusBorderColor = '#0F9D58'; // Emerald Available
  let statusBadgeBg = '#E6F4EA';
  let statusBadgeColor = '#137333';
  let statusBadgeLabel = 'Available';

  if (isOccupied) {
    if (isSplitPrinted) {
      statusBorderColor = '#EAA814'; // Amber Split Bill Printed
      statusBadgeBg = '#FEF3C7';
      statusBadgeColor = '#92400E';
      statusBadgeLabel = 'Split Bill Printed';
    } else if (hasSplitSession) {
      statusBorderColor = '#F97316'; // Orange Split Bill
      statusBadgeBg = '#FFEDD5';
      statusBadgeColor = '#C2410C';
      statusBadgeLabel = 'Split Bill';
    } else if (isBillPrinted) {
      statusBorderColor = '#EAA814'; // Amber Bill Printed
      statusBadgeBg = '#FEF3C7';
      statusBadgeColor = '#92400E';
      statusBadgeLabel = 'Bill Printed';
    } else {
      statusBorderColor = '#DE5A3D'; // Coral-red Occupied
      statusBadgeBg = '#FFE8E0';
      statusBadgeColor = '#B9381E';
      statusBadgeLabel = 'Occupied';
    }
  } else if (isReserved) {
    statusBorderColor = '#7C3AED'; // Purple Reserved
    statusBadgeBg = '#F3E8FF';
    statusBadgeColor = '#6B21A8';
    statusBadgeLabel = 'Reserved';
  } else if (isCleaning) {
    statusBorderColor = '#5A7184'; // Slate-blue Cleaning
    statusBadgeBg = '#EBF2F7';
    statusBadgeColor = '#475569';
    statusBadgeLabel = 'Cleaning';
  }

  const { printConfig } = useAuth();
  const menuItems = useSelector((state) => state.restaurant.menuItems);
  const netPayable = tableNetPayable(table, orders, menuItems, printConfig);

  // Extract live order metrics from database orders
  const primaryOrder = orders && orders.length ? orders[0] : null;
  const activeKotsCount = orders && orders.length ? orders.length : (table.activeKots || 1);
  const activeItemsCount = orders && orders.length
    ? orders.reduce((sum, ord) => sum + (ord.items || []).filter((i) => i.status !== 'cancelled').length, 0)
    : (table.totalItems || (table.runningBill > 0 ? 1 : 0));
  const assignedCaptain = primaryOrder?.waiterName || primaryOrder?.waiter || table.waiterName || table.waiter || 'Not Assigned';
  const seatedPax = table.guestsCurrent || primaryOrder?.guests || table.seats || 1;

// Helper to parse reservation timestamp for accurate sorting (earliest time first)
function getReservationTimestamp(res) {
  if (!res) return Infinity;
  const resDate = res.date;
  const resTime = res.time;
  let targetDate = new Date();

  if (resDate && typeof resDate === 'string' && resDate.includes('-')) {
    const [y, m, d] = resDate.split('-').map(Number);
    if (y && m && d) {
      targetDate = new Date(y, m - 1, d);
    }
  }

  const timeStr = String(resTime || '').trim();
  const m12 = timeStr.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  const m24 = timeStr.match(/^(\d{1,2}):(\d{2})$/);

  if (m12) {
    let hours = parseInt(m12[1], 10);
    const mins = parseInt(m12[2], 10);
    const period = m12[3].toUpperCase();
    if (period === 'PM' && hours !== 12) hours += 12;
    if (period === 'AM' && hours === 12) hours = 0;
    targetDate.setHours(hours, mins, 0, 0);
  } else if (m24) {
    const hours = parseInt(m24[1], 10);
    const mins = parseInt(m24[2], 10);
    targetDate.setHours(hours, mins, 0, 0);
  }

  return targetDate.getTime();
}

// Multi-reservation extraction (Sequence timeline support with deduplication & sorted by earliest time)
  const reservationsList = useMemo(() => {
    const rawList = Array.isArray(table.reservations) && table.reservations.length > 0
      ? table.reservations
      : table.reservation
        ? [table.reservation]
        : [];

    const validSlots = [];
    const seenTimes = new Set();

    rawList.forEach((res) => {
      if (!res) return;
      const gName = String(res.name || res.guestName || '').trim();
      if (gName.toLowerCase() === 'item') return;

      // Skip completed or cancelled reservations if status is explicitly non-active
      const status = String(res.status || '').toLowerCase();
      if (status === 'completed' || status === 'cancelled' || status === 'void') return;

      // Unique by ID or Time slot
      const timeKey = `${res.date || ''}_${res.time || ''}`.trim();
      const resId = res._id || res.id;
      const uniqueKey = resId ? String(resId) : timeKey;

      if (timeKey && seenTimes.has(timeKey)) return;
      if (uniqueKey && seenTimes.has(uniqueKey)) return;

      if (timeKey) seenTimes.add(timeKey);
      if (uniqueKey) seenTimes.add(uniqueKey);

      validSlots.push(res);
    });

    // Sort valid reservation slots by earliest booking time first
    validSlots.sort((a, b) => getReservationTimestamp(a) - getReservationTimestamp(b));

    return validSlots;
  }, [table.reservations, table.reservation]);

  const [selectedResIndex, setSelectedResIndex] = useState(0);
  const activeReservation = reservationsList[selectedResIndex] || reservationsList[0] || null;

  const firstReservation = reservationsList[0] || null;
  const guestName = firstReservation?.name || firstReservation?.guestName || table.guestName || 'Reserved Guest';
  const guestPhone = firstReservation?.phone || firstReservation?.guestPhone || firstReservation?.contact || '--';
  const reservationPax = firstReservation?.pax || firstReservation?.guests || table.seats || 2;
  const advanceAmount = firstReservation?.advance || firstReservation?.advanceAmount || 0;
  const reservationTime = firstReservation?.time || '19:30';
  const reservationCountdown = firstReservation?.countdown || formatReservationCountdown(firstReservation?.time, firstReservation?.date, currentTime);
  const reservationNotes = firstReservation?.notes || firstReservation?.specialRequest || 'No special requests';
  const reservationTimeLabel = `Reserved (${reservationTime})`;

  // Calculate minutes until first reservation (90 minutes = 1h 30m threshold)
  const minutesUntilReservation = getReservationMinutesUntil(firstReservation?.time, firstReservation?.date, currentTime);
  const isUpcomingSoon = minutesUntilReservation !== null && minutesUntilReservation <= 90;

  // Current active slot metrics for popover view
  const currentGuestName = activeReservation?.name || activeReservation?.guestName || table.guestName || 'Reserved Guest';
  const currentGuestPhone = activeReservation?.phone || activeReservation?.guestPhone || activeReservation?.contact || '--';
  const currentPax = activeReservation?.pax || activeReservation?.guests || table.seats || 2;
  const currentAdvance = activeReservation?.advance || activeReservation?.advanceAmount || 0;
  const currentTimeSlot = activeReservation?.time || '19:30';
  const currentCountdown = activeReservation?.countdown || formatReservationCountdown(activeReservation?.time, activeReservation?.date, currentTime);
  const currentNotes = activeReservation?.notes || activeReservation?.specialRequest || 'No special requests';

  // Format table name & area subtitle
  const tableName = table.name || table.code || 'T1';
  const waiterNames = (table.assignedWaiters || []).map((waiter) => waiter.name.split(' ')[0]).filter(Boolean);
  const waiterLabel = waiterNames.length > 1 ? `${waiterNames[0]} +${waiterNames.length - 1}` : waiterNames[0];
  const areaLabel = [table.area || 'Dining', `${table.seats || 4}s`, waiterLabel].filter(Boolean).join(' · ');

  // Chef Hat SVG Icon matching the screenshot
  const ChefHatIcon = (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 13.87A4 4 0 0 1 7.41 6a5.11 5.11 0 0 1 1.05-1.54 5 5 0 0 1 7.08 0A5.11 5.11 0 0 1 16.59 6 4 4 0 0 1 18 13.87V21H6Z" />
      <line x1="6" y1="17" x2="18" y2="17" />
    </svg>
  );

  // Sparkles Icon for Cleaning
  const SparkleIcon = (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3v3m0 12v3M3 12h3m12 0h3M5.6 5.6l2.1 2.1m8.6 8.6l2.1 2.1M5.6 18.4l2.1-2.1m8.6-8.6l2.1-2.1" />
      <circle cx="12" cy="12" r="2" fill="currentColor" />
    </svg>
  );

  // Dinner plate icon for Summary
  const DinnerPlateIcon = (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#DE5A3D" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="5" strokeDasharray="2 2" />
    </svg>
  );

  // Calendar Icon for Reservation Tooltip
  const CalendarIcon = (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#7C3AED" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="4" width="18" height="18" rx="3" ry="3" />
      <line x1="16" y1="2" x2="16" y2="6" />
      <line x1="8" y1="2" x2="8" y2="6" />
      <line x1="3" y1="10" x2="21" y2="10" />
    </svg>
  );

  // Handlers for Occupied Summary Popover (Exclusively on Click, auto-dismiss with animation on mouse leave)
  const handleClickSummary = (e) => {
    if (!isOccupied) return;
    e.stopPropagation();
    if (summaryCloseTimer.current) clearTimeout(summaryCloseTimer.current);
    setSummaryAnchorEl(summaryAnchorEl ? null : e.currentTarget);
  };

  const handleMouseLeaveSummary = () => {
    if (!isOccupied) return;
    summaryCloseTimer.current = setTimeout(() => {
      setSummaryAnchorEl(null);
    }, 300);
  };

  const handlePopoverMouseEnter = () => {
    if (summaryCloseTimer.current) clearTimeout(summaryCloseTimer.current);
  };

  const handlePopoverMouseLeave = () => {
    summaryCloseTimer.current = setTimeout(() => {
      setSummaryAnchorEl(null);
    }, 200);
  };

  // Handlers for Reservation Tooltip Popover (Exclusively on Click, auto-dismiss with animation on mouse leave)
  const handleClickReservation = (e) => {
    e.stopPropagation();
    if (!isReserved) return;
    if (reservationCloseTimer.current) clearTimeout(reservationCloseTimer.current);
    if (!reservationAnchorEl) {
      setSelectedResIndex(0); // Always reset to nearest upcoming reservation on open
    }
    setReservationAnchorEl(reservationAnchorEl ? null : e.currentTarget);
  };

  const handleMouseLeaveReservation = () => {
    if (!isReserved) return;
    reservationCloseTimer.current = setTimeout(() => {
      setReservationAnchorEl(null);
      setSelectedResIndex(0); // Reset to nearest slot when dismissed
    }, 300);
  };

  const handleResPopoverMouseEnter = () => {
    if (reservationCloseTimer.current) clearTimeout(reservationCloseTimer.current);
  };

  const handleResPopoverMouseLeave = () => {
    reservationCloseTimer.current = setTimeout(() => {
      setReservationAnchorEl(null);
      setSelectedResIndex(0); // Reset to nearest slot when dismissed
    }, 200);
  };

  const handleOpen3DotMenu = (e) => {
    e.stopPropagation();
    setMenuAnchorEl(e.currentTarget);
  };

  const handleClose3DotMenu = () => {
    setMenuAnchorEl(null);
  };

  // A click on the card itself. The buttons and info rows stop their own clicks.
  const handleCardClick = (e) => {
    // Tooltips are portals, so their clicks reach here from outside the card.
    if (!e.currentTarget.contains(e.target)) return;
    if (isCleaning) return;
    if (isAvailable && onQuickKot) onQuickKot(table.id);
    else onOpenTable(table.id);
  };

  return (
    <>
      <Box
        onClick={handleCardClick}
        sx={{
          width: '100%',
          minWidth: 0,
          height: { xs: '136px', sm: '140px' },
          minHeight: { xs: '136px', sm: '140px' },
          maxHeight: { xs: '136px', sm: '140px' },
          boxSizing: 'border-box',
          cursor: isCleaning ? 'default' : 'pointer',
          p: { xs: '8px 10px', sm: '9px 11px' },
          borderRadius: '16px',
          bgcolor: '#FFFFFF',
          border: '1.2px solid #F1ECE8',
          borderLeft: `5px solid ${statusBorderColor}`,
          boxShadow: isActive ? '0 8px 24px rgba(222, 90, 61, 0.16)' : '0 1px 4px rgba(19, 30, 44, 0.04)',
          position: 'relative',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          transition: 'all 0.3s cubic-bezier(0.34, 1.56, 0.64, 1)',
          '&:hover': {
            transform: 'translateY(-5px)',
            borderColor: isOccupied ? '#E05338' : isReserved ? '#7C3AED' : '#0F9D58',
            borderWidth: '1.5px',
            borderLeft: `5px solid ${statusBorderColor}`,
            boxShadow: isOccupied
              ? '0 20px 40px -10px rgba(222, 90, 61, 0.22), 0 8px 16px -6px rgba(222, 90, 61, 0.14)'
              : isReserved
                ? '0 20px 40px -10px rgba(124, 58, 237, 0.2), 0 8px 16px -6px rgba(124, 58, 237, 0.12)'
                : '0 20px 40px -10px rgba(15, 157, 88, 0.18), 0 8px 16px -6px rgba(15, 157, 88, 0.1)',
            '& .table-code-badge': {
              transform: 'scale(1.05)'
            }
          }
        }}
      >
        {/* Top Row: Table Code + Seats Subtitle & Status Pill Badge */}
        <Stack direction="row" justifyContent="space-between" alignItems="flex-start" sx={{ minWidth: 0 }}>
          <Box sx={{ minWidth: 0 }}>
            <Typography
              noWrap
              sx={{
                fontWeight: 900,
                fontSize: '1.02rem',
                color: '#131E2C',
                lineHeight: 1.1,
                letterSpacing: '-0.02em'
              }}
            >
              {tableName}
            </Typography>
            <Typography
              noWrap
              sx={{
                fontSize: '0.74rem',
                color: '#64748B',
                fontWeight: 700,
                mt: 0.25
              }}
            >
              {areaLabel}
            </Typography>
          </Box>

          {/* Status Badge Pill */}
          <Box
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 0.65,
              px: 1.1,
              py: 0.25,
              borderRadius: '20px',
              bgcolor: statusBadgeBg,
              color: statusBadgeColor,
              border: `1px solid ${statusBorderColor}30`,
              fontSize: '0.7rem',
              fontWeight: 800,
              flexShrink: 0
            }}
          >
            <Box
              sx={{
                width: 6,
                height: 6,
                borderRadius: '50%',
                bgcolor: statusBorderColor
              }}
            />
            {isReserved && reservationsList.length > 1
              ? `${reservationsList.length} ${statusBadgeLabel}`
              : statusBadgeLabel}
          </Box>
        </Stack>

        {/* Middle Row: Metric Info Section Container */}
        {isReserved ? (
          /* Single-line Info for Reserved Tables with guest name, advance chip, and live countdown */
          <Box
            onClick={handleClickReservation}
            onMouseLeave={handleMouseLeaveReservation}
            sx={{
              width: '100%',
              height: '30px',
              minHeight: '30px',
              maxHeight: '30px',
              boxSizing: 'border-box',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              px: '7px',
              py: '2px',
              borderRadius: '10px',
              bgcolor: '#FAF5FF',
              border: '1.2px solid #E9D5FF',
              gap: 0.5,
              cursor: 'pointer',
              transition: 'all 0.15s ease',
              '&:hover': {
                bgcolor: '#F3E8FF',
                borderColor: '#D8B4FE'
              }
            }}
          >
            <Stack direction="row" alignItems="center" spacing={0.3} sx={{ minWidth: 0, flex: 1, overflow: 'hidden' }}>
              <Box
                sx={{
                  width: 5,
                  height: 5,
                  borderRadius: '50%',
                  bgcolor: '#9333EA',
                  flexShrink: 0
                }}
              />
              <Typography
                noWrap
                sx={{
                  fontSize: '0.72rem',
                  fontWeight: 800,
                  color: '#6B21A8',
                  minWidth: 0
                }}
              >
                {guestName}
              </Typography>
            </Stack>

            {Number(advanceAmount) > 0 && (
              <Box
                sx={{
                  px: 0.45,
                  py: 0.1,
                  borderRadius: '4px',
                  bgcolor: '#9333EA',
                  color: '#FFFFFF',
                  fontSize: '0.62rem',
                  fontWeight: 800,
                  whiteSpace: 'nowrap',
                  flexShrink: 0
                }}
              >
                ₹{advanceAmount}
              </Box>
            )}

            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 0.25,
                px: 0.45,
                py: 0.1,
                borderRadius: '5px',
                bgcolor: '#FFFFFF',
                border: '1px solid #D8B4FE',
                color: '#6B21A8',
                fontSize: '0.62rem',
                fontWeight: 800,
                whiteSpace: 'nowrap',
                flexShrink: 0
              }}
            >
              <AccessTimeRoundedIcon sx={{ fontSize: 10, color: '#7E22CE' }} />
              {reservationCountdown || `${reservationTime}`}
            </Box>
          </Box>
        ) : (
          /* Standard Metric Card Container with Border */
          <Box
            onClick={handleClickSummary}
            onMouseLeave={handleMouseLeaveSummary}
            sx={{
              width: '100%',
              height: '30px',
              minHeight: '30px',
              maxHeight: '30px',
              boxSizing: 'border-box',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              p: '4px 8px',
              borderRadius: '12px',
              border: '1.2px solid #F3ECE7',
              bgcolor: '#FFFFFF',
              gap: 0.5,
              cursor: isOccupied ? 'pointer' : 'default',
              transition: 'background-color 0.15s ease',
              '&:hover': isOccupied ? { bgcolor: '#FFF8F5', borderColor: '#FFD5C8' } : {}
            }}
          >
            {/* Guests */}
            <Stack direction="row" alignItems="center" spacing={0.35} sx={{ minWidth: 0, flexShrink: 0 }}>
              <PersonOutlineRoundedIcon sx={{ fontSize: 14, color: '#64748B', flexShrink: 0 }} />
              <Typography
                noWrap
                sx={{
                  fontSize: '0.74rem',
                  fontWeight: 800,
                  color: '#334155',
                  whiteSpace: 'nowrap'
                }}
              >
                {/* Guests badge (2026-09-27 fix) — must reflect ACTUAL seated guests, never seat
                    capacity. Falling back to table.seats made an Available table with no one
                    seated (guestsCurrent 0, no primaryOrder) show its seat count as if it were a
                    guest count, e.g. an empty 2-seat table showing "2 G". Show 0 when unset. */}
                {`${table.guestsCurrent || primaryOrder?.guests || 0} G`}
              </Typography>
            </Stack>

            {/* Running Bill Total */}
            <Typography
              noWrap
              sx={{
                fontSize: table.runningBill >= 10000 ? '0.82rem' : '0.88rem',
                fontWeight: 900,
                color: '#131E2C',
                letterSpacing: '-0.02em',
                flexShrink: 0,
                px: 0.25
              }}
            >
              {formatCurrency(netPayable)}
            </Typography>

            {/* Elapsed Timer Pill */}
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 0.35,
                px: 0.75,
                py: 0.15,
                borderRadius: '10px',
                bgcolor: '#FFFDF0',
                border: '1.2px solid #FDE68A',
                color: '#92400E',
                fontSize: '0.68rem',
                fontWeight: 800,
                whiteSpace: 'nowrap',
                flexShrink: 0
              }}
            >
              <AccessTimeRoundedIcon sx={{ fontSize: 11, color: '#D97706' }} />
              {isOccupied ? formatElapsed(table.startedAt, currentTime) : '--'}
            </Box>
          </Box>
        )}

        {/* Bottom Action Row: Standardized Action Buttons */}
        <Stack direction="row" spacing={0.75} alignItems="center" sx={{ width: '100%' }}>
          {isCleaning ? (
            /* 1-Click Full Width Mark as Cleaned Button */
            <>
              <Button
                variant="outlined"
                size="small"
                startIcon={SparkleIcon}
                onClick={(e) => {
                  e.stopPropagation();
                  if (onMarkAvailable) onMarkAvailable(table.id);
                }}
                sx={{
                  flex: 1,
                  height: '28px',
                  minHeight: '28px',
                  maxHeight: '28px',
                  py: 0,
                  borderRadius: '10px',
                  bgcolor: '#EBF2F7',
                  borderColor: '#CBD5E1',
                  color: '#334155',
                  fontSize: '0.76rem',
                  fontWeight: 800,
                  textTransform: 'none',
                  '&:hover': {
                    bgcolor: '#E2E8F0',
                    borderColor: '#94A3B8'
                  }
                }}
              >
                Mark as Cleaned
              </Button>

              {/* 3-Dot More Options Button */}
              <IconButton
                size="small"
                onClick={handleOpen3DotMenu}
                sx={{
                  width: 28,
                  height: 28,
                  minWidth: 28,
                  minHeight: 28,
                  borderRadius: '10px',
                  border: '1.2px solid #E2E8F0',
                  bgcolor: '#FFFFFF',
                  color: '#64748B',
                  flexShrink: 0,
                  '&:hover': { bgcolor: '#F8FAFC', color: '#131E2C' }
                }}
              >
                <MoreHorizRoundedIcon sx={{ fontSize: 18 }} />
              </IconButton>
            </>
          ) : isAvailable ? (
            /* Available: New Order Primary Action + Reservation Action + 3-Dot */
            <>
              <Button
                variant="outlined"
                size="small"
                startIcon={ChefHatIcon}
                onClick={(e) => {
                  e.stopPropagation();
                  if (onQuickKot) onQuickKot(table.id);
                  else onOpenTable(table.id);
                }}
                sx={{
                  flex: 1,
                  height: '28px',
                  minHeight: '28px',
                  maxHeight: '28px',
                  py: 0,
                  borderRadius: '10px',
                  bgcolor: '#EAF8F0',
                  borderColor: '#BFE7D0',
                  color: '#0F9D58',
                  fontSize: '0.76rem',
                  fontWeight: 800,
                  textTransform: 'none',
                  whiteSpace: 'nowrap',
                  '&:hover': {
                    bgcolor: '#D5F2E1',
                    borderColor: '#97DEB3'
                  }
                }}
              >
                New Order
              </Button>

              <Tooltip title="Reserve Table">
                <IconButton
                  size="small"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (onReserve) onReserve(table.id);
                  }}
                  sx={{
                    width: 28,
                    height: 28,
                    minWidth: 28,
                    minHeight: 28,
                    borderRadius: '10px',
                    bgcolor: '#F5F3FF',
                    border: '1.2px solid #DDD6FE',
                    color: '#7C3AED',
                    flexShrink: 0,
                    transition: 'all 0.18s ease',
                    '&:hover': { bgcolor: '#EDE9FE', borderColor: '#C4B5FD', color: '#6D28D9', transform: 'scale(1.05)' }
                  }}
                >
                  <EventSeatRoundedIcon sx={{ fontSize: 18 }} />
                </IconButton>
              </Tooltip>

              <IconButton
                size="small"
                onClick={handleOpen3DotMenu}
                sx={{
                  width: 28,
                  height: 28,
                  minWidth: 28,
                  minHeight: 28,
                  borderRadius: '10px',
                  border: '1.2px solid #E2E8F0',
                  bgcolor: '#FFFFFF',
                  color: '#64748B',
                  flexShrink: 0,
                  '&:hover': { bgcolor: '#F8FAFC', color: '#131E2C' }
                }}
              >
                <MoreHorizRoundedIcon sx={{ fontSize: 18 }} />
              </IconButton>
            </>
          ) : isReserved ? (
            /* Reserved: New Order Primary Action + Quick Plus + 3-Dot */
            <>
              <Button
                variant="outlined"
                size="small"
                startIcon={ChefHatIcon}
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenTable(table.id);
                }}
                sx={{
                  flex: 1,
                  height: '28px',
                  minHeight: '28px',
                  maxHeight: '28px',
                  py: 0,
                  borderRadius: '10px',
                  bgcolor: isUpcomingSoon ? '#F5F3FF' : '#EAF8F0',
                  borderColor: isUpcomingSoon ? '#DDD6FE' : '#BFE7D0',
                  color: isUpcomingSoon ? '#7C3AED' : '#0F9D58',
                  fontSize: '0.76rem',
                  fontWeight: 800,
                  textTransform: 'none',
                  whiteSpace: 'nowrap',
                  '&:hover': {
                    bgcolor: isUpcomingSoon ? '#EDE9FE' : '#D5F2E1',
                    borderColor: isUpcomingSoon ? '#C4B5FD' : '#97DEB3'
                  }
                }}
              >
                New Order
              </Button>

              <Tooltip title="Add New Reservation">
                <IconButton
                  size="small"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (onReserve) onReserve(table.id);
                  }}
                  sx={{
                    width: 28,
                    height: 28,
                    minWidth: 28,
                    minHeight: 28,
                    borderRadius: '10px',
                    bgcolor: '#F5F3FF',
                    border: '1.2px solid #DDD6FE',
                    color: '#7C3AED',
                    flexShrink: 0,
                    transition: 'all 0.18s ease',
                    '&:hover': { bgcolor: '#EDE9FE', borderColor: '#C4B5FD', color: '#6D28D9', transform: 'scale(1.05)' }
                  }}
                >
                  <EventSeatRoundedIcon sx={{ fontSize: 18 }} />
                </IconButton>
              </Tooltip>

              <IconButton
                size="small"
                onClick={handleOpen3DotMenu}
                sx={{
                  width: 28,
                  height: 28,
                  minWidth: 28,
                  minHeight: 28,
                  borderRadius: '10px',
                  border: '1.2px solid #E2E8F0',
                  bgcolor: '#FFFFFF',
                  color: '#64748B',
                  flexShrink: 0,
                  '&:hover': { bgcolor: '#F8FAFC', color: '#131E2C' }
                }}
              >
                <MoreHorizRoundedIcon sx={{ fontSize: 18 }} />
              </IconButton>
            </>
          ) : (
            /* Occupied & Bill Printed Standard Bottom Row */
            <>
              <Button
                variant="outlined"
                size="small"
                startIcon={ChefHatIcon}
                onClick={(e) => {
                  e.stopPropagation();
                  // A printed bill goes straight to Make Bill; a split bill is paid from the table.
                  if (isBillPrinted && !isSplitPrinted && onQuickPay) onQuickPay(table);
                  else onOpenTable(table.id);
                }}
                sx={{
                  flex: 1,
                  height: '28px',
                  minHeight: '28px',
                  maxHeight: '28px',
                  py: 0,
                  borderRadius: '10px',
                  bgcolor: '#FFF3EE',
                  borderColor: '#FFD5C8',
                  color: '#DE5A3D',
                  fontSize: '0.76rem',
                  fontWeight: 800,
                  textTransform: 'none',
                  whiteSpace: 'nowrap',
                  '&:hover': {
                    bgcolor: '#FFE4D6',
                    borderColor: '#FFBB99'
                  }
                }}
              >
                {isBillPrinted && !isSplitPrinted ? 'Settle Bill' : 'Table Ops'}
              </Button>

              {isBillPrinted ? (
                <IconButton
                  size="small"
                  onClick={(e) => {
                    e.stopPropagation();
                    // Split bill printed — open the table so staff use the split bill section, not direct payment
                    if (isSplitPrinted) { onOpenTable(table.id); return; }
                    if (onQuickPay) onQuickPay(table);
                    else onOpenTable(table.id);
                  }}
                  sx={{
                    width: 28,
                    height: 28,
                    minWidth: 28,
                    minHeight: 28,
                    borderRadius: '10px',
                    bgcolor: '#66C3A6',
                    color: '#FFFFFF',
                    flexShrink: 0,
                    '&:hover': { bgcolor: '#4FAC8E' }
                  }}
                >
                  <CreditCardRoundedIcon sx={{ fontSize: 17 }} />
                </IconButton>
              ) : (
                <IconButton
                  size="small"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (onQuickKot) onQuickKot(table.id);
                    else onOpenTable(table.id);
                  }}
                  sx={{
                    width: 28,
                    height: 28,
                    minWidth: 28,
                    minHeight: 28,
                    borderRadius: '10px',
                    bgcolor: '#DE5A3D',
                    color: '#FFFFFF',
                    flexShrink: 0,
                    '&:hover': { bgcolor: '#C84E34' }
                  }}
                >
                  <AddRoundedIcon sx={{ fontSize: 18 }} />
                </IconButton>
              )}

              <IconButton
                size="small"
                onClick={handleOpen3DotMenu}
                sx={{
                  width: 28,
                  height: 28,
                  minWidth: 28,
                  minHeight: 28,
                  borderRadius: '10px',
                  border: '1.2px solid #E2E8F0',
                  bgcolor: '#FFFFFF',
                  color: '#64748B',
                  flexShrink: 0,
                  '&:hover': { bgcolor: '#F8FAFC', color: '#131E2C' }
                }}
              >
                <MoreHorizRoundedIcon sx={{ fontSize: 18 }} />
              </IconButton>
            </>
          )}
        </Stack>
      </Box>

      {/* 🍽️ 1. Occupied Table Rich Live Summary Popover */}
      <Popover
        open={Boolean(summaryAnchorEl)}
        anchorEl={summaryAnchorEl}
        onClose={() => setSummaryAnchorEl(null)}
        anchorOrigin={{
          vertical: 'top',
          horizontal: 'center'
        }}
        transformOrigin={{
          vertical: 'bottom',
          horizontal: 'center'
        }}
        disableRestoreFocus
        sx={{ pointerEvents: 'none' }}
        TransitionProps={{
          timeout: { enter: 220, exit: 220 }
        }}
        PaperProps={{
          onMouseEnter: handlePopoverMouseEnter,
          onMouseLeave: handlePopoverMouseLeave,
          sx: {
            pointerEvents: 'auto',
            p: 1.5,
            borderRadius: '16px',
            bgcolor: '#FFFFFF',
            boxShadow: '0 16px 36px rgba(15, 23, 42, 0.16), 0 0 0 1px #FCD9CE',
            border: '1.2px solid #FCD9CE',
            width: 260,
            position: 'relative',
            overflow: 'visible',
            mb: 1.25,
            transition: 'all 0.22s cubic-bezier(0.34, 1.56, 0.64, 1)',
            // Bottom notch arrow pointing to parent row
            '&::after': {
              content: '""',
              position: 'absolute',
              bottom: -6,
              left: '50%',
              transform: 'translateX(-50%) rotate(45deg)',
              width: 11,
              height: 11,
              bgcolor: '#FFFFFF',
              borderRight: '1.2px solid #FCD9CE',
              borderBottom: '1.2px solid #FCD9CE'
            }
          }
        }}
      >
        {/* Header Row */}
        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.25 }}>
          <Stack direction="row" alignItems="center" spacing={0.9}>
            <Box
              sx={{
                width: 26,
                height: 26,
                borderRadius: '8px',
                bgcolor: '#FFF3EE',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0
              }}
            >
              {DinnerPlateIcon}
            </Box>
            <Typography sx={{ fontSize: '0.8rem', fontWeight: 900, color: '#131E2C', letterSpacing: '-0.01em' }}>
              Live Summary
            </Typography>
          </Stack>

          <Box
            sx={{
              px: 0.9,
              py: 0.2,
              borderRadius: '12px',
              bgcolor: '#FEF2F2',
              border: '1px solid #FECACA',
              color: '#DC2626',
              fontSize: '0.66rem',
              fontWeight: 900
            }}
          >
            Table {tableName}
          </Box>
        </Stack>

        {/* Key-Value Metrics Grid */}
        <Stack spacing={0.85}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Typography sx={{ fontSize: '0.72rem', color: '#64748B', fontWeight: 600 }}>Estimated Bill:</Typography>
            <Typography sx={{ fontSize: '0.84rem', fontWeight: 900, color: '#DE5A3D' }}>
              {formatCurrency(netPayable)}
            </Typography>
          </Stack>

          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Typography sx={{ fontSize: '0.72rem', color: '#64748B', fontWeight: 600 }}>Active KOTs:</Typography>
            <Box
              sx={{
                px: 0.75,
                py: 0.1,
                borderRadius: '4px',
                bgcolor: '#FAF5FF',
                border: '1px solid #E9D5FF',
                color: '#7E22CE',
                fontSize: '0.66rem',
                fontWeight: 900
              }}
            >
              {activeKotsCount} Running
            </Box>
          </Stack>

          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Typography sx={{ fontSize: '0.72rem', color: '#64748B', fontWeight: 600 }}>Active Items:</Typography>
            <Typography sx={{ fontSize: '0.74rem', fontWeight: 900, color: '#131E2C' }}>
              {activeItemsCount} Items
            </Typography>
          </Stack>

          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Typography sx={{ fontSize: '0.72rem', color: '#64748B', fontWeight: 600 }}>Seated Guests:</Typography>
            <Typography sx={{ fontSize: '0.74rem', fontWeight: 900, color: '#2563EB' }}>
              {seatedPax} Persons
            </Typography>
          </Stack>

          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Typography sx={{ fontSize: '0.72rem', color: '#64748B', fontWeight: 600 }}>Dining Duration:</Typography>
            <Box
              sx={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 0.35,
                px: 0.75,
                py: 0.1,
                borderRadius: '4px',
                bgcolor: '#FEF6E7',
                border: '1px solid #FBE3B5',
                color: '#B06000',
                fontSize: '0.66rem',
                fontWeight: 900
              }}
            >
              <AccessTimeRoundedIcon sx={{ fontSize: 10, color: '#B06000' }} />
              {formatElapsed(table.startedAt, currentTime)}
            </Box>
          </Stack>

          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Typography sx={{ fontSize: '0.72rem', color: '#64748B', fontWeight: 600 }}>Assigned Steward:</Typography>
            <Typography sx={{ fontSize: '0.74rem', fontWeight: 900, color: '#131E2C' }}>
              {assignedCaptain}
            </Typography>
          </Stack>
        </Stack>
      </Popover>

      {/* 📅 2. Reservation Details Tooltip Popover (Image 2 Match) */}
      <Popover
        open={Boolean(reservationAnchorEl)}
        anchorEl={reservationAnchorEl}
        onClose={() => setReservationAnchorEl(null)}
        anchorOrigin={{
          vertical: 'top',
          horizontal: 'center'
        }}
        transformOrigin={{
          vertical: 'bottom',
          horizontal: 'center'
        }}
        disableRestoreFocus
        sx={{ pointerEvents: 'none' }}
        TransitionProps={{
          timeout: { enter: 220, exit: 220 }
        }}
        PaperProps={{
          onMouseEnter: handleResPopoverMouseEnter,
          onMouseLeave: handleResPopoverMouseLeave,
          sx: {
            pointerEvents: 'auto',
            p: 1.5,
            borderRadius: '16px',
            bgcolor: '#FFFFFF',
            boxShadow: '0 16px 36px rgba(15, 23, 42, 0.16), 0 0 0 1px #E9D5FF',
            border: '1.2px solid #DDD6FE',
            width: 260,
            position: 'relative',
            overflow: 'visible',
            mb: 1.25,
            transition: 'all 0.22s cubic-bezier(0.34, 1.56, 0.64, 1)',
            // Bottom notch arrow pointing to parent row
            '&::after': {
              content: '""',
              position: 'absolute',
              bottom: -6,
              left: '50%',
              transform: 'translateX(-50%) rotate(45deg)',
              width: 11,
              height: 11,
              bgcolor: '#FFFFFF',
              borderRight: '1.2px solid #DDD6FE',
              borderBottom: '1.2px solid #DDD6FE'
            }
          }
        }}
      >
        {/* Header Row */}
        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: reservationsList.length > 1 ? 1 : 1.25 }}>
          <Stack direction="row" alignItems="center" spacing={0.9}>
            <Box
              sx={{
                width: 26,
                height: 26,
                borderRadius: '8px',
                bgcolor: '#FAF5FF',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0
              }}
            >
              {CalendarIcon}
            </Box>
            <Box>
              <Typography sx={{ fontSize: '0.8rem', fontWeight: 900, color: '#131E2C', letterSpacing: '-0.01em', lineHeight: 1.1 }}>
                Reservation
              </Typography>
              {reservationsList.length > 1 && (
                <Typography sx={{ fontSize: '0.64rem', color: '#7E22CE', fontWeight: 800 }}>
                  {reservationsList.length} slots today
                </Typography>
              )}
            </Box>
          </Stack>

          <Box
            sx={{
              px: 0.9,
              py: 0.2,
              borderRadius: '12px',
              bgcolor: '#FAF5FF',
              border: '1px solid #E9D5FF',
              color: '#7E22CE',
              fontSize: '0.66rem',
              fontWeight: 900
            }}
          >
            Table {tableName}
          </Box>
        </Stack>

        {/* Multi-Slot Sequence Timeline Switcher */}
        {reservationsList.length > 1 && (
          <Box
            sx={{
              display: 'flex',
              gap: 0.5,
              mb: 1.25,
              p: '3px',
              borderRadius: '8px',
              bgcolor: '#F8FAFC',
              border: '1px solid #E2E8F0',
              overflowX: 'auto'
            }}
          >
            {reservationsList.map((res, idx) => {
              const isSlotActive = selectedResIndex === idx;
              const slotTime = res.time || `Slot ${idx + 1}`;
              return (
                <Box
                  key={idx}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedResIndex(idx);
                  }}
                  sx={{
                    flex: 1,
                    py: 0.4,
                    px: 0.75,
                    borderRadius: '6px',
                    textAlign: 'center',
                    cursor: 'pointer',
                    bgcolor: isSlotActive ? '#7C3AED' : 'transparent',
                    color: isSlotActive ? '#FFFFFF' : '#64748B',
                    fontSize: '0.66rem',
                    fontWeight: 800,
                    whiteSpace: 'nowrap',
                    transition: 'all 0.15s ease',
                    '&:hover': {
                      bgcolor: isSlotActive ? '#6D28D9' : '#EDE9FE',
                      color: isSlotActive ? '#FFFFFF' : '#7C3AED'
                    }
                  }}
                >
                  {slotTime}
                </Box>
              );
            })}
          </Box>
        )}

        {/* Key-Value Metrics Grid */}
        <Stack spacing={0.85}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Typography sx={{ fontSize: '0.72rem', color: '#64748B', fontWeight: 700 }}>Guest Name:</Typography>
            <Typography sx={{ fontSize: '0.76rem', fontWeight: 900, color: '#131E2C' }}>
              {currentGuestName}
            </Typography>
          </Stack>

          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Typography sx={{ fontSize: '0.72rem', color: '#64748B', fontWeight: 700 }}>Phone Number:</Typography>
            <Typography sx={{ fontSize: '0.76rem', fontWeight: 900, color: '#DB2777', display: 'flex', alignItems: 'center', gap: 0.4 }}>
              <span>📞</span> {currentGuestPhone}
            </Typography>
          </Stack>

          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Typography sx={{ fontSize: '0.72rem', color: '#64748B', fontWeight: 700 }}>Guests / Pax:</Typography>
            <Typography sx={{ fontSize: '0.76rem', fontWeight: 900, color: '#7E22CE' }}>
              {currentPax} Guests
            </Typography>
          </Stack>

          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Typography sx={{ fontSize: '0.72rem', color: '#64748B', fontWeight: 700 }}>Booking Slot:</Typography>
            <Typography sx={{ fontSize: '0.76rem', fontWeight: 900, color: '#92400E', display: 'flex', alignItems: 'center', gap: 0.4 }}>
              <span>⏰</span> {currentTimeSlot}
            </Typography>
          </Stack>

          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Typography sx={{ fontSize: '0.72rem', color: '#64748B', fontWeight: 700 }}>Countdown:</Typography>
            <Box
              sx={{
                px: 0.8,
                py: 0.15,
                borderRadius: '4px',
                bgcolor: '#ECFDF5',
                border: '1px solid #A7F3D0',
                color: '#047857',
                fontSize: '0.66rem',
                fontWeight: 900
              }}
            >
              {currentCountdown}
            </Box>
          </Stack>

          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Typography sx={{ fontSize: '0.72rem', color: '#64748B', fontWeight: 700 }}>Advance Paid:</Typography>
            <Box
              sx={{
                px: 0.9,
                py: 0.2,
                borderRadius: '6px',
                bgcolor: '#EBF7EE',
                border: '1px solid #C4EBD0',
                color: '#0F9D58',
                fontSize: '0.74rem',
                fontWeight: 900
              }}
            >
              ₹{currentAdvance}
            </Box>
          </Stack>

          {/* Notes Quote Box */}
          <Box
            sx={{
              mt: 0.35,
              p: 0.9,
              borderRadius: '8px',
              bgcolor: '#FAF8F5',
              border: '1px solid #F3ECE7',
              color: '#78716C',
              fontSize: '0.68rem',
              fontStyle: 'italic',
              fontWeight: 600
            }}
          >
            "{currentNotes}"
          </Box>
        </Stack>
      </Popover>

      {/* 3-Dot Dropdown Menu */}
      <Menu
        anchorEl={menuAnchorEl}
        open={Boolean(menuAnchorEl)}
        onClose={handleClose3DotMenu}
        PaperProps={{
          sx: {
            borderRadius: '14px',
            boxShadow: '0 12px 32px rgba(15, 23, 42, 0.12)',
            border: '1px solid #E2E8F0',
            minWidth: 170,
            py: 0.5
          }
        }}
      >
        {showReserveAction && (
          <MenuItem
            onClick={() => {
              handleClose3DotMenu();
              onReserve(table.id);
            }}
            sx={{ py: 1, fontSize: '0.78rem', fontWeight: 600 }}
          >
            <ListItemIcon sx={{ minWidth: 28, color: '#7E22CE' }}>
              {isReserved ? <VisibilityRoundedIcon sx={{ fontSize: 18 }} /> : <EventSeatRoundedIcon sx={{ fontSize: 18 }} />}
            </ListItemIcon>
            <ListItemText primaryTypographyProps={{ fontSize: '0.78rem', fontWeight: 700 }}>
              {isReserved ? 'Reservation' : 'Reserve Table'}
            </ListItemText>
          </MenuItem>
        )}

        {isCleaning && onMarkAvailable && (
          <MenuItem
            onClick={() => {
              handleClose3DotMenu();
              onMarkAvailable(table.id);
            }}
            sx={{ py: 1, fontSize: '0.78rem', fontWeight: 600 }}
          >
            <ListItemIcon sx={{ minWidth: 28, color: '#059669' }}>
              <CheckRoundedIcon sx={{ fontSize: 18 }} />
            </ListItemIcon>
            <ListItemText primaryTypographyProps={{ fontSize: '0.78rem', fontWeight: 700 }}>
              Mark Available
            </ListItemText>
          </MenuItem>
        )}

        {showEditAction && onEditTable && (
          <MenuItem
            onClick={() => {
              handleClose3DotMenu();
              onEditTable(table);
            }}
            sx={{ py: 1, fontSize: '0.78rem', fontWeight: 600 }}
          >
            <ListItemIcon sx={{ minWidth: 28, color: '#2563EB' }}>
              <EditRoundedIcon sx={{ fontSize: 18 }} />
            </ListItemIcon>
            <ListItemText primaryTypographyProps={{ fontSize: '0.78rem', fontWeight: 700 }}>
              Edit Table
            </ListItemText>
          </MenuItem>
        )}

        {showDeleteAction && onDeleteTable && (
          <MenuItem
            onClick={() => {
              handleClose3DotMenu();
              onDeleteTable(table);
            }}
            sx={{ py: 1, fontSize: '0.78rem', fontWeight: 600, color: '#DC2626' }}
          >
            <ListItemIcon sx={{ minWidth: 28, color: '#DC2626' }}>
              <DeleteOutlineRoundedIcon sx={{ fontSize: 18 }} />
            </ListItemIcon>
            <ListItemText primaryTypographyProps={{ fontSize: '0.78rem', fontWeight: 700, color: '#DC2626' }}>
              Delete Table
            </ListItemText>
          </MenuItem>
        )}

        {showClearBillPrintedAction && table.billPrinted && (
          <MenuItem
            onClick={() => {
              handleClose3DotMenu();
              if (onClearBillPrinted) onClearBillPrinted(table.id);
            }}
            sx={{ py: 1, fontSize: '0.78rem', fontWeight: 600, color: '#B45309' }}
          >
            <ListItemIcon sx={{ minWidth: 28, color: '#B45309' }}>
              <ReplayRoundedIcon sx={{ fontSize: 18 }} />
            </ListItemIcon>
            <ListItemText primaryTypographyProps={{ fontSize: '0.78rem', fontWeight: 700, color: '#B45309' }}>
              Undo Bill Printed
            </ListItemText>
          </MenuItem>
        )}
      </Menu>
    </>
  );
}

// `orders` gets a new array on most renders, so compare what is in it.
function sameCardProps(previous, next) {
  return Object.keys({ ...previous, ...next }).every((key) =>
    key === 'orders'
      ? previous.orders?.length === next.orders?.length && (next.orders || []).every((order, index) => order === previous.orders[index])
      : Object.is(previous[key], next[key])
  );
}

export default React.memo(TableCard, sameCardProps);

TableCard.propTypes = {
  currentTime: PropTypes.oneOfType([PropTypes.number, PropTypes.string]).isRequired,
  isActive: PropTypes.bool,
  onOpenTable: PropTypes.func.isRequired,
  onReserve: PropTypes.func.isRequired,
  onMarkAvailable: PropTypes.func,
  onDeleteTable: PropTypes.func,
  onEditTable: PropTypes.func,
  onClearBillPrinted: PropTypes.func,
  onQuickKot: PropTypes.func,
  onQuickPay: PropTypes.func,
  showDeleteAction: PropTypes.bool,
  showEditAction: PropTypes.bool,
  showReserveAction: PropTypes.bool,
  showClearBillPrintedAction: PropTypes.bool,
  table: PropTypes.object.isRequired
};
