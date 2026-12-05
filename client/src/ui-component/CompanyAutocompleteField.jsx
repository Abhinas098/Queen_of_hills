import { useState } from 'react';
import PropTypes from 'prop-types';

import Autocomplete from '@mui/material/Autocomplete';
import TextField from '@mui/material/TextField';

// Company Master search/auto-suggest (2026-08-15, agent.md) — used in Reservation dialogs so
// staff can search + pick an existing Company Master record instead of retyping billing details
// every time, while still allowing a brand-new/one-off company to be typed freely (freeSolo — the
// manual-entry path already in use across every hotel booking dialog must keep working unchanged,
// same "additive, not a replacement" convention GST auto-lookup already established here).
//
// `onChange` mirrors a plain TextField's onChange shape ({ target: { value } }) so call sites can
// keep using their existing setField('companyName', e.target.value) handlers unmodified — same
// idiom GstinField already uses. `onSelectCompany` fires ONLY when a real Company Master record
// is picked (not on free typing), carrying the full record so the caller can spread its
// address/gstin/state/stateCode/pincode into the rest of the form, same pattern as GstinField's
// own onAutoFill.
//
// restrictToMaster (2026-10-22, agent.md) — tenant's enforceCompanyMaster toggle. When true, free
// typing a brand-new name is blocked entirely: freeSolo turns off and the typed search text is
// kept in LOCAL state only, never forwarded to onChange (so committed companyName can only ever
// come from onSelectCompany, i.e. a real Company Master pick). This is exactly the staff behavior
// that produced Sinclairs' 251+ inconsistent companyName spellings — each a new duplicate Tally
// ledger — so locking it is additive protection, not a redesign of the field's normal (false) mode.
export default function CompanyAutocompleteField({ value, onChange, onSelectCompany, companies, disabled, restrictToMaster, sx, ...rest }) {
  const [searchText, setSearchText] = useState('');

  if (restrictToMaster) {
    return (
      <Autocomplete
        fullWidth
        disabled={disabled}
        options={companies || []}
        getOptionLabel={(opt) => (typeof opt === 'string' ? opt : opt?.name || '')}
        isOptionEqualToValue={(opt, val) => opt?._id === val?._id}
        inputValue={value ? value : searchText}
        onInputChange={(e, newInputValue, reason) => {
          if (reason === 'input') {
            setSearchText(newInputValue);
            // Clears a previously-selected committed value once staff starts typing again, so the
            // field doesn't silently keep stale companyName while showing a different search term.
            if (value) onChange({ target: { value: '' } });
          }
        }}
        onChange={(e, newValue) => {
          if (newValue && typeof newValue === 'object') {
            setSearchText('');
            onChange({ target: { value: newValue.name || '' } });
            onSelectCompany?.(newValue);
          } else if (newValue === null) {
            setSearchText('');
            onChange({ target: { value: '' } });
          }
        }}
        renderInput={(params) => (
          <TextField {...params} {...rest} placeholder="Search Company Master…" sx={sx} />
        )}
      />
    );
  }

  return (
    <Autocomplete
      freeSolo
      fullWidth
      disabled={disabled}
      options={companies || []}
      getOptionLabel={(opt) => (typeof opt === 'string' ? opt : opt?.name || '')}
      isOptionEqualToValue={(opt, val) => opt?._id === val?._id}
      inputValue={value || ''}
      onInputChange={(e, newInputValue, reason) => {
        if (reason === 'input') onChange({ target: { value: newInputValue } });
      }}
      onChange={(e, newValue) => {
        if (newValue && typeof newValue === 'object') {
          onChange({ target: { value: newValue.name || '' } });
          onSelectCompany?.(newValue);
        } else if (newValue === null) {
          onChange({ target: { value: '' } });
        }
      }}
      renderInput={(params) => (
        <TextField {...params} {...rest} placeholder="Type or select a company…" sx={sx} />
      )}
    />
  );
}

CompanyAutocompleteField.propTypes = {
  value:           PropTypes.string.isRequired,
  onChange:        PropTypes.func.isRequired,
  // Called with the full HotelCompany record ({ name, gstin, address, state, stateCode, pincode,
  // contactPerson, phone, email, ... }) when an existing Company Master entry is selected.
  onSelectCompany: PropTypes.func,
  companies:       PropTypes.array,
  disabled:        PropTypes.bool,
  // Tenant's enforceCompanyMaster flag — see comment above.
  restrictToMaster: PropTypes.bool,
  sx:              PropTypes.object,
};

CompanyAutocompleteField.defaultProps = {
  onSelectCompany: null,
  companies: [],
  disabled: false,
  restrictToMaster: false,
  sx: {},
};
