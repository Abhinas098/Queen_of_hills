import PropTypes from 'prop-types';
import { useEffect, useRef, useState } from 'react';

import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import ErrorRoundedIcon from '@mui/icons-material/ErrorRounded';
import CircularProgress from '@mui/material/CircularProgress';
import InputAdornment from '@mui/material/InputAdornment';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';

import { validateGstin } from '../utils/gstin';
import { fetchGstDetails } from '../api/gst';

// onAutoFill (2026-07-30) — optional. When provided, a checksum-valid GSTIN triggers a debounced
// server lookup (Hotel/Restaurant/Banquet all share this one component, so wiring it here covers
// every dialog at once instead of duplicating the fetch-on-valid-GSTIN logic per dialog). Silent
// on any failure/unavailable — the field always still works as a plain validated GSTIN input even
// when the lookup can't run (tenant hasn't configured a provider, provider down, GSTIN not found).
export default function GstinField({ value, onChange, onAutoFill = null, disabled = false, required = false, label = 'GSTIN', size = 'small', sx = {}, ...rest }) {
  const [touched, setTouched] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [fetchedOk, setFetchedOk] = useState(false);
  const lastFetchedRef = useRef('');

  const { valid, error } = validateGstin(value);
  const hasValue   = (value || '').length > 0;
  const len        = (value || '').length;
  const showError  = hasValue && !valid && !!error && (touched || len === 15);
  const showOk     = valid;

  useEffect(() => {
    if (!onAutoFill || !valid) return;
    const gstin = (value || '').toUpperCase();
    if (gstin === lastFetchedRef.current) return;

    const timer = setTimeout(async () => {
      lastFetchedRef.current = gstin;
      setFetching(true);
      setFetchedOk(false);
      try {
        const res = await fetchGstDetails(gstin);
        if (res?.found && res?.data) {
          onAutoFill(res.data);
          setFetchedOk(true);
        }
      } catch {
        // Silent — plain manual entry remains fully usable.
      } finally {
        setFetching(false);
      }
    }, 500);

    return () => clearTimeout(timer);
  }, [value, valid, onAutoFill]);

  const handleChange = (e) => {
    const filtered = e.target.value.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 15);
    if (filtered !== lastFetchedRef.current) setFetchedOk(false);
    onChange({ ...e, target: { ...e.target, value: filtered } });
  };

  const helperText = (() => {
    if (showError) return error;
    if (required && touched && !hasValue) return 'Required';
    return `${len}/15`;
  })();

  return (
    <TextField
      {...rest}
      label={label}
      size={size}
      value={value || ''}
      onChange={handleChange}
      onBlur={() => setTouched(true)}
      disabled={disabled}
      required={required}
      error={showError || (required && touched && !hasValue)}
      helperText={helperText}
      inputProps={{ maxLength: 15, style: { letterSpacing: '0.08em', fontFamily: 'monospace' } }}
      InputProps={{
        endAdornment: hasValue ? (
          <InputAdornment position="end">
            {fetching
              ? <CircularProgress size={16} />
              : fetchedOk
                ? (
                  <Tooltip title="Details auto-filled from GSTIN" arrow>
                    <CheckCircleRoundedIcon sx={{ fontSize: 18, color: '#16A34A' }} />
                  </Tooltip>
                )
                : showOk
                  ? <CheckCircleRoundedIcon sx={{ fontSize: 18, color: '#16A34A' }} />
                  : (touched || len === 15)
                    ? <ErrorRoundedIcon sx={{ fontSize: 18, color: '#ef4444' }} />
                    : null}
          </InputAdornment>
        ) : undefined,
      }}
      sx={sx}
    />
  );
}

GstinField.propTypes = {
  value:      PropTypes.string.isRequired,
  onChange:   PropTypes.func.isRequired,
  // Called with { legalName, tradeName, address, state, stateCode, pincode } once a checksum-valid
  // GSTIN resolves to a real company. Omit this prop entirely to keep a GstinField as a plain
  // validated input with no auto-fetch (e.g. read-only display contexts).
  onAutoFill: PropTypes.func,
  disabled:   PropTypes.bool,
  required:   PropTypes.bool,
  label:      PropTypes.string,
  size:       PropTypes.string,
  sx:         PropTypes.object,
};
