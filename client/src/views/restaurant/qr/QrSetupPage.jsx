import { useCallback, useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import LinearProgress from '@mui/material/LinearProgress';
import Snackbar from '@mui/material/Snackbar';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';

import useAuth from '../../../hooks/useAuth';
import QrCode2RoundedIcon from '@mui/icons-material/QrCode2Rounded';
import { fetchTableLinks } from '../../../api/qrOrdering';
import ConfirmDialog from './ConfirmDialog';
import NfcTagsTab from './NfcTagsTab';
import QrCodesTab from './QrCodesTab';
import QrSettingsTab from './QrSettingsTab';
import { Banner } from './QrParts';

export default function QrSetupPage() {
  const { printConfig, user } = useAuth();
  const [tab, setTab] = useState('qr');
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const [ask, setAsk] = useState(null);

  const notify = useCallback((severity, text) => setMessage({ severity, text }), []);
  const load = useCallback(
    () =>
      fetchTableLinks()
        .then(setData)
        .catch((error) => notify('error', error?.message || 'Could not load the table links')),
    [notify]
  );

  useEffect(() => {
    load();
  }, [load]);

  // Runs one change, reports it and reads the list again. True when it worked.
  const act = async (action) => {
    setBusy(true);
    try {
      const result = await action();
      notify('success', result.message);
      return true;
    } catch (error) {
      notify('error', error?.message || 'Could not do that');
      return false;
    } finally {
      await load();
      setBusy(false);
    }
  };

  const copy = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      notify('success', 'Link copied');
    } catch {
      // The clipboard is closed to pages on a plain http network address.
      window.prompt('Copy this link', text);
    }
  };

  const shared = { data, busy, act, confirm: setAsk, copy, notify };

  return (
    <Box sx={{ p: { xs: 1.5, sm: 3 } }}>
      <Box sx={{ mb: 2 }}>
        <Banner icon={QrCode2RoundedIcon} title="Table QR & NFC" subtitle="Create, print and download the QR cards and NFC tags of your tables." />
      </Box>
      <Tabs value={tab} onChange={(e, value) => setTab(value)} variant="scrollable" allowScrollButtonsMobile sx={{ mb: 2, borderBottom: 1, borderColor: 'divider' }}>
        <Tab value="qr" label="QR codes" />
        <Tab value="nfc" label="NFC tags" />
        <Tab value="settings" label="Ordering settings" />
      </Tabs>
      <Box>
        {tab === 'settings' && <QrSettingsTab notify={notify} onSaved={load} />}
        {tab !== 'settings' && !data && <LinearProgress />}
        {tab === 'qr' && data && <QrCodesTab {...shared} restaurantName={printConfig?.name || user?.tenantName || ''} />}
        {tab === 'nfc' && data && <NfcTagsTab {...shared} />}
      </Box>
      <ConfirmDialog ask={ask} onClose={() => setAsk(null)} />
      <Snackbar open={Boolean(message)} autoHideDuration={4000} onClose={() => setMessage(null)} anchorOrigin={{ vertical: 'top', horizontal: 'center' }}>
        {message ? (
          <Alert severity={message.severity} variant="filled" onClose={() => setMessage(null)}>
            {message.text}
          </Alert>
        ) : undefined}
      </Snackbar>
    </Box>
  );
}
