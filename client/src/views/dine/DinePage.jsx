import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import PropTypes from 'prop-types';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/inter/800.css';
import '@fontsource/poppins/600.css';
import '@fontsource/poppins/700.css';
import Alert from '@mui/material/Alert';
import Badge from '@mui/material/Badge';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Fab from '@mui/material/Fab';
import InputAdornment from '@mui/material/InputAdornment';
import Snackbar from '@mui/material/Snackbar';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { ThemeProvider } from '@mui/material/styles';
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded';
import NotificationsActiveRoundedIcon from '@mui/icons-material/NotificationsActiveRounded';
import RestaurantRoundedIcon from '@mui/icons-material/RestaurantRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import ShoppingBagRoundedIcon from '@mui/icons-material/ShoppingBagRounded';

import { dineApi } from '../../api/qrDine';
import { cartLineKey, describeLine, money, PAY_LABEL } from './dineUtils';
import { VegMark } from './DineParts';
import DineCartSheet from './DineCartSheet';
import DineHeader from './DineHeader';
import DineHostMode from './DineHostMode';
import DineItemSheet from './DineItemSheet';
import DineMenu from './DineMenu';
import DineOrders from './DineOrders';
import DinePayChoice from './DinePayChoice';
import DineService from './DineService';
import dineTheme from './dineTheme';
import { followVisit, readCart, saveCart } from './dineStorage';
import useHostMode from './hostMode';

// ==============================|| CUSTOMER ORDERING PAGE ||============================== //
// Opened by scanning a table's QR code or tapping its NFC tag. No login, no app to install.

const DineGames = lazy(() => import('./games/DineGames'));
// One control, tapped to move on: everything, veg only, non-veg only.
const DIETS = {
  '': { next: 'veg', label: 'All', border: 'divider' },
  veg: { next: 'nonveg', label: 'Veg', border: 'success.main', veg: true },
  nonveg: { next: '', label: 'Non-veg', border: 'error.main', veg: false }
};
const GAME_NAMES = { ludo: 'Ludo', dots: 'Dots & Boxes', tictactoe: 'Tic Tac Toe' };
const SENT_TEXT = { waiter: 'A team member is on the way', bill: 'Your bill is being arranged', message: 'Note sent to our team' };

function Frame({ color, children }) {
  const theme = useMemo(() => dineTheme(color), [color]);
  return (
    <ThemeProvider theme={theme}>
      <Box sx={{ minHeight: '100vh', bgcolor: '#e9e2d6', fontFamily: theme.typography.fontFamily }}>
        <Box sx={{ maxWidth: 640, mx: 'auto', bgcolor: 'background.default', color: 'text.primary', minHeight: '100vh' }}>{children}</Box>
      </Box>
    </ThemeProvider>
  );
}

Frame.propTypes = { color: PropTypes.string, children: PropTypes.node };

function Segment({ selected, onClick, children }) {
  return (
    <ButtonBase
      role="tab"
      aria-selected={selected}
      onClick={onClick}
      sx={{ flex: 1, py: 1, borderRadius: '12px', fontWeight: 800, fontSize: 14, bgcolor: selected ? 'secondary.main' : 'transparent', color: selected ? '#fff' : 'text.secondary' }}
    >
      {children}
    </ButtonBase>
  );
}

Segment.propTypes = { selected: PropTypes.bool, onClick: PropTypes.func, children: PropTypes.node };

export default function DinePage() {
  const { tenantKey, token } = useParams();
  const api = useMemo(() => dineApi(tenantKey, token), [tenantKey, token]);

  const [info, setInfo] = useState(null);
  const [failure, setFailure] = useState('');
  const [cart, setCart] = useState(() => readCart(token));
  const [tab, setTab] = useState('menu');
  const [category, setCategory] = useState('all');
  const [search, setSearch] = useState('');
  // '' shows everything; 'veg' or 'nonveg' narrows the menu to that.
  const [diet, setDiet] = useState('');
  const [helpOpen, setHelpOpen] = useState(false);
  const [choosingPay, setChoosingPay] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [openItem, setOpenItem] = useState(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [status, setStatus] = useState(null);
  const [notice, setNotice] = useState('');
  const [hostView, setHostView] = useState('');
  const [statusFailed, setStatusFailed] = useState(false);
  const [joinGame, setJoinGame] = useState(null);
  // Which visit this open page belongs to. Kept per tab: a fresh scan always starts with the one now on.
  const visitStore = `dineVisit:${token}`;

  const loadMenu = useCallback(
    () =>
      api
        .menu()
        .then((data) => {
          setInfo(data);
          setFailure('');
          document.title = `${data.restaurant.name} · Table ${data.table.name}`;
        })
        .catch((error) => setFailure(error.message)),
    [api]
  );

  const loadStatus = useCallback(
    () =>
      api
        .status(sessionStorage.getItem(visitStore) || '')
        .then((data) => {
          if (!data.visit.ended) sessionStorage.setItem(visitStore, data.visit.id);
          if (followVisit(token, data.visit)) setCart([]);
          setStatus(data);
        })
        .catch(() => setStatusFailed(true)),
    [api, token, visitStore]
  );
  const host = useHostMode(api, status?.host, loadStatus);
  const newVisit = () => {
    sessionStorage.removeItem(visitStore);
    loadStatus();
  };

  useEffect(() => {
    loadMenu();
    loadStatus();
  }, [loadMenu, loadStatus]);

  useEffect(() => {
    saveCart(token, cart);
  }, [cart, token]);

  // Others at the table order, switch host mode on and start games, so the page keeps looking.
  const waiting = Boolean(status?.orders.some((o) => ['new', 'preparing', 'ready'].includes(o.stage)));
  useEffect(() => {
    const look = () => document.visibilityState === 'visible' && loadStatus();
    const timer = setInterval(look, 7000);
    document.addEventListener('visibilitychange', look);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', look);
    };
  }, [loadStatus]);

  // Tell the customer when a bill appears while the page is open.
  const knownBills = useRef(null);
  useEffect(() => {
    if (!status) return;
    const ids = (status.invoices || []).map((invoice) => invoice.id);
    if (knownBills.current && !host.hidden && ids.some((id) => !knownBills.current.has(id))) {
      // Straight to the bill and the review under it.
      setNotice('Your bill is ready');
      setTab('orders');
      window.scrollTo(0, 0);
    }
    knownBills.current = new Set(ids);
  }, [status, host.hidden]);
  const billDue = !host.hidden && Boolean(status?.invoices?.some((invoice) => !invoice.paid));

  const itemsById = useMemo(() => new Map((info?.menu.items || []).map((item) => [item.id, item])), [info]);
  const lines = useMemo(() => cart.map((line) => describeLine(line, itemsById)).filter(Boolean), [cart, itemsById]);
  const count = lines.reduce((sum, line) => sum + line.quantity, 0);
  const total = lines.reduce((sum, line) => sum + line.total, 0);

  const addToCart = (line, quietly) => {
    const key = cartLineKey(line);
    setCart((list) =>
      list.some((l) => l.key === key)
        ? list.map((l) => (l.key === key ? { ...l, quantity: Math.min(20, l.quantity + line.quantity) } : l))
        : [...list, { ...line, key }]
    );
    setOpenItem(null);
    if (quietly !== true) setNotice('Added to your order');
  };

  const setQuantity = (key, quantity) =>
    setCart((list) => (quantity < 1 ? list.filter((l) => l.key !== key) : list.map((l) => (l.key === key ? { ...l, quantity } : l))));

  const placed = (result) => {
    // An order always belongs to the visit now on.
    sessionStorage.removeItem(visitStore);
    setCart([]);
    setCartOpen(false);
    setTab('orders');
    setNotice(result.status === 'accepted' ? 'Your order is in the kitchen' : 'Order sent. Waiting for confirmation.');
    loadStatus();
    window.scrollTo(0, 0);
  };

  // Plain dishes are added and removed straight from the menu card.
  const counts = new Map();
  lines.forEach((line) => counts.set(line.item.id, (counts.get(line.item.id) || 0) + line.quantity));
  const plainLine = (item) => ({ itemId: item.id, rateLabel: '', addOns: [], modifiers: [], notes: '', quantity: 1 });
  const quickLess = (item) => {
    const line = [...cart].reverse().find((l) => l.itemId === item.id);
    if (line) setQuantity(line.key, line.quantity - 1);
  };

  const askBill = async (payBy) => {
    try {
      await api.service({ type: 'bill', payBy, customerName: localStorage.getItem('dineName') || '' });
      setNotice(payBy ? `${SENT_TEXT.bill} · paying by ${PAY_LABEL[payBy]}` : SENT_TEXT.bill);
      setChoosingPay(false);
    } catch (error) {
      setNotice(error.message);
    }
    loadStatus();
  };

  const showTab = (value) => {
    setTab(value);
    window.scrollTo(0, 0);
  };

  // Nothing is drawn until the table's host mode is known, so prices never flash up.
  if (!info || (!status && !statusFailed)) {
    return (
      <Frame>
        <Stack alignItems="center" spacing={2} sx={{ p: 4, pt: 12, textAlign: 'center' }}>
          {failure ? (
            <>
              <RestaurantRoundedIcon sx={{ fontSize: 48, color: 'text.disabled' }} />
              <Typography>{failure}</Typography>
              <Button variant="outlined" onClick={loadMenu}>
                Try again
              </Button>
            </>
          ) : (
            <CircularProgress />
          )}
        </Stack>
      </Frame>
    );
  }

  const { restaurant, table, ordering, menu } = info;
  const query = search.trim().toLowerCase();
  const shown = menu.items.filter(
    (item) =>
      (!diet || item.veg === (diet === 'veg')) &&
      (query ? `${item.name} ${item.description} ${item.subCategory}`.toLowerCase().includes(query) : category === 'all' || item.category === category)
  );
  const groups = menu.categories.map((c) => ({ ...c, items: shown.filter((i) => i.category === c.key) })).filter((g) => g.items.length);

  return (
    <Frame color={restaurant.color}>
      <DineHeader restaurant={restaurant} table={table} host={host} onHost={setHostView} />

      <Box sx={{ position: 'sticky', top: 0, zIndex: 3, bgcolor: 'background.default', px: 2, pt: 1, pb: 1.25 }}>
        <Stack direction="row" role="tablist" sx={{ p: 0.5, bgcolor: 'background.paper', borderRadius: '16px', boxShadow: '0 4px 16px rgba(40,30,15,0.07)' }}>
          <Segment selected={tab === 'menu'} onClick={() => showTab('menu')}>
            Menu
          </Segment>
          <Segment selected={tab === 'orders'} onClick={() => showTab('orders')}>
            <Badge color="primary" variant="dot" invisible={!waiting && !billDue} sx={{ '& .MuiBadge-badge': { right: -6 } }}>
              My orders
            </Badge>
          </Segment>
        </Stack>
        {tab === 'menu' && (
          <>
            <Stack direction="row" spacing={1} sx={{ mt: 1.25 }}>
              <TextField
                sx={{ flex: 1, minWidth: 0 }}
                size="small"
                value={search}
                placeholder="Search dishes and drinks"
                onChange={(e) => setSearch(e.target.value)}
                slotProps={{
                  input: {
                    startAdornment: (
                      <InputAdornment position="start">
                        <SearchRoundedIcon fontSize="small" />
                      </InputAdornment>
                    )
                  },
                  htmlInput: { 'aria-label': 'Search the menu' }
                }}
              />
              <ButtonBase
                onClick={() => setDiet(DIETS[diet].next)}
                aria-label={`Showing ${DIETS[diet].label} dishes. Tap to change.`}
                sx={{ width: 104, flex: '0 0 auto', gap: 0.75, justifyContent: 'center', borderRadius: '14px', border: '1.5px solid', borderColor: DIETS[diet].border, bgcolor: 'background.paper', fontWeight: 800, fontSize: 13 }}
              >
                {diet ? (
                  <VegMark veg={DIETS[diet].veg} />
                ) : (
                  <Stack direction="row" spacing={0.25}>
                    <VegMark veg />
                    <VegMark veg={false} />
                  </Stack>
                )}
                {DIETS[diet].label}
              </ButtonBase>
            </Stack>
            {!query && (
              <Stack direction="row" spacing={1} sx={{ overflowX: 'auto', mt: 1.25, mx: -2, px: 2, '&::-webkit-scrollbar': { display: 'none' } }}>
                {[{ key: 'all', label: 'All' }, ...menu.categories].map((c) => (
                  <Chip
                    key={c.key}
                    label={c.label}
                    color={category === c.key ? 'primary' : 'default'}
                    onClick={() => {
                      setCategory(c.key);
                      window.scrollTo(0, 0);
                    }}
                    sx={category === c.key ? {} : { bgcolor: 'background.paper', border: '1px solid', borderColor: 'divider' }}
                  />
                ))}
              </Stack>
            )}
          </>
        )}
      </Box>

      <Box component="main" sx={{ px: 2, pt: 1, pb: 14 }}>
        {!ordering.open && (
          <Alert severity="warning" sx={{ mb: 2 }}>
            {ordering.closedReason} Please ask our staff.
          </Alert>
        )}
        {status?.games?.length > 0 && (
          <Alert
            severity="info"
            sx={{ mb: 2, alignItems: 'center' }}
            action={
              <Button
                color="inherit"
                size="small"
                onClick={() => {
                  setJoinGame(status.games[0]);
                  setPlaying(true);
                }}
              >
                Join
              </Button>
            }
          >
            {status.games[0].by} is waiting to play {GAME_NAMES[status.games[0].game]} at your table.
          </Alert>
        )}
        {tab === 'orders' && (
          <DineOrders
            api={api}
            data={status}
            upi={ordering.upi}
            hidePrices={host.hidden}
            onChanged={loadStatus}
            onMenu={() => showTab('menu')}
            onPlay={() => setPlaying(true)}
            onNewVisit={newVisit}
            onAskBill={host.role === 'guest' ? undefined : () => setChoosingPay(true)}
          />
        )}
        {tab === 'menu' && (
          <Stack spacing={2.5}>
            {ordering.welcomeMessage && !query && (
              <Box sx={{ px: 2, py: 1.5, borderRadius: '16px', bgcolor: '#fdf0dc', color: '#6b4a14', fontSize: 14, fontWeight: 600 }}>{ordering.welcomeMessage}</Box>
            )}
            {!groups.length && (
              <Typography color="text.secondary" sx={{ py: 6, textAlign: 'center' }}>
                {menu.items.length ? 'Nothing matches your search.' : 'The menu is not available yet. Please ask our staff.'}
              </Typography>
            )}
            <DineMenu
              groups={groups}
              counts={counts}
              hidePrices={host.hidden}
              canOrder={ordering.open}
              onOpen={setOpenItem}
              onQuickAdd={(item) => addToCart(plainLine(item), true)}
              onQuickLess={quickLess}
            />
            {restaurant.fssai && (
              <Typography variant="caption" color="text.secondary" textAlign="center">
                FSSAI {restaurant.fssai}
              </Typography>
            )}
          </Stack>
        )}
      </Box>

      <Box sx={{ position: 'fixed', left: 0, right: 0, bottom: count > 0 ? 88 : 16, zIndex: 4, pointerEvents: 'none' }}>
        <Box sx={{ maxWidth: 640, mx: 'auto', px: 1.5, display: 'flex', justifyContent: 'flex-end' }}>
          <Fab variant="extended" color="primary" onClick={() => setHelpOpen(true)} sx={{ pointerEvents: 'auto', textTransform: 'none', fontWeight: 700, gap: 1 }}>
            <NotificationsActiveRoundedIcon fontSize="small" />
            Call waiter
          </Fab>
        </Box>
      </Box>

      {count > 0 && !cartOpen && (
        <Box sx={{ position: 'fixed', bottom: 0, left: 0, right: 0, p: 1.5, zIndex: 4 }}>
          <ButtonBase
            onClick={() => setCartOpen(true)}
            sx={{ width: '100%', maxWidth: 616, mx: 'auto', display: 'flex', gap: 1.5, px: 2, py: 1.4, borderRadius: '18px', bgcolor: 'secondary.main', color: '#fff', boxShadow: '0 10px 28px rgba(10,35,28,0.4)', textAlign: 'left' }}
          >
            <Badge badgeContent={count} color="primary">
              <ShoppingBagRoundedIcon />
            </Badge>
            <Box sx={{ flex: 1 }}>
              <Typography sx={{ fontWeight: 800, lineHeight: 1.2 }}>{host.hidden ? `${count} item${count === 1 ? '' : 's'}` : money(total)}</Typography>
              <Typography sx={{ fontSize: 12, opacity: 0.75 }}>{host.hidden ? 'In your order' : `${count} item${count === 1 ? '' : 's'} · before tax`}</Typography>
            </Box>
            <Typography sx={{ fontWeight: 800 }}>View order</Typography>
            <ArrowForwardRoundedIcon fontSize="small" />
          </ButtonBase>
        </Box>
      )}

      {openItem && (
        <DineItemSheet key={openItem.id} item={openItem} canOrder={ordering.open} hidePrices={host.hidden} onClose={() => setOpenItem(null)} onAdd={addToCart} />
      )}
      {cartOpen && (
        <DineCartSheet
          api={api}
          lines={lines}
          ordering={ordering}
          hidePrices={host.hidden}
          onClose={() => setCartOpen(false)}
          onQuantity={setQuantity}
          onPlaced={placed}
          onStale={loadMenu}
        />
      )}
      {choosingPay && <DinePayChoice current={status?.service?.billPayBy} onClose={() => setChoosingPay(false)} onChoose={askBill} />}
      {helpOpen && (
        <DineService
          api={api}
          service={status?.service}
          canBill={Boolean(status?.bill)}
          showBill={host.role !== 'guest'}
          onAskBill={() => {
            setHelpOpen(false);
            setChoosingPay(true);
          }}
          onClose={() => setHelpOpen(false)}
          onSent={(type) => {
            setNotice(SENT_TEXT[type]);
            loadStatus();
          }}
        />
      )}
      {playing && (
        <Suspense fallback={null}>
          <DineGames
            api={api}
            ready={Boolean(status?.orders.some((o) => o.stage === 'ready'))}
            join={joinGame}
            tableGames={status?.games}
            onClose={() => {
              setPlaying(false);
              setJoinGame(null);
            }}
            onSeeOrder={() => {
              setPlaying(false);
              showTab('orders');
            }}
          />
        </Suspense>
      )}
      {hostView && <DineHostMode host={host} view={hostView} onClose={() => setHostView('')} />}
      <Snackbar open={Boolean(notice)} message={notice} autoHideDuration={2500} onClose={() => setNotice('')} anchorOrigin={{ vertical: 'top', horizontal: 'center' }} />
    </Frame>
  );
}
