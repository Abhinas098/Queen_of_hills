import PropTypes from 'prop-types';
import { alpha, useTheme } from '@mui/material/styles';
import Box from '@mui/material/Box';
import List from '@mui/material/List';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { IconAlertTriangle, IconBellOff, IconCalendarEvent, IconChefHat, IconShoppingCart } from '@tabler/icons-react';

const TYPE_META = {
  'item-reorder': { color: '#DC2626', Icon: IconAlertTriangle },
  kds: { color: '#7C3AED', Icon: IconChefHat },
  'table-reservation': { color: '#0EA5E9', Icon: IconCalendarEvent },
  // Reserved for the online-order alert that will be switched on later.
  'online-order': { color: '#16A34A', Icon: IconShoppingCart }
};

function timeAgo(value) {
  if (!value) return '';
  const diff = Date.now() - new Date(value).getTime();
  if (!Number.isFinite(diff) || diff < 0) return '';
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.floor(hours / 24)} d ago`;
}

function NotificationList({ items = [], onOpen, emptyText = 'No notifications yet' }) {
  const theme = useTheme();

  if (!items.length) {
    return (
      <Box sx={{ px: 2, py: 4, textAlign: 'center' }}>
        <IconBellOff size={28} stroke={1.5} color={theme.palette.text.secondary} />
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
          {emptyText}
        </Typography>
      </Box>
    );
  }

  return (
    <List sx={{ width: '100%', maxWidth: { xs: 300, md: 360 }, py: 0 }}>
      {items.map((item) => {
        const meta = TYPE_META[item.type] || TYPE_META['item-reorder'];
        const { Icon } = meta;
        return (
          <Box
            key={item.id || item._id}
            sx={{
              borderBottom: '1px solid',
              borderColor: 'divider',
              bgcolor: item.read ? 'transparent' : alpha(meta.color, 0.06),
              '&:hover': { bgcolor: theme.palette.mode === 'dark' ? 'dark.900' : alpha(theme.palette.grey[200], 0.3) }
            }}
          >
            <ListItemButton dense alignItems="center" onClick={() => onOpen?.(item)} sx={{ py: 1.25, px: 2 }}>
              <ListItemIcon sx={{ minWidth: 38 }}>
                <Box
                  sx={{
                    width: 30,
                    height: 30,
                    borderRadius: 2,
                    display: 'grid',
                    placeItems: 'center',
                    bgcolor: alpha(meta.color, 0.12),
                    color: meta.color
                  }}
                >
                  <Icon size={17} stroke={1.7} />
                </Box>
              </ListItemIcon>
              <ListItemText
                primary={item.title}
                secondary={item.body}
                primaryTypographyProps={{ variant: 'subtitle2', fontWeight: item.read ? 500 : 700 }}
                secondaryTypographyProps={{ variant: 'caption', noWrap: true }}
                sx={{ my: 0, minWidth: 0 }}
              />
              <Stack alignItems="flex-end" spacing={0.5} sx={{ ml: 1, flexShrink: 0 }}>
                <Typography variant="caption" color="text.secondary" noWrap>
                  {timeAgo(item.createdAt)}
                </Typography>
                {!item.read && <Box sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: meta.color }} />}
              </Stack>
            </ListItemButton>
          </Box>
        );
      })}
    </List>
  );
}

NotificationList.propTypes = {
  items: PropTypes.arrayOf(
    PropTypes.shape({
      id: PropTypes.string,
      type: PropTypes.string,
      title: PropTypes.string,
      body: PropTypes.string,
      createdAt: PropTypes.string,
      read: PropTypes.bool
    })
  ),
  onOpen: PropTypes.func,
  emptyText: PropTypes.string
};

export default NotificationList;
