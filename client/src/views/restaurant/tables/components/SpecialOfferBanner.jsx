import PropTypes from 'prop-types';
import { useEffect, useState } from 'react';

import CakeRoundedIcon from '@mui/icons-material/CakeRounded';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';

import { lookupSpecialOffer } from '../../../../api/specialCustomers';
import { formatDayMonth, offerText } from '../../specialCustomerParts';

const OCCASION_LABEL = { birthday: 'Birthday', anniversary: 'Anniversary' };

// Why a listed customer has no offer on this bill.
const whyNot = (entry) => {
  const name = OCCASION_LABEL[entry.occasion];
  if (entry.state === 'used') return `${name} offer already used this year${entry.usedBillNo ? ` (bill ${entry.usedBillNo})` : ''}`;
  if (entry.state === 'no-offer') return `No ${name.toLowerCase()} offer is set in Offer Settings`;
  return `${name} is on ${formatDayMonth(entry.date)}, so the offer cannot be used today`;
};

// On the payment screen: when the typed phone belongs to a special customer with an open offer,
// shows it with an Apply button. Nothing shows otherwise, and nothing is applied by itself.
export default function SpecialOfferBanner({ phone, applied, disabled, onApply, onRemove }) {
  const digits = String(phone || '').replace(/\D/g, '').slice(-10);
  const [found, setFound] = useState(null);

  useEffect(() => {
    setFound(null);
    if (digits.length !== 10) return undefined;
    let active = true;
    // Waits for the typing to stop.
    const timer = window.setTimeout(() => {
      lookupSpecialOffer(digits)
        .then((data) => active && setFound(data && { ...data, phone: digits }))
        // Only the suggestion depends on this; billing goes on without it.
        .catch(() => {});
    }, 400);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [digits]);

  // Nothing shows for a number that is not on the list.
  if (!found || found.phone !== digits) return null;
  const { offers } = found;
  if (!offers.length) {
    return (
      <Box sx={{ mt: 1.5, p: 1.5, borderRadius: 2.5, bgcolor: '#F8FAFC', border: '1px dashed #CBD5E1' }}>
        <Typography sx={{ fontSize: 13, fontWeight: 800, color: '#334155' }}>{found.name} is a special customer</Typography>
        {(found.occasions || []).map((entry) => (
          <Typography key={entry.occasion} sx={{ fontSize: 12, color: '#475569' }}>
            {whyNot(entry)}
          </Typography>
        ))}
      </Box>
    );
  }

  return (
    <Stack spacing={1} sx={{ mt: 1.5 }}>
      {offers.map((offer) => {
        const isApplied = applied?.customerId === found.customerId && applied?.occasion === offer.occasion;
        return (
          <Stack
            key={offer.occasion}
            direction="row"
            alignItems="center"
            justifyContent="space-between"
            flexWrap="wrap"
            useFlexGap
            spacing={1}
            sx={{ p: 1.5, borderRadius: 2.5, bgcolor: '#FDF2F8', border: '1.5px solid #F9A8D4' }}
          >
            <Stack direction="row" spacing={1.25} alignItems="center" sx={{ minWidth: 0, flex: '1 1 180px' }}>
              <CakeRoundedIcon sx={{ color: '#BE185D' }} />
              <Box sx={{ minWidth: 0 }}>
                <Typography sx={{ fontWeight: 800, color: '#831843', fontSize: 14 }}>
                  {offer.label}: {offerText(offer)}
                </Typography>
                <Typography sx={{ fontSize: 12, color: '#475569', wordBreak: 'break-word' }}>
                  {found.name}
                  {offer.daysAway === 0 ? ' · today' : offer.daysAway > 0 ? ` · in ${offer.daysAway} days` : ` · ${-offer.daysAway} days ago`}
                </Typography>
              </Box>
            </Stack>
            {!disabled && (
              <Button
                size="small"
                variant={isApplied ? 'outlined' : 'contained'}
                onClick={() => (isApplied ? onRemove() : onApply(offer, found))}
                sx={{
                  ml: 'auto',
                  borderRadius: 2,
                  fontWeight: 800,
                  ...(isApplied ? { color: '#BE185D', borderColor: '#BE185D' } : { color: '#fff', bgcolor: '#BE185D', '&:hover': { bgcolor: '#9D174D' } })
                }}
              >
                {isApplied ? 'Remove' : 'Apply'}
              </Button>
            )}
          </Stack>
        );
      })}
    </Stack>
  );
}

SpecialOfferBanner.propTypes = {
  phone: PropTypes.string,
  applied: PropTypes.object,
  disabled: PropTypes.bool,
  onApply: PropTypes.func.isRequired,
  onRemove: PropTypes.func.isRequired
};
