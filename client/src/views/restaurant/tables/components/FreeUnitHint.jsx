import PropTypes from 'prop-types';

import AddRoundedIcon from '@mui/icons-material/AddRounded';
import CardGiftcardRoundedIcon from '@mui/icons-material/CardGiftcardRounded';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';

// Shown under an order line when Buy X Get Y has a free unit that is not on the order yet. It names
// the item, so staff know what the button adds.
export default function FreeUnitHint({ name, free, onAdd }) {
  return (
    <Stack
      direction="row"
      alignItems="center"
      justifyContent="space-between"
      flexWrap="wrap"
      useFlexGap
      spacing={1}
      sx={{ px: 1.25, py: 1, bgcolor: '#F0FDF4', borderTop: '1px dashed #86EFAC' }}
    >
      <Stack direction="row" alignItems="center" spacing={1} sx={{ minWidth: 0, flex: '1 1 160px' }}>
        <CardGiftcardRoundedIcon sx={{ fontSize: 20, color: '#15803D' }} />
        <Box sx={{ minWidth: 0 }}>
          <Typography sx={{ fontSize: 13, fontWeight: 800, color: '#166534' }}>
            {free} free item{free > 1 ? 's' : ''} available
          </Typography>
          <Typography sx={{ fontSize: 12, fontWeight: 600, color: '#334155', wordBreak: 'break-word' }}>
            {name} (adds 1 each time)
          </Typography>
        </Box>
      </Stack>
      <Button
        size="small"
        variant="contained"
        startIcon={<AddRoundedIcon />}
        onClick={onAdd}
        aria-label={`Add 1 free ${name}`}
        // The theme gives contained buttons dark text, so the colour is set here.
        sx={{ ml: 'auto', borderRadius: 2, fontWeight: 800, color: '#fff', bgcolor: '#15803D', '&:hover': { color: '#fff', bgcolor: '#166534' } }}
      >
        Add 1 Free
      </Button>
    </Stack>
  );
}

FreeUnitHint.propTypes = {
  name: PropTypes.string,
  free: PropTypes.number.isRequired,
  onAdd: PropTypes.func.isRequired
};
