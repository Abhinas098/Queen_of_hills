import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import Collapse from '@mui/material/Collapse';
import WhatshotRoundedIcon from '@mui/icons-material/WhatshotRounded';

import { shallowEqual } from 'react-redux';
import { useDispatch, useSelector } from 'store';
import { fetchRestaurantData, syncRestaurantKitchenTicket, updateRestaurantOrder } from '../../store/slices/restaurant';
import useAuth from '../../hooks/useAuth';
import useLiveRestaurantUpdates from '../../hooks/useLiveRestaurantUpdates';
import { normalizeRole } from '../../utils/accessControl';
import { comboPartsOf } from './tables/comboKot';
import { barItemTest, withoutBarItems } from './kitchen/barItems';
import { useGetMenuMaster } from '../../api/menu';

import KitchenHeader from './kitchen/KitchenHeader';
import KitchenToolbar from './kitchen/KitchenToolbar';
import CookingStationCard from './kitchen/CookingStationCard';
import EditTicketDialog from './kitchen/EditTicketDialog';
import FloatingKdsFilterBadge from './kitchen/FloatingKdsFilterBadge';

// Exact sample cards matching the screenshot when backend tickets are empty
const INITIAL_MOCK_TICKETS = [
  {
    id: 't-1',
    tableCode: 'T1',
    tableName: 'T1',
    ticketNo: 'IN1/0001',
    displayTicketNo: 'IN1/0001',
    area: 'INDOOR',
    orderType: 'dine-in',
    status: 'cooking',
    sentAt: new Date(Date.now() - 8 * 60 * 1000 - 48 * 1000).toISOString(),
    items: [{ id: 'i-1', name: 'Pestry', quantity: 1, prepTime: '20m', done: false }]
  },
  {
    id: 't-2',
    tableCode: 'GA 2',
    tableName: 'GA 2',
    ticketNo: 'GA2/0003',
    displayTicketNo: 'GA2/0003',
    area: 'GARDEN',
    orderType: 'dine-in',
    status: 'cooking',
    sentAt: new Date(Date.now() - 354 * 60 * 1000 - 35 * 1000).toISOString(),
    items: [{ id: 'i-2', name: 'pestry (staff)', quantity: 1, prepTime: '20m', done: false }]
  },
  {
    id: 't-3',
    tableCode: 'GA 2',
    tableName: 'GA 2',
    ticketNo: 'GA2/0002',
    displayTicketNo: 'GA2/0002',
    area: 'GARDEN',
    orderType: 'dine-in',
    status: 'cooking',
    sentAt: new Date(Date.now() - 378 * 60 * 1000 - 28 * 1000).toISOString(),
    items: [{ id: 'i-3', name: 'tea', quantity: 1, prepTime: '5m', done: false }]
  },
  {
    id: 't-4',
    tableCode: 'GA 2',
    tableName: 'GA 2',
    ticketNo: 'GA2/0001',
    displayTicketNo: 'GA2/0001',
    area: 'GARDEN',
    orderType: 'dine-in',
    status: 'cooking',
    sentAt: new Date(Date.now() - 379 * 60 * 1000 - 13 * 1000).toISOString(),
    items: [{ id: 'i-4', name: 'tea', quantity: 1, prepTime: '5m', done: false }]
  },
  {
    id: 't-5',
    tableCode: 'OU 1',
    tableName: 'OU 1',
    ticketNo: 'OU1/0001',
    displayTicketNo: 'OU1/0001',
    area: 'OUTDOOR',
    orderType: 'dine-in',
    status: 'cooking',
    sentAt: new Date(Date.now() - 968 * 60 * 1000 - 50 * 1000).toISOString(),
    items: [{ id: 'i-5', name: 'Choco chips bisc...', quantity: 1, prepTime: '15m', done: false }]
  },
  {
    id: 't-6',
    tableCode: 'CA 1',
    tableName: 'CA 1',
    ticketNo: 'CA1/0001',
    displayTicketNo: 'CA1/0001',
    area: 'CAFE',
    orderType: 'dine-in',
    status: 'cooking',
    sentAt: new Date(Date.now() - 3259 * 60 * 1000 - 58 * 1000).toISOString(),
    items: [{ id: 'i-6', name: 'Pestry', quantity: 1, prepTime: '20m', done: false }]
  },
  {
    id: 't-7',
    tableCode: 'GA 1',
    tableName: 'GA 1',
    ticketNo: 'OU/0001',
    displayTicketNo: 'OU/0001',
    area: 'GARDEN',
    orderType: 'dine-in',
    status: 'cooking',
    sentAt: new Date(Date.now() - 5716 * 60 * 1000 - 35 * 1000).toISOString(),
    items: [
      { id: 'i-7', name: 'Pestry', quantity: 1, prepTime: '20m', done: false },
      { id: 'i-8', name: 'Choco chips bisc...', quantity: 1, prepTime: '15m', done: false }
    ]
  },
  {
    id: 't-8',
    tableCode: 'DE 1',
    tableName: 'DE 1',
    ticketNo: 'DE1/0001',
    displayTicketNo: 'DE1/0001',
    area: 'DEMO',
    orderType: 'dine-in',
    status: 'cooking',
    sentAt: new Date(Date.now() - 7122 * 60 * 1000 - 33 * 1000).toISOString(),
    items: [
      { id: 'i-9', name: 'Pestry', quantity: 1, prepTime: '20m', done: false },
      { id: 'i-10', name: 'Choco chips bisc...', quantity: 1, prepTime: '15m', done: false }
    ]
  },
  {
    id: 't-9',
    tableCode: 'OU 2',
    tableName: 'OU 2',
    ticketNo: 'OU2/0001',
    displayTicketNo: 'OU2/0001',
    area: 'OUTDOOR',
    orderType: 'dine-in',
    status: 'cooking',
    sentAt: new Date(Date.now() - 7148 * 60 * 1000 - 28 * 1000).toISOString(),
    items: [{ id: 'i-11', name: 'Pestry', quantity: 1, prepTime: '20m', done: false }]
  }
];

// Helper to normalize display ticket numbers
function isTableSequenceTicketNo(value) {
  return /^[A-Z0-9]+\/\d{4}$/i.test(String(value || '').trim());
}

function resolveTicketDisplayNo(ticket, allTickets = []) {
  const rawTicketNo = String(ticket?.ticketNo || '').trim();
  if (isTableSequenceTicketNo(rawTicketNo)) return rawTicketNo.toUpperCase();

  const tableCode =
    String(ticket?.tableCode || ticket?.tableName || ticket?.tableId || 'POS')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '') || 'POS';

  const sameTableTickets = [...(allTickets || [])]
    .filter((entry) => {
      const entryTableCode = String(entry?.tableCode || entry?.tableName || entry?.tableId || '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '');
      return entryTableCode === tableCode;
    })
    .sort((left, right) => {
      const leftTime = new Date(left?.sentAt || left?.createdAt || 0).getTime();
      const rightTime = new Date(right?.sentAt || right?.createdAt || 0).getTime();
      return leftTime - rightTime;
    });

  const sequence = Math.max(
    1,
    sameTableTickets.findIndex((entry) => String(entry?.id || entry?._id || '') === String(ticket?.id || ticket?._id || '')) + 1
  );

  return `${tableCode}/${String(sequence).padStart(4, '0')}`;
}

// A served ticket stays on screen this long, then leaves the KDS (nothing is deleted).
const SERVED_VISIBLE_MS = 10 * 1000;

function normalizeTickets(tickets) {
  if (!tickets || tickets.length === 0) return INITIAL_MOCK_TICKETS;
  return tickets.map((ticket) => ({
    ...ticket,
    displayTicketNo: resolveTicketDisplayNo(ticket, tickets),
    items: (ticket.items || []).map((item, index) => ({
      ...item,
      id: item.id || `${ticket.id}-${item.itemId}-${index}`,
      done: Boolean(item.done),
      cancelled: Boolean(item.cancelled),
      quantity: Number(item.quantity) || 1
    }))
  }));
}

export default function Kitchen() {
  const dispatch = useDispatch();
  const { rawTickets, menuCatalog, orders } = useSelector(
    ({ restaurant: r }) => ({ rawTickets: r.kitchenTickets, menuCatalog: r.menuItems, orders: r.orders }),
    shallowEqual
  );
  const { menuMaster } = useGetMenuMaster();
  const { printConfig, user } = useAuth();
  // A waiter only serves: the chef marks dishes ready (also enforced by the kitchen API).
  const isWaiter = normalizeRole(user?.role) === 'waiter';
  // A chef cooks and marks ready, but does not serve.
  const isChef = normalizeRole(user?.role) === 'chef';
  // What is inside each combo, by menu item id, for the ticket cards.
  const comboTexts = printConfig?.comboEnabled
    ? Object.fromEntries(
        (menuCatalog || [])
          .filter((item) => item.isCombo)
          .map((item) => [
            String(item.id),
            comboPartsOf(item.id, menuCatalog)
              .map((part) => `${part.quantity} x ${part.name}`)
              .join(', ')
          ])
      )
    : {};
  const isSidebarOpen = menuMaster?.isDashboardDrawerOpened;

  const [localTickets, setLocalTickets] = useState(INITIAL_MOCK_TICKETS);
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'cooking' | 'ready' | 'served'
  const [selectedZone, setSelectedZone] = useState('all'); // 'all' | 'indoor' | 'garden' | 'outdoor' | etc.
  const [editingTicket, setEditingTicket] = useState(null);

  // Header collapse & highlight states
  const [isHeaderCollapsed, setIsHeaderCollapsed] = useState(false);
  const [isHeaderHighlighted, setIsHeaderHighlighted] = useState(false);

  useEffect(() => {
    dispatch(fetchRestaurantData());
  }, [dispatch]);

  useLiveRestaurantUpdates();

  // Sync Redux tickets into local state if available. Once real tickets have been shown, an empty
  // list is real too: the last one was cleared on another device.
  const hadTicketsRef = useRef(false);
  useEffect(() => {
    if (!rawTickets || (!rawTickets.length && !hadTicketsRef.current)) return;
    hadTicketsRef.current = true;
    setLocalTickets(normalizeTickets(rawTickets));
  }, [rawTickets]);

  // Auto-collapse header ONLY when scrolling down; do NOT auto-expand on scroll up
  useEffect(() => {
    const handleScroll = () => {
      if (window.scrollY > 60 && !isHeaderCollapsed) {
        setIsHeaderCollapsed(true);
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [isHeaderCollapsed]);

  // When a ticket was served on this screen; preferred over the server time so that a wrong PC
  // clock cannot shorten the wait.
  const servedHereRef = useRef({});
  const [now, setNow] = useState(() => Date.now());
  const servedTimeOf = (t) => servedHereRef.current[t.id] || new Date(t.completedAt || 0).getTime();
  const isGone = (t) => t.status === 'served' && now - servedTimeOf(t) >= SERVED_VISIBLE_MS;
  const waitingToLeave = localTickets.some((t) => t.status === 'served' && !isGone(t));
  useEffect(() => {
    if (!waitingToLeave) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [waitingToLeave]);

  // What the screen shows. localTickets keeps every item.
  const hideBarItems = Boolean(printConfig?.barItemsHiddenFromKdsEnabled);
  const botEnabled = Boolean(printConfig?.botEnabled);
  const shownTickets = useMemo(() => {
    // Separate BOT: drinks are the bar's work (BOT Register), so the kitchen screen leaves them out.
    const food = botEnabled ? withoutBarItems(localTickets, (item) => item.bot) : localTickets;
    return hideBarItems ? withoutBarItems(food, barItemTest(menuCatalog || [], orders || [])) : food;
  }, [botEnabled, hideBarItems, localTickets, menuCatalog, orders]);
  const tickets = shownTickets.filter((t) => !isGone(t));

  // Dynamic zones derived from tickets
  const dynamicZones = ['indoor', 'Garden', 'outdoor', 'cafe', 'demo'];

  // Counts
  const cookingCount = useMemo(() => tickets.filter((t) => t.status === 'cooking' || !t.status).length, [tickets]);
  const readyCount = useMemo(() => tickets.filter((t) => t.status === 'ready').length, [tickets]);
  const servedCount = useMemo(() => tickets.filter((t) => t.status === 'served').length, [tickets]);
  const totalCount = tickets.length;

  // Filtered tickets
  const filteredTickets = useMemo(() => {
    return tickets.filter((ticket) => {
      // Filter by status
      if (statusFilter !== 'all') {
        const ticketStatus = ticket.status || 'cooking';
        if (ticketStatus !== statusFilter) return false;
      }
      // Filter by zone
      if (selectedZone !== 'all') {
        const zone = (ticket.area || ticket.tableArea || ticket.tableName || '').toLowerCase();
        if (!zone.includes(selectedZone.toLowerCase())) return false;
      }
      return true;
    });
  }, [tickets, statusFilter, selectedZone]);

  // Opened from a "New KOT" notification: clear the filters, scroll to that ticket and outline it.
  const location = useLocation();
  const focusTicketId = location.state?.notification?.type === 'kds' ? String(location.state.notification.data?.ticketId || '') : '';
  const [highlightId, setHighlightId] = useState('');
  const focusedKey = useRef('');
  useEffect(() => {
    if (!focusTicketId) return;
    setStatusFilter('all');
    setSelectedZone('all');
  }, [focusTicketId, location.key]);
  useEffect(() => {
    if (!focusTicketId || focusedKey.current === location.key) return;
    const card = document.querySelector(`[data-ticket-id="${CSS.escape(focusTicketId)}"]`);
    if (!card) return; // not loaded yet, or already served
    focusedKey.current = location.key;
    setHighlightId(focusTicketId);
    card.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
  useEffect(() => {
    if (!highlightId) return undefined;
    const timer = setTimeout(() => setHighlightId(''), 5000);
    return () => clearTimeout(timer);
  }, [highlightId]);

  // Handlers
  const handleToggleHeaderCollapse = () => {
    if (isHeaderCollapsed) {
      // Expanding header
      setIsHeaderCollapsed(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      setIsHeaderHighlighted(true);
      setTimeout(() => setIsHeaderHighlighted(false), 1600);
    } else {
      // Collapsing header
      setIsHeaderCollapsed(true);
    }
  };

  const handleStatusChange = (ticketId, newStatus) => {
    if (isChef && newStatus === 'served') return;
    if (isWaiter && !(newStatus === 'served' && tickets.find((t) => t.id === ticketId)?.status === 'ready')) return;
    if (newStatus === 'served') {
      servedHereRef.current[ticketId] = Date.now();
      setNow(Date.now());
    } else delete servedHereRef.current[ticketId];
    setLocalTickets((prev) => prev.map((t) => (t.id === ticketId ? { ...t, status: newStatus } : t)));

    // Also dispatch to Redux if ticket is backed by server
    const ticket = (rawTickets || []).find((entry) => entry.id === ticketId);
    if (ticket) {
      const order = (orders || []).find((entry) => entry.id === (ticket?.order?._id || ticket?.order) || entry.tableId === ticket?.tableId);
      if (order) {
        dispatch(
          syncRestaurantKitchenTicket({
            order,
            status: newStatus,
            items: order.items,
            table: ticket.table,
            orderType: ticket.orderType,
            ticketId
          })
        );
      }
    }
  };

  const handleDismiss = (ticketId) => {
    setLocalTickets((prev) => prev.filter((t) => t.id !== ticketId));

    const ticket = (rawTickets || []).find((entry) => entry.id === ticketId);
    if (ticket) {
      const order = (orders || []).find((entry) => entry.id === (ticket?.order?._id || ticket?.order) || entry.tableId === ticket?.tableId);
      if (order) {
        dispatch(
          syncRestaurantKitchenTicket({
            order,
            status: 'pending',
            items: order.items,
            table: ticket.table,
            orderType: ticket.orderType,
            ticketId
          })
        );
      }
    }
  };

  const handleToggleItemDone = (ticketId, itemId) => {
    setLocalTickets((prev) =>
      prev.map((t) => {
        if (t.id !== ticketId) return t;
        return {
          ...t,
          items: t.items.map((i) => (i.id === itemId ? { ...i, done: !i.done } : i))
        };
      })
    );
  };

  const handleMarkAllReady = () => {
    setLocalTickets((prev) => prev.map((t) => (t.status === 'cooking' || !t.status ? { ...t, status: 'ready' } : t)));
  };

  const handleEditSave = (ticketId, nextItems) => {
    if (!ticketId) {
      setEditingTicket(null);
      return;
    }

    // The edit dialog only has the items on screen; hidden ones stay on the ticket.
    const shown = new Set((tickets.find((t) => t.id === ticketId)?.items || []).map((i) => i.id));
    const hidden = (localTickets.find((t) => t.id === ticketId)?.items || []).filter((i) => !shown.has(i.id));

    if (nextItems.length === 0 && hidden.length === 0) {
      handleDismiss(ticketId);
      setEditingTicket(null);
      return;
    }

    setLocalTickets((prev) => prev.map((t) => (t.id === ticketId ? { ...t, items: [...nextItems, ...hidden] } : t)));
    setEditingTicket(null);
  };

  return (
    <Box
      sx={{
        width: '100%',
        position: 'relative'
      }}
    >
      {/* Floating KDS Filter Badge pinned to top-[82px] right-0 */}
      <FloatingKdsFilterBadge
        isHeaderCollapsed={isHeaderCollapsed}
        onToggleCollapse={handleToggleHeaderCollapse}
        statusFilter={statusFilter}
        onStatusFilterChange={setStatusFilter}
        cookingCount={cookingCount}
        readyCount={readyCount}
        servedCount={servedCount}
        totalCount={totalCount}
      />

      {/* 1 & 2. Collapsible Header & Toolbar with Smooth Animation */}
      <Collapse in={!isHeaderCollapsed} timeout={450} easing="cubic-bezier(0.4, 0, 0.2, 1)">
        <Box
          sx={{
            width: '100%',
            mb: 2.5,
            bgcolor: '#FFFFFF',
            borderRadius: '20px',
            p: { xs: 2, sm: 2.5 },
            border: '1px solid #F1ECE8',
            boxShadow: '0 2px 12px rgba(19, 30, 44, 0.03)',
            opacity: isHeaderCollapsed ? 0 : 1,
            transform: isHeaderCollapsed ? 'translateY(-10px)' : 'translateY(0)',
            transition: 'opacity 0.35s ease, transform 0.35s cubic-bezier(0.4, 0, 0.2, 1), box-shadow 0.4s ease',
            ...(isHeaderHighlighted && {
              boxShadow: '0 0 0 1.5px #FFD5C8, 0 4px 14px rgba(255, 87, 34, 0.08)'
            })
          }}
        >
          <KitchenHeader
            statusFilter={statusFilter}
            onStatusFilterChange={setStatusFilter}
            cookingCount={cookingCount}
            readyCount={readyCount}
            servedCount={servedCount}
            totalCount={totalCount}
          />

          <KitchenToolbar
            zones={dynamicZones}
            selectedZone={selectedZone}
            onZoneChange={setSelectedZone}
            cookingCount={cookingCount}
            onMarkAllReady={isWaiter ? undefined : handleMarkAllReady}
          />
        </Box>
      </Collapse>

      {/* 3. Ticket Cards Grid — Dynamic 5/6 columns layout */}
      {filteredTickets.length === 0 ? (
        <Box
          sx={{
            py: 10,
            px: 3,
            textAlign: 'center',
            borderRadius: '20px',
            border: '2px dashed #E2E8F0',
            bgcolor: '#FFFFFF',
            mt: 2
          }}
        >
          <WhatshotRoundedIcon sx={{ fontSize: 54, color: '#CBD5E1', mb: 1.5 }} />
          <Typography variant="h4" sx={{ fontWeight: 800, color: '#475569' }}>
            No tickets found in this view
          </Typography>
          <Typography variant="body2" sx={{ color: '#94A3B8', mt: 0.5 }}>
            Select another zone or status filter to view orders.
          </Typography>
        </Box>
      ) : (
        <Box
          sx={{
            bgcolor: '#FFFFFF',
            borderRadius: '20px',
            p: { xs: 2, sm: 2.5 },
            border: '1px solid #F1ECE8',
            boxShadow: '0 2px 12px rgba(19, 30, 44, 0.03)',
            pt: isHeaderCollapsed ? { xs: 2, sm: 2.5 } : undefined,
            transition: 'padding-top 0.3s cubic-bezier(0.4, 0, 0.2, 1)'
          }}
        >
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: {
                xs: 'repeat(1, minmax(0, 1fr))',
                sm: 'repeat(auto-fill, minmax(230px, 1fr))',
                md: 'repeat(auto-fill, minmax(240px, 1fr))'
              },
              '@media (min-width: 480px)': {
                gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))'
              },
              gap: 1.75,
              alignItems: 'stretch'
            }}
          >
            {filteredTickets.map((ticket) => (
              <Box
                key={ticket.id}
                data-ticket-id={String(ticket.id)}
                sx={{
                  display: 'grid',
                  borderRadius: '16px',
                  boxShadow: highlightId === String(ticket.id) ? '0 0 0 3px #7C3AED' : 'none',
                  transition: 'box-shadow 0.3s ease'
                }}
              >
                <CookingStationCard
                  ticket={ticket}
                  onStatusChange={handleStatusChange}
                  onDismiss={handleDismiss}
                  onToggleItemDone={handleToggleItemDone}
                  onEditTicket={isWaiter ? undefined : () => setEditingTicket(ticket)}
                  serveOnly={isWaiter}
                  noServe={isChef}
                  leavesAt={ticket.status === 'served' ? servedTimeOf(ticket) + SERVED_VISIBLE_MS : 0}
                  visibleMs={SERVED_VISIBLE_MS}
                  comboTexts={comboTexts}
                />
              </Box>
            ))}
          </Box>
        </Box>
      )}

      {/* 4. Edit Ticket Modal Dialog */}
      <EditTicketDialog
        open={Boolean(editingTicket)}
        ticket={editingTicket}
        menuCatalog={menuCatalog}
        onClose={() => setEditingTicket(null)}
        onSave={handleEditSave}
      />
    </Box>
  );
}
