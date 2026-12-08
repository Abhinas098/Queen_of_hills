import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';

import Alert from '@mui/material/Alert';
import Badge from '@mui/material/Badge';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Collapse from '@mui/material/Collapse';
import Fab from '@mui/material/Fab';
import IconButton from '@mui/material/IconButton';
import Paper from '@mui/material/Paper';
import Snackbar from '@mui/material/Snackbar';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import NotificationsActiveRoundedIcon from '@mui/icons-material/NotificationsActiveRounded';

import useAuth from '../../hooks/useAuth';
import { hasPermission } from '../../utils/accessControl';
import { fetchPendingQrOrders, fetchPendingServiceRequests, markServiceRequestDone } from '../../api/qrOrdering';
import { getSoundStyle, getSoundVolume, previewSound, unlockAudio } from '../../utils/orderRingtone';
import QrOrderCard from '../../views/restaurant/qr/QrOrderCard';
import QrKotDialog from '../../views/restaurant/qr/QrKotDialog';
import ServiceCard from '../../views/restaurant/qr/ServiceCard';
import useQrActions from '../../views/restaurant/qr/useQrActions';
import useLiveRefresh from '../../hooks/useLiveRefresh';

// Above every page while a customer's table order or request waits for an answer.
const POLL_MS = 20000;
const REMIND_MS = 25000;

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

export default function QrOrderAlert() {
  const { user, printConfig } = useAuth();
  const navigate = useNavigate();
  // The QR Orders page already lists everything: there only the chime is needed.
  const onQrPage = useLocation().pathname.endsWith('/qr-orders');
  const [orders, setOrders] = useState([]);
  const [service, setService] = useState([]);
  const [open, setOpen] = useState(false);
  const seen = useRef(new Set());
  const eligible = Boolean(user) && !user.isSuperAdmin && printConfig?.qrOrderingEnabled === true && hasPermission(user, 'qr-orders');

  const load = useCallback(
    () =>
      Promise.all([fetchPendingQrOrders(), fetchPendingServiceRequests()])
        .then(([a, b]) => {
          setOrders(a || []);
          setService(b || []);
        })
        .catch(() => {}),
    []
  );
  const { busyId, message, setMessage, printing, setPrinting, accept, reject, makeBill } = useQrActions(load);

  const done = async (request) => {
    try {
      await markServiceRequestDone(request.id);
    } catch (error) {
      setMessage({ severity: 'error', text: error?.message || 'Could not do that' });
    }
    load();
  };

  // Rings the moment a guest sends something, also while the tab is behind another one.
  useLiveRefresh(load, POLL_MS, { enabled: eligible, background: true });
  useEffect(() => {
    if (!eligible) return undefined;
    window.addEventListener('pointerdown', unlockAudio, { once: true });
    return () => window.removeEventListener('pointerdown', unlockAudio);
  }, [eligible]);

  // Something new opens the panel and chimes; while it is left waiting it chimes again now and then.
  useEffect(() => {
    const fresh = [...orders, ...service].filter((r) => !seen.current.has(r.id));
    if (!fresh.length) return;
    fresh.forEach((r) => seen.current.add(r.id));
    setOpen(true);
    previewSound(getSoundStyle(), getSoundVolume());
  }, [orders, service]);

  const total = orders.length + service.length;
  const waiting = total > 0;
  useEffect(() => {
    if (!eligible || !waiting) return undefined;
    const timer = window.setInterval(() => previewSound(getSoundStyle(), getSoundVolume()), REMIND_MS);
    return () => window.clearInterval(timer);
  }, [eligible, waiting]);

  if (!eligible) return null;

  const summary = [orders.length && plural(orders.length, 'order'), service.length && plural(service.length, 'request')].filter(Boolean).join(' · ');

  return (
    <>
      <Box sx={{ position: 'fixed', right: { xs: 8, sm: 16 }, left: { xs: 8, sm: 'auto' }, bottom: { xs: 8, sm: 16 }, zIndex: 1250, pointerEvents: 'none', display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
        <Collapse in={open && waiting && !onQrPage} unmountOnExit sx={{ width: { xs: '100%', sm: 400 } }}>
          <Paper elevation={12} sx={{ width: '100%', maxHeight: '75vh', display: 'flex', flexDirection: 'column', borderRadius: 4, overflow: 'hidden', pointerEvents: 'auto' }}>
            <Stack direction="row" spacing={1.5} alignItems="center" sx={{ px: 2, py: 1.5, bgcolor: 'grey.900', color: '#fff' }}>
              <NotificationsActiveRoundedIcon sx={{ color: 'warning.main' }} />
              <Box sx={{ flex: 1 }}>
                <Typography sx={{ fontWeight: 800, color: '#fff' }}>Tables need you</Typography>
                <Typography sx={{ fontSize: 12, opacity: 0.75, color: '#fff' }}>{summary} waiting</Typography>
              </Box>
              <IconButton aria-label="Hide" size="small" onClick={() => setOpen(false)} sx={{ color: '#fff' }}>
                <CloseRoundedIcon fontSize="small" />
              </IconButton>
            </Stack>
            <Stack spacing={1.25} sx={{ p: 1.5, overflowY: 'auto', bgcolor: 'grey.100', '& > *': { flexShrink: 0 } }}>
              {service.map((request) => (
                <ServiceCard
                  key={request.id}
                  request={request}
                  onDone={done}
                  onMakeBill={
                    makeBill &&
                    ((bill) => {
                      setOpen(false);
                      makeBill(bill);
                    })
                  }
                />
              ))}
              {orders.slice(0, 5).map((request) => (
                <QrOrderCard key={request.id} request={request} busy={busyId === request.id} onAccept={accept} onReject={reject} />
              ))}
            </Stack>
            <Button fullWidth onClick={() => navigate('/qr-orders')} sx={{ py: 1.25, borderRadius: 0, borderTop: 1, borderColor: 'divider', flexShrink: 0 }}>
              Open QR orders
            </Button>
          </Paper>
        </Collapse>
        {waiting && !open && (
          <Fab variant="extended" color="warning" onClick={() => setOpen(true)} sx={{ pointerEvents: 'auto' }}>
            <Badge badgeContent={total} color="error" sx={{ mr: 1.5 }}>
              <NotificationsActiveRoundedIcon />
            </Badge>
            Tables
          </Fab>
        )}
      </Box>
      <Snackbar open={Boolean(message)} autoHideDuration={4000} onClose={() => setMessage(null)} anchorOrigin={{ vertical: 'top', horizontal: 'center' }}>
        {message ? (
          <Alert severity={message.severity} variant="filled" onClose={() => setMessage(null)}>
            {message.text}
          </Alert>
        ) : undefined}
      </Snackbar>
      {printing && <QrKotDialog request={printing} onClose={() => setPrinting(null)} />}
    </>
  );
}
