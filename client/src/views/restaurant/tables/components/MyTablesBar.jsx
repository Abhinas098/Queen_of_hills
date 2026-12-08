import PropTypes from 'prop-types';

import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';

// Shown to a waiter above the floor: their own tables, or all of them.
export default function MyTablesBar({ mine, total, onlyMine, onChange }) {
  const chip = (label, selected, value) => (
    <Chip
      label={label}
      onClick={() => onChange(value)}
      color={selected ? 'primary' : 'default'}
      variant={selected ? 'filled' : 'outlined'}
      sx={{ fontWeight: 800 }}
    />
  );

  return (
    <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap sx={{ mb: 1.25 }}>
      {mine > 0 ? (
        <>
          {chip(`My tables · ${mine}`, onlyMine, true)}
          {chip(`All tables · ${total}`, !onlyMine, false)}
        </>
      ) : (
        <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 600 }}>
          No tables are assigned to you yet, so you see all of them.
        </Typography>
      )}
    </Stack>
  );
}

MyTablesBar.propTypes = {
  mine: PropTypes.number.isRequired,
  total: PropTypes.number.isRequired,
  onlyMine: PropTypes.bool.isRequired,
  onChange: PropTypes.func.isRequired
};
