import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';

import useAuth from '../../hooks/useAuth';
import useLiveRefresh from '../../hooks/useLiveRefresh';
import { fetchReadyForMe } from '../../api/restaurant';
import { hasPermission } from '../../utils/accessControl';
import { getSoundStyle, getSoundVolume, previewSound, unlockAudio } from '../../utils/orderRingtone';

const POLL_MS = 30000;

// A waiter is told when the kitchen has finished food for one of their own tables. The notice goes
// when it is closed, or by itself once the food is marked served.
export default function FoodReadyAlert() {
  const { user, modules } = useAuth();
  const navigate = useNavigate();
  const [ready, setReady] = useState([]);
  const [closed, setClosed] = useState(() => new Set());
  const announced = useRef(new Set());
  const eligible =
    String(user?.role || '').toLowerCase() === 'waiter' &&
    (!modules?.length || modules.includes('restaurant')) &&
    hasPermission(user, 'table');

  const load = useCallback(
    () =>
      fetchReadyForMe()
        .then(setReady)
        .catch(() => {}),
    []
  );
  useLiveRefresh(load, POLL_MS, { enabled: eligible, background: true });

  useEffect(() => {
    if (!eligible) return undefined;
    window.addEventListener('pointerdown', unlockAudio, { once: true });
    return () => window.removeEventListener('pointerdown', unlockAudio);
  }, [eligible]);

  useEffect(() => {
    const fresh = ready.filter((ticket) => !announced.current.has(ticket.id));
    if (!fresh.length) return;
    fresh.forEach((ticket) => announced.current.add(ticket.id));
    previewSound(getSoundStyle(), getSoundVolume());
  }, [ready]);

  const shown = ready.filter((ticket) => !closed.has(ticket.id));
  if (!eligible || !shown.length) return null;

  return (
    <Box sx={{ position: 'fixed', top: { xs: 8, sm: 92 }, left: 8, right: 8, zIndex: 1300, display: 'flex', justifyContent: 'center', pointerEvents: 'none' }}>
      <Stack spacing={1} sx={{ width: { xs: '100%', sm: 420 }, maxHeight: '50vh', overflowY: 'auto', pointerEvents: 'auto' }}>
        {shown.map((ticket) => (
          <Alert
            key={ticket.id}
            severity="success"
            variant="filled"
            onClose={() => setClosed((prev) => new Set(prev).add(ticket.id))}
            sx={{ borderRadius: 3, boxShadow: 6, flexShrink: 0, alignItems: 'center' }}
          >
            <Box sx={{ fontWeight: 800 }}>{ticket.tableName}: food is ready</Box>
            <Box sx={{ fontSize: 12, opacity: 0.9 }}>{ticket.items.join(', ')}</Box>
            <Button size="small" color="inherit" onClick={() => navigate('/table')} sx={{ mt: 0.5, px: 0, fontWeight: 800 }}>
              Open tables
            </Button>
          </Alert>
        ))}
      </Stack>
    </Box>
  );
}
