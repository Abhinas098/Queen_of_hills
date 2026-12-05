import { useEffect, useState } from 'react';

import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded';
import EmailRoundedIcon from '@mui/icons-material/EmailRounded';
import HeadsetMicRoundedIcon from '@mui/icons-material/HeadsetMicRounded';
import PhoneRoundedIcon from '@mui/icons-material/PhoneRounded';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import Dialog from '@mui/material/Dialog';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';

import { fetchSupportContact } from '../../../../api/supportContact';
import useAuth from '../../../../hooks/useAuth';

export default function SupportCard() {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const { user, isLoggedIn } = useAuth();
  const [contact, setContact] = useState(null);
  const [open, setOpen] = useState(false);

  // This widget calls a TENANT-scoped endpoint (isAuth looks the caller up in a tenant's own
  // Users collection). A platform Super Admin or Group Admin is not a tenant user — calling it
  // for them 401s, and the axios interceptor's 401 handler does a full page reload to /login,
  // which re-mounts this component and fires the same failing call again: an infinite reload
  // loop (the "flickering admin panel" bug, 2026-11-13, agent.md). Skip entirely for those roles.
  const isTenantUser = isLoggedIn && user && !user.isSuperAdmin && !user.isGroupAdmin;

  useEffect(() => {
    if (!isTenantUser) return;
    let active = true;
    fetchSupportContact()
      .then((data) => { if (active) setContact(data); })
      .catch(() => {});
    return () => { active = false; };
  }, [isTenantUser]);

  if (!isTenantUser) return null;
  const hasAnyMethod = contact && (contact.phone || contact.email || contact.whatsapp);
  if (!contact?.enabled || !hasAnyMethod) return null;

  return (
    <>
      <ButtonBase
        onClick={() => setOpen(true)}
        sx={{
          width: '100%',
          borderRadius: 3,
          p: 1.75,
          mt: 1,
          textAlign: 'left',
          bgcolor: 'rgba(249,115,22,0.12)',
          border: '1px solid rgba(249,115,22,0.25)',
          transition: 'background-color .15s',
          '&:hover': { bgcolor: 'rgba(249,115,22,0.2)' },
        }}
      >
        <Stack direction="row" spacing={1.5} alignItems="center" sx={{ width: '100%' }}>
          <Box
            sx={{
              width: 38, height: 38, borderRadius: 2.5, flexShrink: 0,
              background: 'linear-gradient(135deg, #F97316 0%, #EA580C 100%)',
              display: 'grid', placeItems: 'center',
            }}
          >
            <HeadsetMicRoundedIcon sx={{ color: '#fff', fontSize: 20 }} />
          </Box>
          <Box sx={{ minWidth: 0, flexGrow: 1 }}>
            <Typography sx={{ color: '#fff', fontWeight: 700, fontSize: 13.5, lineHeight: 1.3 }}>
              Need Help?
            </Typography>
            <Typography sx={{ color: 'rgba(255,255,255,0.65)', fontSize: 12 }}>
              Contact Support
            </Typography>
          </Box>
          <ChevronRightRoundedIcon sx={{ color: 'rgba(255,255,255,0.5)' }} fontSize="small" />
        </Stack>
      </ButtonBase>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        maxWidth="xs"
        fullWidth
        fullScreen={isMobile}
        PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}
      >
        <DialogTitle sx={{ p: 0 }}>
          <Box sx={{ background: 'linear-gradient(135deg, #F97316 0%, #EA580C 100%)', px: 3, py: 2.5 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Stack direction="row" spacing={2} alignItems="center">
                <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                  <HeadsetMicRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
                </Box>
                <Box>
                  <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>Contact Support</Typography>
                  <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>We're here to help</Typography>
                </Box>
              </Stack>
              <IconButton size="small" onClick={() => setOpen(false)}
                sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}>
                <CloseRoundedIcon fontSize="small" />
              </IconButton>
            </Stack>
          </Box>
        </DialogTitle>
        <DialogContent sx={{ p: 3, bgcolor: 'grey.50' }}>
          <Stack spacing={1.5}>
            {contact.phone && (
              <Button
                component="a"
                href={`tel:${contact.phone.replace(/\s+/g, '')}`}
                variant="outlined"
                startIcon={<PhoneRoundedIcon />}
                sx={{ borderRadius: 2, textTransform: 'none', justifyContent: 'flex-start', py: 1.2 }}
              >
                {contact.phone}
              </Button>
            )}
            {contact.email && (
              <Button
                component="a"
                href={`mailto:${contact.email}`}
                variant="outlined"
                startIcon={<EmailRoundedIcon />}
                sx={{ borderRadius: 2, textTransform: 'none', justifyContent: 'flex-start', py: 1.2 }}
              >
                {contact.email}
              </Button>
            )}
            {contact.whatsapp && (
              <Button
                component="a"
                href={`https://wa.me/${contact.whatsapp}`}
                target="_blank"
                rel="noopener noreferrer"
                variant="outlined"
                color="success"
                startIcon={<WhatsAppIcon />}
                sx={{ borderRadius: 2, textTransform: 'none', justifyContent: 'flex-start', py: 1.2 }}
              >
                WhatsApp
              </Button>
            )}
          </Stack>
        </DialogContent>
      </Dialog>
    </>
  );
}
