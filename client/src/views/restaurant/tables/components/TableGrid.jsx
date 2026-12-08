import React from 'react';
import PropTypes from 'prop-types';
import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import Typography from '@mui/material/Typography';
import TableRestaurantRoundedIcon from '@mui/icons-material/TableRestaurantRounded';
import TableCard from './TableCard';

const NO_ORDERS = [];
// Enough to fill the first screen. The rest follow right after it is painted.
const FIRST_CARDS = 32;
const CARD_HANDLERS = ['onOpenTable', 'onReserve', 'onMarkAvailable', 'onDeleteTable', 'onEditTable', 'onClearBillPrinted', 'onQuickKot', 'onQuickPay'];

function TableGrid({
  currentTime,
  onOpenTable,
  onReserve,
  selectedTableId,
  tables = [],
  isLoading = false,
  tableOrders = {},
  confirmedTableOrders = {},
  onDeleteTable,
  onEditTable,
  onMarkAvailable,
  onClearBillPrinted,
  onQuickKot,
  onQuickPay,
  showDeleteAction = false,
  showEditAction = false,
  showReserveAction = true,
  showClearBillPrintedAction = false,
  isSidebarOpen = false,
  zoom = 100
}) {
  // The parent passes new handler functions on every render. These keep one identity, so the
  // memoised cards can skip rendering, and still call the latest handler.
  const latestHandlers = React.useRef({});
  React.useLayoutEffect(() => {
    latestHandlers.current = { onOpenTable, onReserve, onMarkAvailable, onDeleteTable, onEditTable, onClearBillPrinted, onQuickKot, onQuickPay };
  });
  const [stable] = React.useState(() =>
    Object.fromEntries(CARD_HANDLERS.map((name) => [name, (...args) => latestHandlers.current[name]?.(...args)]))
  );

  // A large floor is dozens of cards. Drawing them all before the first paint froze the screen on a
  // slow device, so the first screenful goes up at once and the rest in an interruptible update.
  const [allCards, setAllCards] = React.useState(false);
  const pending = !allCards && tables.length > FIRST_CARDS;
  React.useEffect(() => {
    if (!pending) return undefined;
    const timer = window.setTimeout(() => React.startTransition(() => setAllCards(true)), 50);
    return () => window.clearTimeout(timer);
  }, [pending]);
  const shownTables = pending ? tables.slice(0, FIRST_CARDS) : tables;

  if (!tables || tables.length === 0) {
    // isLoading guard (2026-09-16 fix) — without this, the very first render after navigating to
    // the Tables screen (before fetchRestaurantData resolves) showed this "No tables found"
    // empty-state instead of a loading indicator, since `tables` is genuinely [] while the fetch
    // is still in flight. That looked identical to an actually-empty zone and was mistaken for a
    // bug where tables "sometimes don't show up."
    if (isLoading) {
      return (
        <Box
          sx={{
            py: 8,
            px: 3,
            textAlign: 'center',
            borderRadius: '20px',
            border: '2px dashed #E2E8F0',
            bgcolor: '#FFFFFF',
            mt: 2
          }}
        >
          <CircularProgress size={36} sx={{ color: '#CBD5E1', mb: 1.5 }} />
          <Typography variant="body1" sx={{ fontWeight: 700, color: '#475569' }}>
            Loading tables…
          </Typography>
        </Box>
      );
    }

    return (
      <Box
        sx={{
          py: 8,
          px: 3,
          textAlign: 'center',
          borderRadius: '20px',
          border: '2px dashed #E2E8F0',
          bgcolor: '#FFFFFF',
          mt: 2
        }}
      >
        <TableRestaurantRoundedIcon sx={{ fontSize: 52, color: '#CBD5E1', mb: 1.5 }} />
        <Typography variant="h4" sx={{ fontWeight: 800, color: '#475569' }}>
          No tables found in this section
        </Typography>
        <Typography variant="body2" sx={{ color: '#94A3B8', mt: 0.5 }}>
          Try selecting another zone, changing the floor view, or creating a new table.
        </Typography>
      </Box>
    );
  }

  return (
    <Box
      sx={{
        bgcolor: '#FFFFFF',
        borderRadius: '20px',
        p: { xs: 1.5, sm: 2 },
        border: '1px solid #F1ECE8',
        boxShadow: '0 2px 12px rgba(19, 30, 44, 0.03)'
      }}
    >
      <Box
        sx={{
          zoom: zoom / 100,
          display: 'grid',
          gridTemplateColumns: {
            xs: 'repeat(auto-fill, minmax(200px, 1fr))',
            sm: 'repeat(auto-fill, minmax(220px, 1fr))',
            md: 'repeat(auto-fill, minmax(230px, 1fr))'
          },
          gap: { xs: 1.25, sm: 1.5, md: 1.75 },
          alignItems: 'stretch'
        }}
      >
        {shownTables.map((table) => {
          const currentTableOrders = confirmedTableOrders[table.id] || tableOrders[table.id] || NO_ORDERS;
          return (
            <TableCard
              key={table.id}
              table={table}
              orders={currentTableOrders}
              // Only these two states show a time; 0 lets the other cards skip the clock tick.
              currentTime={table.status === 'Occupied' || table.status === 'Reserved' ? currentTime : 0}
              isActive={table.id === selectedTableId}
              onOpenTable={onOpenTable ? stable.onOpenTable : undefined}
              onReserve={onReserve ? stable.onReserve : undefined}
              onMarkAvailable={onMarkAvailable ? stable.onMarkAvailable : undefined}
              onDeleteTable={onDeleteTable ? stable.onDeleteTable : undefined}
              onEditTable={onEditTable ? stable.onEditTable : undefined}
              onClearBillPrinted={onClearBillPrinted ? stable.onClearBillPrinted : undefined}
              onQuickKot={onQuickKot ? stable.onQuickKot : undefined}
              onQuickPay={onQuickPay ? stable.onQuickPay : undefined}
              showDeleteAction={showDeleteAction}
              showEditAction={showEditAction}
              showReserveAction={showReserveAction}
              showClearBillPrintedAction={showClearBillPrintedAction}
            />
          );
        })}
      </Box>
    </Box>
  );
}

// While `frozen` (a dialog covers the floor) the grid keeps its last render: re-rendering every
// table card on each keystroke in the menu search made the menu lag. It catches up on unfreeze.
export default React.memo(TableGrid, (_, next) => Boolean(next.frozen));

TableGrid.propTypes = {
  frozen: PropTypes.bool,
  currentTime: PropTypes.oneOfType([PropTypes.number, PropTypes.string]).isRequired,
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
  selectedTableId: PropTypes.string,
  tables: PropTypes.arrayOf(PropTypes.object).isRequired,
  isLoading: PropTypes.bool,
  isSidebarOpen: PropTypes.bool,
  zoom: PropTypes.number
};
