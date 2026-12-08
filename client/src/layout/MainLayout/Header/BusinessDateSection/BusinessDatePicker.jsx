import PropTypes from 'prop-types';
import { DatePicker } from '@mui/x-date-pickers/DatePicker';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';

// Loaded only when the business date is being corrected: the date picker is a large library and the
// header is on every page.
export default function BusinessDatePicker({ value, onChange, day }) {
  return (
    <LocalizationProvider dateAdapter={AdapterDayjs}>
      <DatePicker
        label="New Business Date"
        value={value}
        onChange={onChange}
        minDate={day}
        maxDate={day}
        slotProps={{ textField: { fullWidth: true, size: 'small' } }}
      />
    </LocalizationProvider>
  );
}

BusinessDatePicker.propTypes = { value: PropTypes.object, onChange: PropTypes.func.isRequired, day: PropTypes.object.isRequired };
