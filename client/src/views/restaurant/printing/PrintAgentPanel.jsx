import PropTypes from 'prop-types';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';

import AddRoundedIcon from '@mui/icons-material/AddRounded';
import LinkRoundedIcon from '@mui/icons-material/LinkRounded';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import FormControlLabel from '@mui/material/FormControlLabel';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';

import { fetchPrintHistory, removePrintCounter, saveCounterAssignments, saveOnlinePrintRule, testCounterPrinter } from '../../../api/printing';
import useAuth from '../../../hooks/useAuth';
import ConnectCounterDialog from './ConnectCounterDialog';
import { chooseCounter, deviceCounter, getPrintState, refreshPrintOverview, subscribePrintAgent } from './printAgentStore';

const REFRESH_MS = 4000;

const STATUS_COLOR = { sent: 'success', failed: 'error', expired: 'error', unknown: 'warning', queued: 'info', claimed: 'info' };

const card = { p: 1.5, borderRadius: 2.5, bgcolor: '#fff', border: '1px solid rgba(148,163,184,0.25)' };
const select = { '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } };
const heading = { color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px', fontSize: 10, fontWeight: 700 };

const describe = (printer) => [printer.connection, printer.target].filter(Boolean).join(' · ');

function UseRow({ label, value, printers, options, disabled, onChange }) {
  return (
    <Stack direction={{ xs: 'column', sm: 'row' }} alignItems={{ xs: 'stretch', sm: 'center' }} spacing={{ xs: 0.5, sm: 1.5 }}>
      <Typography sx={{ fontSize: 13, fontWeight: 600, width: { sm: 200 }, flexShrink: 0, wordBreak: 'break-word' }}>{label}</Typography>
      <TextField
        select
        size="small"
        fullWidth
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        SelectProps={{ displayEmpty: true }}
        inputProps={{ 'aria-label': label }}
        sx={select}
      >
        <MenuItem value="">{options.empty}</MenuItem>
        {printers.map((printer) => (
          <MenuItem key={printer.printerId} value={printer.printerId}>
            {printer.name || printer.target || printer.printerId}
          </MenuItem>
        ))}
        {options.off && <MenuItem value="off">Do not print</MenuItem>}
      </TextField>
    </Stack>
  );
}

UseRow.propTypes = {
  label: PropTypes.string.isRequired,
  value: PropTypes.string.isRequired,
  printers: PropTypes.array.isRequired,
  options: PropTypes.shape({ empty: PropTypes.string, off: PropTypes.bool }).isRequired,
  disabled: PropTypes.bool,
  onChange: PropTypes.func.isRequired
};

function CounterCard({ counter, stations, onConnect, onError }) {
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [tested, setTested] = useState('');
  const { assignments, printers } = counter;
  const botEnabled = Boolean(useAuth().printConfig?.botEnabled);

  const run = async (work, fallback) => {
    setSaving(true);
    onError('');
    try {
      await work();
      await refreshPrintOverview();
    } catch (err) {
      onError(err?.message || fallback);
    } finally {
      setSaving(false);
    }
  };

  const assign = (change) =>
    run(() => saveCounterAssignments(counter.id, { ...assignments, ...change }), 'Could not save the printer choice');
  const assignStation = (stationId, value) => assign({ stations: { ...assignments.stations, [stationId]: value } });

  const test = (printer) =>
    run(async () => {
      await testCounterPrinter(counter.id, printer.printerId);
      setTested(printer.printerId);
    }, 'Could not send the test print');

  return (
    <Box sx={card}>
      <Stack direction="row" alignItems="center" justifyContent="space-between" flexWrap="wrap" useFlexGap spacing={1}>
        <Stack direction="row" alignItems="center" spacing={1} flexWrap="wrap" useFlexGap sx={{ minWidth: 0 }}>
          <Typography sx={{ fontWeight: 700, fontSize: 14 }}>{counter.name}</Typography>
          <Chip
            size="small"
            color={counter.online ? 'success' : 'default'}
            label={!counter.paired ? 'Not connected' : counter.online ? 'Online' : 'Offline'}
          />
          {counter.device && (
            <Typography variant="caption" color="text.secondary">
              {counter.device}
            </Typography>
          )}
        </Stack>
        <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
          <Button size="small" onClick={() => onConnect(counter)}>
            {counter.paired ? 'Connect another device' : 'Show link'}
          </Button>
          <Button
            size="small"
            color="error"
            disabled={saving}
            onClick={() => (removing ? run(() => removePrintCounter(counter.id), 'Could not remove the counter') : setRemoving(true))}
            onBlur={() => setRemoving(false)}
          >
            {removing ? 'Tap again to remove' : 'Remove'}
          </Button>
        </Stack>
      </Stack>

      {counter.paired && !printers.length && (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
          No printers yet. Add them in the Print Agent app on the counter; they appear here by themselves.
        </Typography>
      )}

      {Boolean(printers.length) && (
        <>
          <Typography sx={{ ...heading, display: 'block', mt: 1.5, mb: 0.75 }}>Printers on this counter</Typography>
          <Stack spacing={0.5}>
            {printers.map((printer) => (
              <Stack key={printer.printerId} direction="row" alignItems="center" justifyContent="space-between" spacing={1}>
                <Box sx={{ minWidth: 0 }}>
                  <Typography sx={{ fontSize: 13, fontWeight: 600, wordBreak: 'break-word' }}>{printer.name || 'Printer'}</Typography>
                  <Typography variant="caption" color="text.secondary" sx={{ wordBreak: 'break-all' }}>
                    {describe(printer)}
                  </Typography>
                </Box>
                <Button
                  size="small"
                  variant="outlined"
                  disabled={saving || !counter.online}
                  onClick={() => test(printer)}
                  sx={{ flexShrink: 0 }}
                >
                  {tested === printer.printerId ? 'Test sent' : 'Test print'}
                </Button>
              </Stack>
            ))}
          </Stack>

          <Typography sx={{ ...heading, display: 'block', mt: 1.5, mb: 0.75 }}>What each printer prints</Typography>
          <Stack spacing={1}>
            <UseRow
              label="Bill receipt"
              value={assignments.receipt}
              printers={printers}
              options={{ empty: 'Browser print' }}
              disabled={saving}
              onChange={(receipt) => assign({ receipt })}
            />
            <UseRow
              label="KOT: other items"
              value={assignments.kot}
              printers={printers}
              options={{ empty: 'Browser print', off: true }}
              disabled={saving}
              onChange={(kot) => assign({ kot })}
            />
            {botEnabled && (
              <UseRow
                label="BOT: bar items"
                value={assignments.bot || ''}
                printers={printers}
                options={{ empty: 'Same as KOT other items', off: true }}
                disabled={saving}
                onChange={(bot) => assign({ bot })}
              />
            )}
            {stations.map((station) => {
              const id = String(station.id || station._id);
              return (
                <UseRow
                  key={id}
                  label={`KOT: ${station.name}`}
                  value={assignments.stations[id] || ''}
                  printers={printers}
                  options={{ empty: 'Same as other items', off: true }}
                  disabled={saving}
                  onChange={(value) => assignStation(id, value)}
                />
              );
            })}
          </Stack>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
            Add a station below (for example Bar or Tandoor) and give it categories; it appears in this list.
          </Typography>
        </>
      )}
    </Box>
  );
}

CounterCard.propTypes = {
  counter: PropTypes.object.isRequired,
  stations: PropTypes.array.isRequired,
  onConnect: PropTypes.func.isRequired,
  onError: PropTypes.func.isRequired
};

function History() {
  const [jobs, setJobs] = useState(null);
  const [loading, setLoading] = useState(false);
  const load = async () => {
    setLoading(true);
    try {
      setJobs(await fetchPrintHistory());
    } catch {
      setJobs([]);
    } finally {
      setLoading(false);
    }
  };
  return (
    <Box>
      <Button size="small" onClick={load} disabled={loading}>
        {jobs ? 'Refresh print history' : 'Show print history'}
      </Button>
      {jobs && (
        <Stack spacing={0.75} sx={{ mt: 0.75 }}>
          {!jobs.length && (
            <Typography variant="body2" color="text.secondary">
              Nothing printed yet.
            </Typography>
          )}
          {jobs.map((job) => (
            <Stack key={job.id} direction="row" justifyContent="space-between" alignItems="center" spacing={1} sx={card}>
              <Box sx={{ minWidth: 0 }}>
                <Typography sx={{ fontSize: 13, fontWeight: 600, wordBreak: 'break-word' }}>{job.title}</Typography>
                <Typography variant="caption" color="text.secondary" sx={{ wordBreak: 'break-word' }}>
                  {[new Date(job.createdAt).toLocaleString('en-IN'), job.printerName, job.createdByName, job.error]
                    .filter(Boolean)
                    .join(' · ')}
                </Typography>
              </Box>
              <Chip size="small" color={STATUS_COLOR[job.status] || 'default'} label={job.status} />
            </Stack>
          ))}
        </Stack>
      )}
    </Box>
  );
}

const EMPTY_RULE = { counter: '', kot: '', bill: '', autoKot: false, autoBill: false, billCopies: 1 };
const PLATFORM_NAME = { zomato: 'Zomato', swiggy: 'Swiggy' };

// How one restaurant ID's online orders print.
function OnlineRuleCard({ outlet, saved, counters, onError }) {
  const [saving, setSaving] = useState(false);
  const rule = { ...EMPTY_RULE, ...saved };
  const counter = counters.find((c) => c.id === rule.counter) || (counters.length === 1 ? counters[0] : null);
  const printers = counter?.printers || [];
  // A printer that has gone shows as the default; the print falls back the same way.
  const known = (value) => (value === 'off' || printers.some((p) => p.printerId === value) ? value : '');

  const change = async (patch) => {
    setSaving(true);
    onError('');
    try {
      await saveOnlinePrintRule({ ...rule, kot: known(rule.kot), bill: known(rule.bill), ...patch, key: outlet.key });
      await refreshPrintOverview();
    } catch (err) {
      onError(err?.message || 'Could not save the online order printing');
    } finally {
      setSaving(false);
    }
  };

  const toggle = (field, label) => (
    <FormControlLabel
      control={<Switch size="small" checked={rule[field]} disabled={saving} onChange={(e) => change({ [field]: e.target.checked })} />}
      label={<Typography sx={{ fontSize: 13, fontWeight: 600 }}>{label}</Typography>}
    />
  );

  return (
    <Box sx={card}>
      <Stack direction="row" alignItems="center" spacing={1} flexWrap="wrap" useFlexGap sx={{ mb: 1 }}>
        <Typography sx={{ fontWeight: 700, fontSize: 14, wordBreak: 'break-word' }}>{outlet.title}</Typography>
        {outlet.resId && <Chip size="small" label={outlet.resId} />}
      </Stack>
      <Stack spacing={1}>
        {counters.length > 1 && (
          <UseRow
            label="Counter (computer)"
            value={counters.some((c) => c.id === rule.counter) ? rule.counter : ''}
            printers={counters.map((c) => ({ printerId: c.id, name: c.name }))}
            options={{ empty: 'The one the accepting device prints to' }}
            disabled={saving}
            onChange={(value) => change({ counter: value, kot: '', bill: '' })}
          />
        )}
        <UseRow
          label="KOT printer"
          value={known(rule.kot)}
          printers={printers}
          options={{ empty: 'By Print Station (food, drinks…)', off: true }}
          disabled={saving}
          onChange={(kot) => change({ kot })}
        />
        <UseRow
          label="Bill printer"
          value={known(rule.bill)}
          printers={printers}
          options={{ empty: "The counter's bill printer", off: true }}
          disabled={saving}
          onChange={(bill) => change({ bill })}
        />
        {!counter && (
          <Typography variant="caption" color="text.secondary">
            Choose a counter to pick one of its printers.
          </Typography>
        )}
        <UseRow
          label="Bill copies"
          value={rule.billCopies === 2 ? '2' : ''}
          printers={[{ printerId: '2', name: '2 copies' }]}
          options={{ empty: '1 copy' }}
          disabled={saving}
          onChange={(value) => change({ billCopies: value === '2' ? 2 : 1 })}
        />
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={{ xs: 0, sm: 2 }}>
          {toggle('autoKot', 'Direct print KOT on accept')}
          {toggle('autoBill', 'Direct print bill (order copy on accept, bill when created)')}
        </Stack>
      </Stack>
    </Box>
  );
}

OnlineRuleCard.propTypes = {
  outlet: PropTypes.shape({ key: PropTypes.string, title: PropTypes.string, resId: PropTypes.string }).isRequired,
  saved: PropTypes.object,
  counters: PropTypes.array.isRequired,
  onError: PropTypes.func.isRequired
};

function OnlinePrinting({ online, counters, onError }) {
  const outlets = [
    ...online.outlets.map((o) => ({ key: o.key, resId: o.resId, title: [PLATFORM_NAME[o.vendor], o.label].filter(Boolean).join(' · ') })),
    { key: 'other', resId: '', title: 'Other online orders (including the test order)' }
  ];
  return (
    <>
      <Typography sx={{ ...heading, mt: 0.5 }}>Online order printing</Typography>
      <Typography variant="caption" color="text.secondary">
        With direct print on, an accepted order prints without any screen. Set each Zomato / Swiggy restaurant ID separately.
      </Typography>
      {outlets.map((outlet) => (
        <OnlineRuleCard key={outlet.key} outlet={outlet} saved={online.rules[outlet.key]} counters={counters} onError={onError} />
      ))}
    </>
  );
}

OnlinePrinting.propTypes = {
  online: PropTypes.shape({ outlets: PropTypes.array, rules: PropTypes.object }).isRequired,
  counters: PropTypes.array.isRequired,
  onError: PropTypes.func.isRequired
};

// On the Print Stations page: connect the Print Agent, see its printers, say what each prints.
export default function PrintAgentPanel({ stations }) {
  const { overview } = useSyncExternalStore(subscribePrintAgent, getPrintState);
  const [connecting, setConnecting] = useState(null); // null | { counter }
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');

  const refresh = useCallback(
    () =>
      refreshPrintOverview()
        .then(() => setLoadError(''))
        .catch((err) => setLoadError(err?.message || 'Could not load the printers')),
    []
  );

  // "Online" and new printers appear by themselves while this is open.
  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, REFRESH_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  const counters = overview?.counters || [];
  const paired = counters.filter((counter) => counter.paired);

  return (
    <Stack spacing={1.25} sx={{ mb: 2.5 }}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" useFlexGap spacing={1}>
        <Typography sx={heading}>Print Agent</Typography>
        {Boolean(counters.length) && (
          <Button size="small" startIcon={<AddRoundedIcon />} onClick={() => setConnecting({ counter: null })}>
            Add counter
          </Button>
        )}
      </Stack>
      {(error || loadError) && <Alert severity="error">{error || loadError}</Alert>}
      {!overview && !loadError && <CircularProgress size={22} sx={{ alignSelf: 'center' }} />}
      {overview && !counters.length && (
        <Box sx={card}>
          <Typography variant="body2" sx={{ mb: 1.25 }}>
            Connect the Print Agent on the computer that has your printers. Bills and KOTs then print without the browser dialog.
          </Typography>
          <Button variant="contained" startIcon={<LinkRoundedIcon />} onClick={() => setConnecting({ counter: null })}>
            Connect Print Agent
          </Button>
        </Box>
      )}
      {paired.length > 1 && (
        <UseRow
          label="This device prints to"
          value={deviceCounter()?.id || ''}
          printers={paired.map((counter) => ({ printerId: counter.id, name: counter.name }))}
          options={{ empty: 'Choose a counter' }}
          onChange={chooseCounter}
        />
      )}
      {counters.map((counter) => (
        <CounterCard
          key={counter.id}
          counter={counter}
          stations={stations}
          onConnect={(entry) => setConnecting({ counter: entry })}
          onError={setError}
        />
      ))}
      {overview?.online && Boolean(paired.length) && <OnlinePrinting online={overview.online} counters={paired} onError={setError} />}
      {Boolean(paired.length) && <History />}
      {connecting && <ConnectCounterDialog counter={connecting.counter} counters={counters} onClose={() => setConnecting(null)} />}
    </Stack>
  );
}

PrintAgentPanel.propTypes = {
  stations: PropTypes.array.isRequired
};
