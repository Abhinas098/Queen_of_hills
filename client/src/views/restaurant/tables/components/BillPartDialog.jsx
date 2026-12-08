import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Dialog from '@mui/material/Dialog';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import LocalBarRoundedIcon from '@mui/icons-material/LocalBarRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import RestaurantRoundedIcon from '@mui/icons-material/RestaurantRounded';

const GRADIENT = 'linear-gradient(135deg, #DE5A3D 0%, #D44E31 100%)';
const PARTS = [
  { key: 'food', title: 'Food bill', Icon: RestaurantRoundedIcon, color: '#d9531e' },
  { key: 'bar', title: 'Bar bill', Icon: LocalBarRoundedIcon, color: '#7c3aed' }
];

// A table with food and liquor gets two bills. Staff pick which one to take now.
export default function BillPartDialog({ parts, printed = {}, tableName, onPick, onClose }) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

  return (
    <Dialog open={Boolean(parts)} onClose={onClose} fullWidth maxWidth="xs" fullScreen={isMobile} PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}>
      <DialogTitle sx={{ p: 0 }}>
        <Box sx={{ background: GRADIENT, px: 3, py: 2.5 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Stack direction="row" spacing={2} alignItems="center">
              <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                <ReceiptLongRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
              </Box>
              <Box>
                <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>Two bills for this table</Typography>
                <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>{tableName ? `Table ${tableName}` : 'Food and bar'}</Typography>
              </Box>
            </Stack>
            <IconButton aria-label="Close" size="small" onClick={onClose} sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}>
              <CloseRoundedIcon fontSize="small" />
            </IconButton>
          </Stack>
        </Box>
      </DialogTitle>
      <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
        <Stack spacing={1.5} sx={{ pt: 2 }}>
          {PARTS.map(({ key, title, Icon, color }) => (
            <ButtonBase key={key} onClick={() => onPick(key)} sx={{ width: '100%', p: 2, borderRadius: 3, border: 1, borderColor: 'divider', bgcolor: '#fff', textAlign: 'left', justifyContent: 'flex-start', gap: 2, '&:hover': { borderColor: color } }}>
              <Box sx={{ width: 44, height: 44, borderRadius: 2, display: 'grid', placeItems: 'center', bgcolor: `${color}1a`, color }}>
                <Icon />
              </Box>
              <Box sx={{ flex: 1 }}>
                <Typography sx={{ fontWeight: 800 }}>
                  {title}
                  {printed[key] ? <Box component="span" sx={{ ml: 1, px: 0.9, py: 0.2, borderRadius: 1, bgcolor: 'rgba(22,163,74,0.1)', color: '#16A34A', fontSize: 11, fontWeight: 800 }}>Printed · {printed[key]}</Box> : null}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {parts?.[key].items} {parts?.[key].items === 1 ? 'item' : 'items'}
                </Typography>
              </Box>
              <Typography sx={{ fontWeight: 800 }}>₹{Number(parts?.[key].amount || 0).toLocaleString('en-IN')}</Typography>
            </ButtonBase>
          ))}
          <Typography variant="caption" color="text.secondary">
            The table stays open until both bills are paid. Amounts are before tax and discount.
          </Typography>
        </Stack>
      </DialogContent>
    </Dialog>
  );
}
