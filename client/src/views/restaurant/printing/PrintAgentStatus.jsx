import PropTypes from 'prop-types';
import { useEffect, useSyncExternalStore } from 'react';

import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import ErrorRoundedIcon from '@mui/icons-material/ErrorRounded';
import LocalPrintshopRoundedIcon from '@mui/icons-material/LocalPrintshopRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import IconButton from '@mui/material/IconButton';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';

import useAuth from '../../../hooks/useAuth';
import {
  chooseCounter,
  connectedCounters,
  getNotices,
  getPrintState,
  refreshPrintOverview,
  removeNotice,
  setPrintOwner,
  subscribePrintAgent
} from './printAgentStore';

const REFRESH_MS = 20 * 1000;

const STATUS_TEXT = {
  queued: 'Sending to the counter…',
  claimed: 'Printing…',
  sent: 'Sent to the printer',
  failed: 'The printer did not take it',
  unknown: 'Not sure if it printed. Check the printer',
  expired: 'The counter did not pick it up'
};

function Notice({ notice }) {
  const { id, kind, title, status, message, timeout, onRetry, onBrowser } = notice;
  useEffect(() => {
    if (!timeout) return undefined;
    const timer = setTimeout(() => removeNotice(id), timeout);
    return () => clearTimeout(timer);
  }, [id, timeout]);

  const working = status === 'queued' || status === 'claimed';
  const bad = kind === 'job' && !working && status !== 'sent';
  const detail =
    kind === 'job' ? [STATUS_TEXT[status], message && message !== STATUS_TEXT[status] ? message : ''].filter(Boolean).join(': ') : message;

  return (
    <Paper
      elevation={6}
      sx={{
        p: 1.5,
        borderRadius: 2.5,
        borderLeft: 4,
        borderColor: bad ? 'error.main' : status === 'sent' ? 'success.main' : 'primary.main'
      }}
    >
      <Stack direction="row" spacing={1.25} alignItems="flex-start">
        <Box sx={{ pt: 0.25 }}>
          {working ? (
            <CircularProgress size={18} />
          ) : bad ? (
            <ErrorRoundedIcon fontSize="small" color="error" />
          ) : status === 'sent' ? (
            <CheckCircleRoundedIcon fontSize="small" color="success" />
          ) : (
            <LocalPrintshopRoundedIcon fontSize="small" color="primary" />
          )}
        </Box>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography sx={{ fontSize: 13, fontWeight: 700, wordBreak: 'break-word' }}>{title}</Typography>
          {detail && <Typography sx={{ fontSize: 12, color: 'text.secondary', wordBreak: 'break-word' }}>{detail}</Typography>}
          {kind === 'choose' && (
            <Stack direction="row" flexWrap="wrap" useFlexGap spacing={0.75} sx={{ mt: 0.75 }}>
              {connectedCounters().map((counter) => (
                <Button
                  key={counter.id}
                  size="small"
                  variant="outlined"
                  onClick={() => {
                    chooseCounter(counter.id);
                    removeNotice(id);
                  }}
                >
                  {counter.name}
                </Button>
              ))}
            </Stack>
          )}
          {bad && (onRetry || onBrowser) && (
            <Stack direction="row" flexWrap="wrap" useFlexGap spacing={0.75} sx={{ mt: 0.75 }}>
              {onRetry && (
                <Button size="small" variant="contained" onClick={onRetry}>
                  Print again
                </Button>
              )}
              {onBrowser && (
                <Button
                  size="small"
                  variant="outlined"
                  onClick={() => {
                    onBrowser();
                    removeNotice(id);
                  }}
                >
                  Print in browser
                </Button>
              )}
            </Stack>
          )}
        </Box>
        <IconButton size="small" aria-label="Close" onClick={() => removeNotice(id)}>
          <CloseRoundedIcon sx={{ fontSize: 16 }} />
        </IconButton>
      </Stack>
    </Paper>
  );
}

// Mounted once in MainLayout: keeps this device's printer setup fresh and shows how each print went.
export default function PrintAgentStatus() {
  const { user, printConfig } = useAuth();
  const notices = useSyncExternalStore(subscribePrintAgent, getNotices);
  const company = localStorage.getItem('selectedTenantId') || user?.tenantId || '';
  const ownerKey = user && printConfig?.printAgentEnabled ? company || 'default' : '';

  useEffect(() => {
    setPrintOwner(ownerKey);
    if (!ownerKey) return undefined;
    // A failed refresh keeps the last answer; the server still refuses anything out of date.
    const refresh = () => {
      if (!document.hidden && getPrintState().enabled) refreshPrintOverview().catch(() => {});
    };
    refresh();
    const timer = setInterval(refresh, REFRESH_MS);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [ownerKey]);

  useEffect(() => () => setPrintOwner(''), []);

  if (!notices.length) return null;
  return (
    <Stack
      spacing={1}
      role="status"
      sx={{
        position: 'fixed',
        zIndex: (theme) => theme.zIndex.modal + 2,
        right: { xs: 8, sm: 16 },
        left: { xs: 8, sm: 'auto' },
        bottom: { xs: 8, sm: 16 },
        width: { sm: 360 }
      }}
    >
      {notices.map((notice) => (
        <Notice key={notice.id} notice={notice} />
      ))}
    </Stack>
  );
}

Notice.propTypes = {
  notice: PropTypes.object.isRequired
};
