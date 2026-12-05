import { useCallback, useEffect, useMemo, useState } from 'react';
import PropTypes from 'prop-types';
import { useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';

import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import EventRoundedIcon from '@mui/icons-material/EventRounded';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import SellRoundedIcon from '@mui/icons-material/SellRounded';
import LocalBarRoundedIcon from '@mui/icons-material/LocalBarRounded';

import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import Grid from '@mui/system/Grid';

import { createHappyHourOffer, fetchHappyHourMenuItems, updateHappyHourOffer } from '../../api/happyHour';
import { fetchChannelMasters } from '../../api/restaurant';
import HappyHourOfferRules, { overlappingItems } from './HappyHourOfferRules';
import { PickChip, SectionCard } from './HappyHourFormParts';
import HappyHourTimeSlots from './HappyHourTimeSlots';
import { BASE_CHANNELS, DAY_LABELS, GRADIENT, findSlotProblem, rulesOf, slotsOf, variantKey, variantsOf, newBuyGroup, timingModesFor, sizeEntryOf, sizeKeyOf } from './happyHourConstants';
import useAuth from '../../hooks/useAuth';

const ALL_DAYS = DAY_LABELS.map((_, index) => index);
const INPUT_SX = { '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } };

const todayIST = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

// Each offer type keeps its own settings and items in the form.
function initialRules(offer) {
  const byType = Object.fromEntries(rulesOf(offer).map((rule) => [rule.offerType, rule]));
  const percent = byType.percent;
  const special = byType['special-price'];
  const buyGets = rulesOf(offer).filter((rule) => rule.offerType === 'buy-get');

  return {
    offerTypes: Object.keys(byType),
    percent: String(percent?.percent ?? ''),
    percentCategories: percent?.categories || [],
    percentItemIds: (percent?.items || []).map(sizeKeyOf),
    // Special price picks sizes; the other types pick whole items.
    variantKeys: (special?.items || []).map((i) => variantKey(i.menuItem, i.rateLabel)),
    specialPrices: Object.fromEntries(
      (special?.items || []).map((i) => [variantKey(i.menuItem, i.rateLabel), String(i.specialPrice ?? '')])
    ),
    buyGroups: buyGets.length ? buyGets.map(newBuyGroup) : [newBuyGroup()]
  };
}

function initialForm(offer, timingModes) {
  // A rule that is switched off cannot stay chosen; the first one that is on takes its place.
  const savedMode = offer?.timingMode || 'kot';
  return {
    ...initialRules(offer),
    name: offer?.name || '',
    startDate: offer?.startDate || todayIST(),
    endDate: offer?.endDate || todayIST(),
    days: offer?.days || ALL_DAYS,
    timeSlots: slotsOf(offer).length
      ? slotsOf(offer).map(({ startTime, endTime }) => ({ startTime, endTime }))
      : [{ startTime: '', endTime: '' }],
    timingMode: timingModes.includes(savedMode) ? savedMode : timingModes[0],
    billTimeAt: offer?.billTimeAt || 'print',
    channels: offer?.channels || []
  };
}

// Returns the first problem with the form, or "" when it can be saved. The server checks the same rules.
function findProblem(form, menuItems) {
  if (!form.name.trim()) return 'Enter an offer name';
  if (!form.startDate || !form.endDate) return 'Select both dates';
  if (form.endDate < form.startDate) return 'End date cannot be before start date';
  if (!form.days.length) return 'Select at least one day';
  const slotProblem = findSlotProblem(form.timeSlots);
  if (slotProblem) return slotProblem;
  if (!form.channels.length) return 'Select where the offer applies';
  if (!form.offerTypes.length) return 'Select an offer type';

  const has = (type) => form.offerTypes.includes(type);
  const repeated = overlappingItems(form, menuItems);
  if (repeated.length) return `The same size is selected twice: ${repeated.slice(0, 3).join(', ')}`;

  if (has('percent')) {
    if (!(Number(form.percent) > 0 && Number(form.percent) <= 100)) return '% Off: enter a discount from 1 to 100%';
    if (!form.percentCategories.length && !form.percentItemIds.length) return '% Off: select a category or an item';
  }

  if (has('special-price')) {
    if (!form.variantKeys.length) return 'Special Price: select at least one item';
    const variants = variantsOf(menuItems);
    for (const key of form.variantKeys) {
      const item = variants.find((v) => v.key === key);
      const price = Number(form.specialPrices[key]);
      if (!(price > 0)) return 'Special Price: enter a price for every item';
      if (item && price >= item.price) return `Special price for ${item.name} must be below ₹${item.price}`;
    }
  }

  if (has('buy-get')) {
    const isCount = (value) => Number.isInteger(Number(value)) && Number(value) >= 1;
    for (const [index, group] of form.buyGroups.entries()) {
      const name = form.buyGroups.length > 1 ? `Buy X Get Y group ${index + 1}` : 'Buy X Get Y';
      if (!isCount(group.buyQty) || !isCount(group.getQty)) return `${name}: quantities must be whole numbers, 1 or more`;
      if (!group.categories.length && !group.itemIds.length) return `${name}: select a category or an item`;
    }
  }
  return '';
}

function buildRule(form, offerType) {
  if (offerType === 'percent') {
    return { offerType, percent: Number(form.percent), categories: form.percentCategories, items: form.percentItemIds.map(sizeEntryOf) };
  }
  return {
    offerType,
    categories: [],
    items: form.variantKeys.map((key) => {
      const separator = key.indexOf('|');
      const rateLabel = key.slice(separator + 1);
      return { menuItem: key.slice(0, separator), ...(rateLabel && { rateLabel }), specialPrice: Number(form.specialPrices[key]) };
    })
  };
}

// One saved rule for each Buy X Get Y group.
const buyRules = (form) =>
  form.buyGroups.map((group) => ({
    offerType: 'buy-get',
    buyQty: Number(group.buyQty),
    getQty: Number(group.getQty),
    categories: group.categories,
    items: group.itemIds.map(sizeEntryOf)
  }));

// Only the chosen offer types are sent.
function buildPayload(form) {
  const { name, startDate, endDate, days, timeSlots, timingMode, billTimeAt, channels, offerTypes } = form;
  return {
    name: name.trim(),
    startDate,
    endDate,
    days,
    timeSlots,
    timingMode,
    billTimeAt,
    channels,
    rules: offerTypes.flatMap((type) => (type === 'buy-get' ? buyRules(form) : [buildRule(form, type)]))
  };
}

function Field({ label, inputProps, ...props }) {
  return (
    <Stack spacing={0.75}>
      <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
        {label}
      </Typography>
      <TextField fullWidth sx={INPUT_SX} {...props} inputProps={{ 'aria-label': label, ...inputProps }} />
    </Stack>
  );
}

Field.propTypes = { label: PropTypes.string.isRequired, inputProps: PropTypes.object };

// Mounted only while open, so the form always starts from the offer it was opened with.
export default function HappyHourOfferDialog({ offer, onClose, onSaved }) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

  const { printConfig } = useAuth();
  const timingModes = timingModesFor(printConfig);
  const [form, setForm] = useState(() => initialForm(offer, timingModes));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [options, setOptions] = useState({ menuItems: [], channelMasters: [] });
  const [optionsLoading, setOptionsLoading] = useState(true);
  const [optionsError, setOptionsError] = useState('');

  const loadOptions = useCallback(async () => {
    setOptionsLoading(true);
    setOptionsError('');
    try {
      const [menuItems, channelMasters] = await Promise.all([fetchHappyHourMenuItems(), fetchChannelMasters()]);
      setOptions({ menuItems, channelMasters });
    } catch (e) {
      setOptionsError(e?.message || 'Could not load the menu and channels');
    } finally {
      setOptionsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOptions();
  }, [loadOptions]);

  const channels = useMemo(() => {
    // fetchChannelMasters() now also returns hidden (active:false) channels, so Channel Master's own
    // list can un-hide them (2026-11-29) — excluded here since a hidden channel has no floor pill to
    // actually sell on.
    const extra = options.channelMasters.filter((c) => c.active !== false && !BASE_CHANNELS.some((base) => base.key === c.key));
    return [...BASE_CHANNELS, ...extra];
  }, [options.channelMasters]);

  const categories = useMemo(() => {
    const bySlug = new Map(options.menuItems.map((m) => [m.category, m.categoryLabel || m.category]));
    return [...bySlug].map(([slug, label]) => ({ slug, label })).sort((a, b) => a.label.localeCompare(b.label));
  }, [options.menuItems]);

  const update = (patch) => setForm((prev) => ({ ...prev, ...patch }));

  const setField = (field) => (event) => setForm((prev) => ({ ...prev, [field]: event.target.value }));

  const toggleDay = (day) =>
    setForm((prev) => ({
      ...prev,
      days: prev.days.includes(day) ? prev.days.filter((d) => d !== day) : [...prev.days, day].sort((a, b) => a - b)
    }));

  const allDays = form.days.length === ALL_DAYS.length;
  const toggleAllDays = () => update({ days: allDays ? [] : ALL_DAYS });

  const optionsReady = !optionsLoading && !optionsError;
  const problem = findProblem(form, options.menuItems);

  const handleSave = async () => {
    if (problem || !optionsReady) return;
    setSaving(true);
    setError('');
    try {
      const payload = buildPayload(form);
      const saved = offer ? await updateHappyHourOffer(offer._id, payload) : await createHappyHourOffer(payload);
      onSaved(saved, Boolean(offer));
    } catch (e) {
      setError(e?.message || 'Could not save the offer');
      setSaving(false);
    }
  };

  const close = saving ? undefined : onClose;

  return (
    <Dialog
      open
      onClose={close}
      fullWidth
      maxWidth="sm"
      fullScreen={isMobile}
      // No paper padding, so the header meets the top edge.
      PaperProps={{ sx: { p: 0, borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}
    >
      <DialogTitle sx={{ p: 0 }}>
        <Box sx={{ background: GRADIENT, px: { xs: 2, sm: 3 }, py: 2.5 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
            <Stack direction="row" spacing={2} alignItems="center" sx={{ minWidth: 0 }}>
              <Box
                sx={{
                  width: 48,
                  height: 48,
                  borderRadius: 2.5,
                  bgcolor: 'rgba(255,255,255,0.15)',
                  display: 'grid',
                  placeItems: 'center',
                  flexShrink: 0
                }}
              >
                <LocalBarRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
              </Box>
              <Box sx={{ minWidth: 0 }}>
                <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>{offer ? 'Edit Offer' : 'Add Offer'}</Typography>
                <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>
                  When it runs, what it covers and the discount
                </Typography>
              </Box>
            </Stack>
            <IconButton
              size="small"
              onClick={close}
              aria-label="Close"
              sx={{
                color: '#fff',
                bgcolor: 'rgba(255,255,255,0.12)',
                borderRadius: 2,
                '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' }
              }}
            >
              <CloseRoundedIcon fontSize="small" />
            </IconButton>
          </Stack>
        </Box>
      </DialogTitle>

      <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.100' }}>
        <Stack spacing={2} sx={{ pt: 2 }}>
          <SectionCard icon={SellRoundedIcon} title="Offer Details" subtitle="Name and the dates it runs between">
            <Grid size={{ xs: 12 }}>
              <Field
                label="Offer Name *"
                placeholder="e.g. Evening Happy Hour"
                value={form.name}
                onChange={setField('name')}
                inputProps={{ maxLength: 80 }}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Field label="Start Date *" type="date" value={form.startDate} onChange={setField('startDate')} />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Field label="End Date *" type="date" value={form.endDate} onChange={setField('endDate')} />
            </Grid>
          </SectionCard>

          <SectionCard icon={EventRoundedIcon} title="Schedule" subtitle="Every time slot runs on all the chosen days">
            <Grid size={{ xs: 12 }}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
                  Days *
                </Typography>
                <Stack direction="row" flexWrap="wrap" useFlexGap spacing={0.75}>
                  <PickChip label="All" selected={allDays} onClick={toggleAllDays} />
                  {DAY_LABELS.map((label, day) => (
                    <PickChip key={label} label={label} selected={form.days.includes(day)} onClick={() => toggleDay(day)} />
                  ))}
                </Stack>
              </Stack>
            </Grid>
            <Grid size={{ xs: 12 }}>
              <HappyHourTimeSlots slots={form.timeSlots} onChange={(timeSlots) => update({ timeSlots })} />
            </Grid>
          </SectionCard>

          {optionsLoading && (
            <Box sx={{ py: 2, display: 'grid', placeItems: 'center' }}>
              <CircularProgress size={28} />
            </Box>
          )}
          {optionsError && (
            <Alert
              severity="error"
              action={
                <Button color="inherit" size="small" onClick={loadOptions}>
                  Retry
                </Button>
              }
            >
              {optionsError}
            </Alert>
          )}
          {optionsReady && (
            <HappyHourOfferRules timingModes={timingModes} savedTimingMode={offer?.timingMode} form={form} update={update} channels={channels} categories={categories} menuItems={options.menuItems} />
          )}
          {error && <Alert severity="error">{error}</Alert>}
        </Stack>
      </DialogContent>

      <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
        <Stack spacing={1} sx={{ width: '100%' }}>
          {problem && (
            <Stack direction="row" spacing={0.75} alignItems="center">
              <InfoOutlinedIcon sx={{ fontSize: 16, color: 'warning.dark' }} />
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'warning.dark' }}>
                {problem}
              </Typography>
            </Stack>
          )}
          <Stack direction="row" justifyContent="flex-end" flexWrap="wrap" useFlexGap spacing={1}>
            <Button color="secondary" onClick={close} disabled={saving} sx={{ borderRadius: 2 }}>
              Cancel
            </Button>
            <Button
              variant="contained"
              onClick={handleSave}
              disabled={saving || !optionsReady || Boolean(problem)}
              startIcon={saving ? <CircularProgress size={16} color="inherit" /> : null}
              sx={{ borderRadius: 2, px: 4, color: '#fff', background: GRADIENT, '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}
            >
              Save
            </Button>
          </Stack>
        </Stack>
      </DialogActions>
    </Dialog>
  );
}

HappyHourOfferDialog.propTypes = {
  offer: PropTypes.object,
  onClose: PropTypes.func.isRequired,
  onSaved: PropTypes.func.isRequired
};
