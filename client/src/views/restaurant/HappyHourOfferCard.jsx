import PropTypes from 'prop-types';

import CalendarMonthRoundedIcon from '@mui/icons-material/CalendarMonthRounded';
import CardGiftcardRoundedIcon from '@mui/icons-material/CardGiftcardRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import LocalBarRoundedIcon from '@mui/icons-material/LocalBarRounded';
import LockRoundedIcon from '@mui/icons-material/LockRounded';
import PercentRoundedIcon from '@mui/icons-material/PercentRounded';
import ScheduleRoundedIcon from '@mui/icons-material/ScheduleRounded';
import SellRoundedIcon from '@mui/icons-material/SellRounded';
import StorefrontRoundedIcon from '@mui/icons-material/StorefrontRounded';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import Typography from '@mui/material/Typography';

import { BASE_CHANNELS, DAY_LABELS, rulesOf, slotsOf } from './happyHourConstants';

// Dark text on a light tint, so every status stays readable.
const STATUS = {
  running: { label: 'Running now', color: '#15803D', bg: '#DCFCE7', bar: '#16A34A' },
  upcoming: { label: 'Upcoming', color: '#1D4ED8', bg: '#DBEAFE', bar: '#2563EB' },
  expired: { label: 'Expired', color: '#475569', bg: '#E2E8F0', bar: '#94A3B8' },
  off: { label: 'Off', color: '#92400E', bg: '#FEF3C7', bar: '#D97706' }
};

const RULE_STYLE = {
  percent: { icon: PercentRoundedIcon, text: (rule) => `${rule.percent}% off` },
  'special-price': { icon: SellRoundedIcon, text: () => 'Special price' },
  'buy-get': { icon: CardGiftcardRoundedIcon, text: (rule) => `Buy ${rule.buyQty} Get ${rule.getQty}` }
};

const formatDate = (value) => value.split('-').reverse().join('/');

function formatTime(value) {
  const [hour, minute] = value.split(':').map(Number);
  return `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`;
}

const channelName = (key) => BASE_CHANNELS.find((channel) => channel.key === key)?.name || key.charAt(0).toUpperCase() + key.slice(1);

// One labelled block of the card's detail row.
function Detail({ icon: Icon, label, children }) {
  return (
    <Stack direction="row" spacing={1.25} sx={{ minWidth: 0 }}>
      <Icon sx={{ fontSize: 18, color: '#6D28D9', mt: 0.25 }} />
      <Box sx={{ minWidth: 0 }}>
        <Typography sx={{ fontSize: 11, fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
          {label}
        </Typography>
        {children}
      </Box>
    </Stack>
  );
}

Detail.propTypes = { icon: PropTypes.elementType.isRequired, label: PropTypes.string.isRequired, children: PropTypes.node };

const Value = ({ children }) => (
  <Typography variant="body2" sx={{ fontWeight: 700, color: '#1E293B', wordBreak: 'break-word' }}>
    {children}
  </Typography>
);

Value.propTypes = { children: PropTypes.node };

// One offer on the Happy Hour page. `locked`: it is live and this user may not change it.
export default function HappyHourOfferCard({ offer, locked, busy, onToggle, onEdit, onDelete }) {
  const status = STATUS[offer.status] || STATUS.off;
  const rules = rulesOf(offer);
  const faded = offer.status === 'expired' || offer.status === 'off';

  return (
    <Paper
      variant="outlined"
      sx={{
        borderRadius: 4,
        overflow: 'hidden',
        borderLeft: `5px solid ${status.bar}`,
        transition: 'box-shadow 0.18s',
        '&:hover': { boxShadow: '0 10px 24px rgba(76,29,149,0.1)' }
      }}
    >
      <Stack direction="row" spacing={1.75} alignItems="flex-start" sx={{ p: { xs: 2, sm: 2.5 }, pb: { xs: 1.5, sm: 2 } }}>
        <Box
          sx={{
            width: 48,
            height: 48,
            borderRadius: 3,
            display: { xs: 'none', sm: 'grid' },
            placeItems: 'center',
            flexShrink: 0,
            color: '#fff',
            background: faded ? '#94A3B8' : 'linear-gradient(135deg, #6D28D9 0%, #4C1D95 100%)'
          }}
        >
          <LocalBarRoundedIcon />
        </Box>
        <Box sx={{ minWidth: 0, flexGrow: 1 }}>
          <Stack direction="row" spacing={1.25} alignItems="center" flexWrap="wrap" useFlexGap>
            <Typography variant="h4" sx={{ fontWeight: 800, wordBreak: 'break-word' }}>
              {offer.name}
            </Typography>
            <Stack
              direction="row"
              spacing={0.75}
              alignItems="center"
              sx={{ px: 1.25, py: 0.35, borderRadius: 10, bgcolor: status.bg, color: status.color }}
            >
              <Box
                sx={{
                  width: 7,
                  height: 7,
                  borderRadius: '50%',
                  bgcolor: status.bar,
                  '@keyframes livePulse': { '0%, 100%': { opacity: 1 }, '50%': { opacity: 0.25 } },
                  animation: offer.status === 'running' ? 'livePulse 1.2s ease-in-out infinite' : 'none',
                  '@media (prefers-reduced-motion: reduce)': { animation: 'none' }
                }}
              />
              <Typography sx={{ fontSize: 12, fontWeight: 800 }}>{status.label}</Typography>
            </Stack>
          </Stack>

          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mt: 1.25 }}>
            {rules.map((rule, index) => {
              const style = RULE_STYLE[rule.offerType];
              if (!style) return null;
              const Icon = style.icon;
              return (
                <Stack
                  // An offer can have several Buy X Get Y groups.
                  key={`${rule.offerType}-${index}`}
                  direction="row"
                  spacing={0.75}
                  alignItems="center"
                  sx={{ px: 1.25, py: 0.5, borderRadius: 2, bgcolor: '#F5F3FF', border: '1px solid #DDD6FE', color: '#5B21B6' }}
                >
                  <Icon sx={{ fontSize: 15 }} />
                  <Typography sx={{ fontSize: 13, fontWeight: 800 }}>{style.text(rule)}</Typography>
                </Stack>
              );
            })}
            {/* An offer saved without a type is never applied. */}
            {!rules.length && (
              <Box sx={{ px: 1.25, py: 0.5, borderRadius: 2, bgcolor: '#FEF3C7', color: '#92400E', fontSize: 13, fontWeight: 800 }}>
                Setup incomplete
              </Box>
            )}
          </Stack>
        </Box>
      </Stack>

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', lg: '1.2fr 1fr 1.4fr 1fr' },
          gap: 2,
          px: { xs: 2, sm: 2.5 },
          pb: 2
        }}
      >
        <Detail icon={CalendarMonthRoundedIcon} label="Dates">
          <Value>
            {formatDate(offer.startDate)} – {formatDate(offer.endDate)}
          </Value>
        </Detail>
        <Detail icon={CalendarMonthRoundedIcon} label="Days">
          <Value>{offer.days.length === 7 ? 'Every day' : offer.days.map((d) => DAY_LABELS[d]).join(', ')}</Value>
        </Detail>
        <Detail icon={ScheduleRoundedIcon} label="Time">
          {slotsOf(offer).map(({ startTime, endTime }) => (
            <Value key={`${startTime}-${endTime}`}>
              {formatTime(startTime)} – {formatTime(endTime)}
            </Value>
          ))}
        </Detail>
        <Detail icon={StorefrontRoundedIcon} label="Applies to">
          <Value>{(offer.channels || []).map(channelName).join(', ') || '—'}</Value>
        </Detail>
      </Box>

      <Stack
        direction="row"
        alignItems="center"
        justifyContent="space-between"
        flexWrap="wrap"
        useFlexGap
        spacing={1}
        sx={{ px: { xs: 2, sm: 2.5 }, py: 1.25, bgcolor: '#FAFAF9', borderTop: '1px solid', borderColor: 'divider' }}
      >
        {locked ? (
          // Absent rather than disabled: this user cannot change a live offer at all.
          <Stack direction="row" spacing={0.75} alignItems="center" sx={{ color: 'text.secondary', py: 0.5 }}>
            <LockRoundedIcon fontSize="small" />
            <Typography variant="caption" sx={{ fontWeight: 700 }}>
              Live now. Only the Super Admin can change it.
            </Typography>
          </Stack>
        ) : (
          <>
            {offer.status === 'expired' ? (
              // Absent, not shown as on: nothing can run until the dates are changed.
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
                This offer has ended. Edit its dates to run it again.
              </Typography>
            ) : (
              <Stack direction="row" spacing={0.5} alignItems="center">
                <Switch
                  checked={offer.active}
                  onChange={onToggle}
                  disabled={busy}
                  sx={{
                    '& .MuiSwitch-switchBase.Mui-checked': { color: '#6D28D9' },
                    '& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track': { backgroundColor: '#6D28D9' }
                  }}
                  inputProps={{ 'aria-label': `Turn ${offer.name} ${offer.active ? 'off' : 'on'}` }}
                />
                <Typography variant="body2" sx={{ fontWeight: 700, color: offer.active ? '#5B21B6' : 'text.secondary' }}>
                  {offer.active ? 'Offer on' : 'Offer off'}
                </Typography>
              </Stack>
            )}
            <Stack direction="row" spacing={1} sx={{ ml: 'auto' }}>
              <Button size="small" color="error" startIcon={<DeleteOutlineRoundedIcon />} onClick={onDelete} aria-label={`Delete ${offer.name}`}>
                Delete
              </Button>
              <Button
                size="small"
                variant="outlined"
                startIcon={<EditRoundedIcon />}
                onClick={onEdit}
                aria-label={`Edit ${offer.name}`}
                sx={{ borderRadius: 2, color: '#5B21B6', borderColor: '#C4B5FD', '&:hover': { borderColor: '#6D28D9', bgcolor: '#F5F3FF' } }}
              >
                Edit
              </Button>
            </Stack>
          </>
        )}
      </Stack>
    </Paper>
  );
}

HappyHourOfferCard.propTypes = {
  offer: PropTypes.object.isRequired,
  locked: PropTypes.bool,
  busy: PropTypes.bool,
  onToggle: PropTypes.func.isRequired,
  onEdit: PropTypes.func.isRequired,
  onDelete: PropTypes.func.isRequired
};
