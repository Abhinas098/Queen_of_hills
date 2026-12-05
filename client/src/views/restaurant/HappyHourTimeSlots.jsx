import PropTypes from 'prop-types';

import AddRoundedIcon from '@mui/icons-material/AddRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';

import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';

const INPUT_SX = { '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } };

function TimeField({ label, ariaLabel, value, onChange }) {
  return (
    <Stack spacing={0.75} sx={{ flex: 1, minWidth: 0 }}>
      <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
        {label}
      </Typography>
      <TextField
        fullWidth
        type="time"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        sx={INPUT_SX}
        InputLabelProps={{ shrink: true }}
        inputProps={{ 'aria-label': ariaLabel }}
      />
    </Stack>
  );
}

TimeField.propTypes = {
  label: PropTypes.string.isRequired,
  ariaLabel: PropTypes.string.isRequired,
  value: PropTypes.string.isRequired,
  onChange: PropTypes.func.isRequired
};

// The daily time slots of an offer. There is always at least one.
export default function HappyHourTimeSlots({ slots, onChange }) {
  const several = slots.length > 1;
  const overnight = slots.some(({ startTime, endTime }) => startTime && endTime && startTime > endTime);

  const setTime = (index, field) => (value) => onChange(slots.map((slot, i) => (i === index ? { ...slot, [field]: value } : slot)));

  return (
    <Stack spacing={1.5} alignItems="flex-start">
      {slots.map((slot, index) => {
        const suffix = several ? ` ${index + 1}` : '';
        return (
          // Slots have no id, and the inputs are fully controlled, so the position is a safe key.
          <Stack key={index} direction="row" spacing={{ xs: 1, sm: 2 }} alignItems="flex-end" sx={{ width: '100%' }}>
            <TimeField
              label={`Start Time${suffix} *`}
              ariaLabel={`Start Time${suffix}`}
              value={slot.startTime}
              onChange={setTime(index, 'startTime')}
            />
            <TimeField
              label={`End Time${suffix} *`}
              ariaLabel={`End Time${suffix}`}
              value={slot.endTime}
              onChange={setTime(index, 'endTime')}
            />
            {several && (
              <IconButton
                color="error"
                onClick={() => onChange(slots.filter((_, i) => i !== index))}
                aria-label={`Remove time${suffix}`}
                sx={{ mb: 0.75 }}
              >
                <DeleteOutlineRoundedIcon fontSize="small" />
              </IconButton>
            )}
          </Stack>
        );
      })}
      <Button
        size="small"
        startIcon={<AddRoundedIcon />}
        onClick={() => onChange([...slots, { startTime: '', endTime: '' }])}
        sx={{ borderRadius: 2 }}
      >
        Add Time
      </Button>
      {overnight && (
        <Alert severity="info" sx={{ width: '100%' }}>
          A time that ends before it starts runs past midnight, into the next day.
        </Alert>
      )}
    </Stack>
  );
}

HappyHourTimeSlots.propTypes = {
  slots: PropTypes.arrayOf(PropTypes.shape({ startTime: PropTypes.string, endTime: PropTypes.string })).isRequired,
  onChange: PropTypes.func.isRequired
};
