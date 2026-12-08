import { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import QRCode from 'qrcode';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
import Grid from '@mui/material/Grid';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import AutorenewRoundedIcon from '@mui/icons-material/AutorenewRounded';
import BlockRoundedIcon from '@mui/icons-material/BlockRounded';
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';
import PrintRoundedIcon from '@mui/icons-material/PrintRounded';
import QrCode2RoundedIcon from '@mui/icons-material/QrCode2Rounded';
import QrCodeScannerRoundedIcon from '@mui/icons-material/QrCodeScannerRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import TableRestaurantRoundedIcon from '@mui/icons-material/TableRestaurantRounded';
import VisibilityOffRoundedIcon from '@mui/icons-material/VisibilityOffRounded';

import { createQrCodes, deactivateTableLink, fetchQrImages, regenerateTableLink } from '../../../api/qrOrdering';
import { printQrSheet } from './printQrSheet';
import { cardBlob, drawQrCards } from './qrCardImage';
import { StatTile } from './QrParts';
import { zipFiles } from './zipFiles';

const PINE = '#14342b';

function IconAction({ title, children, ...props }) {
  return (
    <Tooltip title={title}>
      <span>
        <IconButton aria-label={title} size="small" {...props}>
          {children}
        </IconButton>
      </span>
    </Tooltip>
  );
}

IconAction.propTypes = { title: PropTypes.string.isRequired, children: PropTypes.node };

function Preview({ url }) {
  const [image, setImage] = useState('');
  useEffect(() => {
    QRCode.toDataURL(url, { width: 264, margin: 1, color: { dark: PINE, light: '#ffffff' } })
      .then(setImage)
      .catch(() => setImage(''));
  }, [url]);
  return <Box sx={{ width: 132, height: 132 }}>{image && <Box component="img" src={image} alt="" sx={{ width: '100%', height: '100%', display: 'block' }} />}</Box>;
}

Preview.propTypes = { url: PropTypes.string.isRequired };

// The empty square of a table that has no code yet.
function NoQr() {
  return (
    <Stack alignItems="center" justifyContent="center" spacing={0.5} sx={{ width: 132, height: 132, borderRadius: 3, border: '2px dashed', borderColor: 'grey.300', bgcolor: 'grey.50', color: 'grey.500' }}>
      <Box sx={{ position: 'relative', lineHeight: 0 }}>
        <QrCode2RoundedIcon sx={{ fontSize: 58, opacity: 0.45 }} />
        <Box sx={{ position: 'absolute', left: -4, right: -4, top: '50%', height: 4, borderRadius: 2, bgcolor: 'error.main', transform: 'rotate(-45deg)' }} />
      </Box>
      <Typography sx={{ fontSize: 12, fontWeight: 800, letterSpacing: 1 }}>NO QR</Typography>
    </Stack>
  );
}

function TableCodeCard({ table, code, selected, busy, onSelect, onCreate, onPrint, onDownload, onCopy, onRenew, onOff }) {
  return (
    <Paper
      variant="outlined"
      sx={{ height: '100%', borderRadius: 3, overflow: 'hidden', display: 'flex', flexDirection: 'column', borderWidth: 1.5, borderColor: selected ? 'primary.main' : 'divider', transition: 'box-shadow .15s', '&:hover': { boxShadow: '0 8px 22px rgba(20,52,43,0.12)' } }}
    >
      <Stack direction="row" alignItems="center" spacing={1} sx={{ pl: 1.5, pr: 0.5, height: 54, bgcolor: code ? PINE : 'grey.100', color: code ? '#fff' : 'text.primary' }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography sx={{ fontWeight: 800, color: 'inherit', lineHeight: 1.25 }} noWrap>
            Table {table.name}
          </Typography>
          <Typography sx={{ fontSize: 11, opacity: 0.7, color: 'inherit' }} noWrap>
            {table.area || '—'}
          </Typography>
        </Box>
        <Checkbox size="small" checked={selected} onChange={onSelect} sx={{ color: 'inherit', '&.Mui-checked': { color: 'inherit' } }} slotProps={{ input: { 'aria-label': `Select table ${table.name}` } }} />
      </Stack>
      <Stack alignItems="center" justifyContent="center" spacing={1.25} sx={{ flex: 1, py: 2 }}>
        {code ? <Preview url={code.url} /> : <NoQr />}
        <Chip size="small" color={code?.openCount ? 'success' : 'default'} variant="outlined" label={!code ? 'Not created' : code.openCount ? `Scanned ${code.openCount}×` : 'Not scanned yet'} />
      </Stack>
      <Stack direction="row" justifyContent="space-around" alignItems="center" sx={{ borderTop: 1, borderColor: 'divider', height: 52, px: 1 }}>
        {code ? (
          <>
            <IconAction title="Print" onClick={onPrint}><PrintRoundedIcon fontSize="small" /></IconAction>
            <IconAction title="Download picture" onClick={onDownload}><DownloadRoundedIcon fontSize="small" /></IconAction>
            <IconAction title="Copy link" onClick={() => onCopy(code.url)}><ContentCopyRoundedIcon fontSize="small" /></IconAction>
            <IconAction title="Open the ordering page" onClick={() => window.open(code.url, '_blank', 'noopener')}><OpenInNewRoundedIcon fontSize="small" /></IconAction>
            <IconAction title="Make a new code" disabled={busy} onClick={onRenew}><AutorenewRoundedIcon fontSize="small" /></IconAction>
            <IconAction title="Switch off" color="error" disabled={busy} onClick={onOff}><BlockRoundedIcon fontSize="small" /></IconAction>
          </>
        ) : (
          <Button fullWidth size="small" variant="contained" startIcon={<AddRoundedIcon />} disabled={busy} onClick={onCreate}>
            Create QR
          </Button>
        )}
      </Stack>
    </Paper>
  );
}

TableCodeCard.propTypes = {
  table: PropTypes.object.isRequired,
  code: PropTypes.object,
  selected: PropTypes.bool,
  busy: PropTypes.bool,
  onSelect: PropTypes.func,
  onCreate: PropTypes.func,
  onPrint: PropTypes.func,
  onDownload: PropTypes.func,
  onCopy: PropTypes.func,
  onRenew: PropTypes.func,
  onOff: PropTypes.func
};

const SHOWS = [
  { key: 'all', label: 'All tables' },
  { key: 'with', label: 'With QR' },
  { key: 'without', label: 'No QR' }
];

const saveBlob = (blob, name) => {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
};

const fileName = (value) => String(value || '').replace(/[^A-Za-z0-9_-]+/g, '-') || 'table';

export default function QrCodesTab({ data, restaurantName, busy, act, confirm, copy, notify }) {
  const [selected, setSelected] = useState([]);
  const [area, setArea] = useState('');
  const [show, setShow] = useState('all');
  const [search, setSearch] = useState('');
  const [working, setWorking] = useState(false);

  const codes = new Map(data.links.filter((l) => l.kind === 'qr' && l.active).map((l) => [l.table, l]));
  const chosen = selected.filter((id) => data.tables.some((t) => t.id === id));
  const chosenCoded = chosen.filter((id) => codes.has(id));
  const chosenMissing = chosen.filter((id) => !codes.has(id));
  const missing = data.tables.filter((t) => !codes.has(t.id)).length;
  const areas = [...new Set(data.tables.map((t) => t.area).filter(Boolean))];
  const term = search.trim().toLowerCase();
  const shown = data.tables.filter(
    (t) => (!area || t.area === area) && (show === 'all' || codes.has(t.id) === (show === 'with')) && (!term || `${t.name} ${t.code}`.toLowerCase().includes(term))
  );
  const allShownSelected = shown.length > 0 && shown.every((t) => chosen.includes(t.id));
  const toggle = (id) => setSelected((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));
  const toggleShown = () =>
    setSelected(allShownSelected ? chosen.filter((id) => !shown.some((t) => t.id === id)) : [...new Set([...chosen, ...shown.map((t) => t.id)])]);

  // With nothing ticked, print and download cover every table that has a code.
  const targets = chosen.length ? chosenCoded : [...codes.keys()];
  const toCreate = chosen.length ? chosenMissing.length : missing;

  const print = async (tableIds) => {
    // Opened now, inside the click, or the browser blocks it.
    const win = window.open('', '_blank', 'width=900,height=700');
    if (!win) {
      notify('error', 'Allow pop-ups for this site to print');
      return;
    }
    win.document.write('Preparing…');
    setWorking(true);
    try {
      printQrSheet(win, await drawQrCards(restaurantName, await fetchQrImages(tableIds)));
    } catch (error) {
      win.close();
      notify('error', error?.message || 'Could not prepare the codes');
    } finally {
      setWorking(false);
    }
  };

  const download = async (tableIds) => {
    setWorking(true);
    try {
      const cards = await drawQrCards(restaurantName, await fetchQrImages(tableIds));
      const files = [];
      const used = new Set();
      for (const card of cards) {
        const base = `table-${fileName(card.tableCode || card.tableName)}`;
        let name = `${base}.png`;
        for (let i = 2; used.has(name); i += 1) name = `${base}-${i}.png`;
        used.add(name);
        files.push({ name, blob: await cardBlob(card.canvas) });
      }
      if (files.length === 1) saveBlob(files[0].blob, files[0].name);
      else saveBlob(await zipFiles(files), 'table-qr-cards.zip');
    } catch (error) {
      notify('error', error?.message || 'Could not download the codes');
    } finally {
      setWorking(false);
    }
  };

  const create = async () => {
    if (await act(() => createQrCodes(chosen.length ? chosenMissing : []))) setShow('all');
  };

  const renew = (table, code) =>
    confirm({
      title: `New code for table ${table.name}?`,
      text: 'The printed code on the table stops working at once. You will need to print the new one.',
      action: 'Make new code',
      run: () => act(() => regenerateTableLink(code.id))
    });
  const off = (table, code) =>
    confirm({
      title: `Switch off the code of table ${table.name}?`,
      text: 'Customers who scan it will no longer be able to order.',
      action: 'Switch off',
      run: () => act(() => deactivateTableLink(code.id))
    });

  const count = (n) => (chosen.length ? `selected (${n})` : `all (${n})`);

  return (
    <Stack spacing={2}>
      <Grid container spacing={1.5}>
        {[
          { icon: TableRestaurantRoundedIcon, label: 'Tables', value: data.tables.length, color: '#14342b' },
          { icon: QrCode2RoundedIcon, label: 'With QR', value: codes.size, color: '#15803d' },
          { icon: VisibilityOffRoundedIcon, label: 'No QR', value: missing, color: '#c2410c' },
          { icon: QrCodeScannerRoundedIcon, label: 'Total scans', value: [...codes.values()].reduce((sum, c) => sum + (c.openCount || 0), 0), color: '#1d63c9' }
        ].map((tile) => (
          <Grid key={tile.label} size={{ xs: 6, md: 3 }}>
            <StatTile {...tile} />
          </Grid>
        ))}
      </Grid>

      <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 3 }}>
        <Stack spacing={1.5}>
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} alignItems={{ md: 'center' }}>
            <TextField
              size="small"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Find a table"
              sx={{ width: { xs: '100%', md: 240 }, flexShrink: 0 }}
              slotProps={{
                input: {
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchRoundedIcon fontSize="small" />
                    </InputAdornment>
                  )
                },
                htmlInput: { 'aria-label': 'Find a table' }
              }}
            />
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              {SHOWS.map((s) => (
                <Chip key={s.key} label={s.label} color={show === s.key ? 'primary' : 'default'} variant={show === s.key ? 'filled' : 'outlined'} onClick={() => setShow(s.key)} />
              ))}
              {areas.length > 1 &&
                areas.map((name) => <Chip key={name} label={name} color={area === name ? 'secondary' : 'default'} variant={area === name ? 'filled' : 'outlined'} onClick={() => setArea(area === name ? '' : name)} />)}
            </Stack>
          </Stack>
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap alignItems="center" sx={{ pt: 1.5, borderTop: 1, borderColor: 'divider' }}>
            <Stack component="label" direction="row" alignItems="center" sx={{ mr: 'auto', cursor: 'pointer' }}>
              <Checkbox checked={allShownSelected} indeterminate={!allShownSelected && chosen.length > 0} disabled={!shown.length} onChange={toggleShown} />
              <Typography sx={{ fontWeight: 700 }}>{chosen.length ? `${chosen.length} selected` : 'Select all'}</Typography>
            </Stack>
            <Button variant="contained" startIcon={<AddRoundedIcon />} disabled={busy || !toCreate} onClick={create}>
              Create {count(toCreate)}
            </Button>
            <Button variant="outlined" startIcon={<PrintRoundedIcon />} disabled={working || !targets.length} onClick={() => print(targets)}>
              Print {count(targets.length)}
            </Button>
            <Button variant="outlined" startIcon={<DownloadRoundedIcon />} disabled={working || !targets.length} onClick={() => download(targets)}>
              {working ? 'Preparing…' : `Download ${count(targets.length)}`}
            </Button>
          </Stack>
        </Stack>
      </Paper>

      {!data.tables.length && <Typography color="text.secondary">Add your tables first, then create their codes.</Typography>}
      {data.tables.length > 0 && !shown.length && <Typography color="text.secondary">No table matches.</Typography>}

      <Grid container spacing={1.5}>
        {shown.map((table) => {
          const code = codes.get(table.id);
          return (
            <Grid key={table.id} size={{ xs: 12, sm: 6, md: 4, lg: 3, xl: 2 }}>
              <TableCodeCard
                table={table}
                code={code}
                busy={busy || working}
                selected={chosen.includes(table.id)}
                onSelect={() => toggle(table.id)}
                onCreate={() => act(() => createQrCodes([table.id]))}
                onPrint={() => print([table.id])}
                onDownload={() => download([table.id])}
                onCopy={copy}
                onRenew={() => renew(table, code)}
                onOff={() => off(table, code)}
              />
            </Grid>
          );
        })}
      </Grid>
    </Stack>
  );
}

QrCodesTab.propTypes = {
  data: PropTypes.object.isRequired,
  restaurantName: PropTypes.string,
  busy: PropTypes.bool,
  act: PropTypes.func.isRequired,
  confirm: PropTypes.func.isRequired,
  copy: PropTypes.func.isRequired,
  notify: PropTypes.func.isRequired
};
