import { useState } from 'react';
import PropTypes from 'prop-types';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Grid from '@mui/material/Grid';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import NfcRoundedIcon from '@mui/icons-material/NfcRounded';

import { createNfcTag, deactivateTableLink, regenerateTableLink, updateTableLink } from '../../../api/qrOrdering';

// Writing a tag from a web page works only in Chrome on Android, on an https address.
const canWrite = typeof window !== 'undefined' && 'NDEFReader' in window && window.isSecureContext;

function Labelled({ label, children }) {
  return (
    <Stack spacing={0.5} sx={{ flex: 1 }}>
      <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
        {label}
      </Typography>
      {children}
    </Stack>
  );
}

Labelled.propTypes = { label: PropTypes.string.isRequired, children: PropTypes.node };

export default function NfcTagsTab({ data, busy, act, confirm, copy, notify }) {
  const [tableId, setTableId] = useState('');
  const [label, setLabel] = useState('');
  const [writing, setWriting] = useState(null);
  const tags = data.links.filter((l) => l.kind === 'nfc');
  const working = tags.filter((t) => t.active);
  const off = tags.filter((t) => !t.active);
  const tableName = (id) => data.tables.find((t) => t.id === id)?.name || 'removed table';

  const add = async () => {
    if (await act(() => createNfcTag({ tableId, label: label.trim() }))) setLabel('');
  };

  const write = async (tag) => {
    const controller = new AbortController();
    setWriting({ id: tag.id, controller });
    try {
      const ndef = new window.NDEFReader();
      await ndef.write({ records: [{ recordType: 'url', data: tag.url }] }, { signal: controller.signal });
      await act(() => updateTableLink(tag.id, { written: true }));
      notify('success', 'Tag written. Tap it with a phone to check it opens the table.');
    } catch (error) {
      if (error?.name !== 'AbortError') notify('error', `Could not write the tag: ${error?.message || 'unknown error'}`);
    } finally {
      setWriting(null);
    }
  };

  return (
    <Stack spacing={2}>
      <Alert severity="info">
        {canWrite
          ? 'Press "Write to tag", then hold the blank NFC tag against the back of this phone.'
          : 'This device cannot write tags from the browser (only Chrome on Android over https can). Copy the tag link and write it as a "URL" record with any NFC writer app.'}{' '}
        Customers need no app: recent iPhones and Android phones with NFC switched on open the link when tapped. Keep the table QR code beside the tag for phones without NFC.
      </Alert>

      <Paper variant="outlined" sx={{ p: 2, borderRadius: 3 }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'flex-end' }}>
          <Labelled label="Table *">
            <TextField select fullWidth size="small" value={tableId} onChange={(e) => setTableId(e.target.value)} inputProps={{ 'aria-label': 'Table' }}>
              {data.tables.map((t) => (
                <MenuItem key={t.id} value={t.id}>
                  {t.name} · {t.area}
                </MenuItem>
              ))}
            </TextField>
          </Labelled>
          <Labelled label="Tag name (optional)">
            <TextField fullWidth size="small" value={label} onChange={(e) => setLabel(e.target.value.slice(0, 60))} />
          </Labelled>
          <Button variant="contained" disabled={!tableId || busy} onClick={add} sx={{ height: 40, px: 3, flexShrink: 0 }}>
            Register tag
          </Button>
        </Stack>
      </Paper>

      {!working.length && <Typography color="text.secondary">No working NFC tags yet.</Typography>}
      <Grid container spacing={1.5}>
      {working.map((tag) => (
        <Grid key={tag.id} size={{ xs: 12, lg: 6 }}>
        <Paper variant="outlined" sx={{ p: 2, borderRadius: 3, height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} alignItems={{ md: 'center' }}>
            <Stack spacing={0.25} sx={{ flex: 1, minWidth: 0 }}>
              <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                <Typography variant="subtitle1">{tag.label}</Typography>
                <Chip size="small" color={tag.writtenAt ? 'success' : 'warning'} variant="outlined" label={tag.writtenAt ? 'Written' : 'Not written yet'} />
                <Chip size="small" variant="outlined" label={`Opened ${tag.openCount}×`} />
              </Stack>
              <Typography variant="caption" color="text.secondary" sx={{ wordBreak: 'break-all' }}>
                {tag.url}
              </Typography>
            </Stack>
            <TextField
              select
              size="small"
              value={data.tables.some((t) => t.id === tag.table) ? tag.table : ''}
              onChange={(e) => act(() => updateTableLink(tag.id, { tableId: e.target.value }))}
              sx={{ minWidth: 130 }}
              inputProps={{ 'aria-label': `Table of ${tag.label}` }}
            >
              {data.tables.map((t) => (
                <MenuItem key={t.id} value={t.id}>
                  Table {t.name}
                </MenuItem>
              ))}
            </TextField>
          </Stack>
          <Stack direction="row" spacing={1} justifyContent="flex-end" flexWrap="wrap" useFlexGap sx={{ mt: 1 }}>
            <Button size="small" onClick={() => copy(tag.url)}>
              Copy link
            </Button>
            {canWrite &&
              (writing?.id === tag.id ? (
                <Button size="small" color="warning" variant="outlined" onClick={() => writing.controller.abort()}>
                  Waiting for tag… Cancel
                </Button>
              ) : (
                <Button size="small" variant="outlined" startIcon={<NfcRoundedIcon />} disabled={Boolean(writing)} onClick={() => write(tag)}>
                  Write to tag
                </Button>
              ))}
            {!tag.writtenAt && (
              <Button size="small" disabled={busy} onClick={() => act(() => updateTableLink(tag.id, { written: true }))}>
                Mark as written
              </Button>
            )}
            <Button
              size="small"
              disabled={busy}
              onClick={() =>
                confirm({
                  title: `New link for ${tag.label}?`,
                  text: 'The tag stops working until the new link is written to it.',
                  action: 'Make new link',
                  run: () => act(() => regenerateTableLink(tag.id))
                })
              }
            >
              New link
            </Button>
            <Button
              size="small"
              color="error"
              disabled={busy}
              onClick={() =>
                confirm({
                  title: `Deactivate ${tag.label}?`,
                  text: `Tapping it will no longer open table ${tableName(tag.table)}.`,
                  action: 'Deactivate',
                  run: () => act(() => deactivateTableLink(tag.id))
                })
              }
            >
              Deactivate
            </Button>
          </Stack>
        </Paper>
        </Grid>
      ))}
      </Grid>

      {off.length > 0 && (
        <Typography variant="caption" color="text.secondary">
          Deactivated: {off.map((t) => `${t.label} (table ${tableName(t.table)})`).join(', ')}
        </Typography>
      )}
    </Stack>
  );
}

NfcTagsTab.propTypes = {
  data: PropTypes.object.isRequired,
  busy: PropTypes.bool,
  act: PropTypes.func.isRequired,
  confirm: PropTypes.func.isRequired,
  copy: PropTypes.func.isRequired,
  notify: PropTypes.func.isRequired
};
