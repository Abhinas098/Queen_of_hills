import PropTypes from 'prop-types';
import { useState } from 'react';

import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import ZoomInRoundedIcon from '@mui/icons-material/ZoomInRounded';
import Button from '@mui/material/Button';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';

import { DEFAULT_TABLE_ZOOM, TABLE_ZOOMS } from '../useTableZoom';

export default function TableZoomButton({ zoom, onChange }) {
  const [anchor, setAnchor] = useState(null);

  return (
    <>
      <Button
        variant="outlined"
        aria-label="Table size"
        title="Table size"
        startIcon={<ZoomInRoundedIcon sx={{ fontSize: 16 }} />}
        onClick={(event) => setAnchor(event.currentTarget)}
        sx={{
          minWidth: 0,
          flexShrink: 0,
          borderRadius: '20px',
          px: 1.2,
          py: 0.4,
          fontSize: '0.72rem',
          fontWeight: 800,
          color: '#DE5A3D',
          borderColor: '#FED7AA',
          bgcolor: '#FFF7ED',
          '&:hover': { borderColor: '#DE5A3D', bgcolor: '#FFF3EE' }
        }}
      >
        {zoom}%
      </Button>
      <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}>
        {TABLE_ZOOMS.map((value) => (
          <MenuItem
            key={value}
            selected={value === zoom}
            onClick={() => {
              onChange(value);
              setAnchor(null);
            }}
            sx={{ minWidth: 150 }}
          >
            <ListItemIcon>{value === zoom && <CheckRoundedIcon fontSize="small" />}</ListItemIcon>
            <ListItemText primary={`${value}%`} secondary={value === DEFAULT_TABLE_ZOOM ? 'Default' : null} />
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}

TableZoomButton.propTypes = {
  zoom: PropTypes.number.isRequired,
  onChange: PropTypes.func.isRequired
};
