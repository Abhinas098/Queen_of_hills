import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

// material-ui
import { useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import Avatar from '@mui/material/Avatar';
import Badge from '@mui/material/Badge';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CardActions from '@mui/material/CardActions';
import Chip from '@mui/material/Chip';
import ClickAwayListener from '@mui/material/ClickAwayListener';
import Paper from '@mui/material/Paper';
import Popper from '@mui/material/Popper';
import Stack from '@mui/material/Stack';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import Typography from '@mui/material/Typography';
import { useSnackbar } from 'notistack';

// project imports
import { ThemeMode } from 'config';
import useAuth from '../../../../hooks/useAuth';
import { hasAnyPermission } from '../../../../utils/accessControl';
import MainCard from '../../../../ui-component/cards/MainCard';
import Transitions from '../../../../ui-component/extended/Transitions';
import { fetchNotifications, markAllNotificationsRead, markNotificationRead } from '../../../../api/notifications';
import NotificationList from './NotificationList';
import { notificationTarget } from './targets';

import { IconBell } from '@tabler/icons-react';

const POLL_MS = 60 * 1000;

// ==============================|| NOTIFICATION INBOX ||============================== //

export default function NotificationSection() {
  const theme = useTheme();
  const downMD = useMediaQuery(theme.breakpoints.down('md'));
  const navigate = useNavigate();
  const { user, modules, printConfig } = useAuth();
  const { enqueueSnackbar } = useSnackbar();

  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState('unread');
  const [items, setItems] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [readCount, setReadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const anchorRef = useRef(null);
  const prevOpen = useRef(open);
  const requestId = useRef(0);

  const canManage = hasAnyPermission(user, 'communication-settings');

  const load = useCallback(async () => {
    requestId.current += 1;
    const id = requestId.current;
    try {
      const result = await fetchNotifications({ status: tab });
      if (id !== requestId.current) return; // a newer load (other tab) has taken over
      // A server without the tabs ignores `status`, so filter here as well.
      setItems(result.items.filter((row) => Boolean(row.read) === (tab === 'read')));
      setUnreadCount(result.unreadCount);
      setReadCount(result.readCount);
    } catch {
      // A transient failure must never break the header — the next poll retries.
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [tab]);

  useEffect(() => {
    load();
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [load]);

  useEffect(() => {
    if (prevOpen.current === true && open === false) anchorRef.current?.focus();
    prevOpen.current = open;
  }, [open]);

  const handleToggle = () => {
    if (!open) load();
    setOpen((prevOpen) => !prevOpen);
  };

  const handleTab = (event, next) => {
    if (next === tab) return;
    setItems([]);
    setLoading(true);
    setTab(next);
  };

  const handleClose = (event) => {
    if (anchorRef.current && anchorRef.current.contains(event.target)) return;
    setOpen(false);
  };

  const handleRead = async (item) => {
    try {
      await markNotificationRead(item.id);
      setItems((current) => current.filter((row) => row.id !== item.id)); // it moves to the Read tab
      setUnreadCount((count) => Math.max(0, count - 1));
      setReadCount((count) => count + 1);
    } catch {
      // Keep the unread state on screen; the next poll restores it from the server.
    }
  };

  // Tapping an alert marks it read and opens the screen it is about.
  const handleOpen = (item) => {
    if (!item.read) handleRead(item);
    const path = notificationTarget(item, { user, modules, printConfig });
    if (!path) {
      enqueueSnackbar('You do not have access to the screen for this alert', { variant: 'info' });
      return;
    }
    setOpen(false);
    navigate(path, { state: { notification: { type: item.type, data: item.data || {} } } });
  };

  const handleReadAll = async () => {
    try {
      await markAllNotificationsRead();
      setUnreadCount(0);
      await load();
    } catch {
      // Next poll restores from the server.
    }
  };

  return (
    <Box sx={{ ml: { xs: 0.5, md: 1 } }}>
      <Badge badgeContent={unreadCount || null} color="error" overlap="circular" ref={anchorRef} max={99}>
        <Avatar
          variant="rounded"
          sx={{
            ...theme.typography.commonAvatar,
            ...theme.typography.mediumAvatar,
            transition: 'all .2s ease-in-out',
            bgcolor: theme.palette.mode === ThemeMode.DARK ? 'dark.main' : 'secondary.light',
            color: theme.palette.mode === ThemeMode.DARK ? 'warning.dark' : 'secondary.dark',
            '&[aria-controls="notification-list"],&:hover': {
              bgcolor: theme.palette.mode === ThemeMode.DARK ? 'warning.dark' : 'secondary.dark',
              color: 'secondary.light'
            }
          }}
          aria-controls={open ? 'notification-list' : undefined}
          aria-haspopup="true"
          onClick={handleToggle}
          color="inherit"
        >
          <IconBell stroke={1.5} size="20px" />
        </Avatar>
      </Badge>

      <Popper
        placement={downMD ? 'bottom' : 'bottom-end'}
        open={open}
        anchorEl={anchorRef.current}
        role={undefined}
        transition
        disablePortal
        modifiers={[{ name: 'offset', options: { offset: [downMD ? 5 : 0, 16] } }]}
        sx={{ zIndex: 1400 }}
      >
        {({ TransitionProps }) => (
          <ClickAwayListener onClickAway={handleClose}>
            <Transitions position={downMD ? 'top' : 'top-right'} in={open} {...TransitionProps}>
              <Paper>
                {open && (
                  <MainCard border={false} elevation={16} content={false} boxShadow shadow={theme.shadows[16]}>
                    <Box sx={{ p: 2, pb: 1 }}>
                      <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1} flexWrap="wrap">
                        <Stack direction="row" alignItems="center" spacing={1}>
                          <Typography variant="subtitle1" fontWeight={700}>
                            Notifications
                          </Typography>
                          <Chip size="small" label={unreadCount} color={unreadCount ? 'error' : 'default'} variant="outlined" />
                        </Stack>
                        {unreadCount > 0 && (
                          <Button size="small" onClick={handleReadAll} sx={{ borderRadius: 2, textTransform: 'none' }}>
                            Mark all as read
                          </Button>
                        )}
                      </Stack>
                    </Box>

                    <Tabs value={tab} onChange={handleTab} variant="fullWidth" sx={{ borderBottom: '1px solid', borderColor: 'divider' }}>
                      <Tab value="unread" label={`Unread (${unreadCount})`} sx={{ textTransform: 'none', minHeight: 40 }} />
                      <Tab value="read" label={`Read (${readCount})`} sx={{ textTransform: 'none', minHeight: 40 }} />
                    </Tabs>

                    <Box
                      id="notification-list"
                      sx={{
                        width: { xs: 300, md: 360 },
                        maxHeight: 'calc(100vh - 240px)',
                        overflowY: 'auto',
                        overflowX: 'hidden',
                        '&::-webkit-scrollbar': { width: 5 },
                        '&::-webkit-scrollbar-thumb': { borderRadius: 4, bgcolor: 'grey.400' }
                      }}
                    >
                      {loading && !items.length ? (
                        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', px: 2, py: 3 }}>
                          Loading notifications…
                        </Typography>
                      ) : (
                        <NotificationList
                          items={items}
                          onOpen={handleOpen}
                          emptyText={tab === 'unread' ? 'No unread notifications' : 'No read notifications'}
                        />
                      )}
                    </Box>

                    {canManage && (
                      <CardActions sx={{ p: 1.25, justifyContent: 'center' }}>
                        <Button
                          size="small"
                          disableElevation
                          onClick={() => {
                            setOpen(false);
                            navigate('/notification-settings');
                          }}
                        >
                          Notification settings
                        </Button>
                      </CardActions>
                    )}
                  </MainCard>
                )}
              </Paper>
            </Transitions>
          </ClickAwayListener>
        )}
      </Popper>
    </Box>
  );
}
