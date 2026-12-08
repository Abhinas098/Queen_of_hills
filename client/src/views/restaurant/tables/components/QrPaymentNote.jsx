// On the payment screen: what the guest said on their phone about paying (Tenant.qrOrderingEnabled).
// It only suggests; staff still choose the method and check that the money has arrived.
import { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';

import { fetchQrPaymentNote } from '../../../../api/qrOrdering';
import { PAY_BY } from '../../qr/payBy';
import { isSavedId } from '../ticketPrint';

const POLL_MS = 10000;

export function useQrPaymentNote(enabled, orders) {
  const [note, setNote] = useState(null);
  const ids = (orders || [])
    .map((order) => String(order?.id || order?._id || ''))
    .filter(isSavedId)
    .join(',');

  useEffect(() => {
    setNote(null);
    if (!enabled || !ids) return undefined;
    let stale = false;
    // A login without the right to read this simply sees no note.
    const read = () =>
      fetchQrPaymentNote(ids)
        .then((data) => !stale && setNote(data || null))
        .catch(() => {});
    read();
    const timer = window.setInterval(read, POLL_MS);
    return () => {
      stale = true;
      window.clearInterval(timer);
    };
  }, [enabled, ids]);

  return note;
}

export default function QrPaymentNote({ note, selected, onChoose, onUseRef }) {
  const choice = PAY_BY[note?.payBy];
  const claims = note?.upiClaims || [];
  if (!choice && !claims.length) return null;
  return (
    <Stack spacing={1}>
      {choice && (
        <Alert
          severity="info"
          icon={<choice.icon fontSize="inherit" />}
          sx={{ borderRadius: 2, alignItems: 'center' }}
          action={
            selected !== note.payBy && (
              <Button color="inherit" size="small" onClick={() => onChoose(note.payBy)}>
                Select {choice.label}
              </Button>
            )
          }
        >
          <strong>Guest wants to pay by {choice.label}.</strong> {choice.hint}
        </Alert>
      )}
      {claims.map((claim) => (
        <Alert
          key={claim.upiRef}
          severity="warning"
          sx={{ borderRadius: 2, alignItems: 'center', '& .MuiAlert-message': { overflowWrap: 'anywhere' } }}
          action={
            <Button color="inherit" size="small" onClick={() => onUseRef(claim.upiRef)}>
              Use ref
            </Button>
          }
        >
          <strong>Guest says paid by UPI</strong>
          {claim.customerName ? ` (${claim.customerName})` : ''} · Ref {claim.upiRef}. Check the money in your UPI app before settling.
        </Alert>
      ))}
    </Stack>
  );
}

QrPaymentNote.propTypes = { note: PropTypes.object, selected: PropTypes.string, onChoose: PropTypes.func.isRequired, onUseRef: PropTypes.func.isRequired };
