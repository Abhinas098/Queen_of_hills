import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import EmailRoundedIcon from '@mui/icons-material/EmailRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';

const BENEFITS = ['Automated Bill Sharing', 'Instant Notifications', 'Professional Communication'];

// Decorative side panel (hidden on mobile) — no functional state, purely explains why connecting
// a WhatsApp number + email account here is worth doing.
export default function CommunicationBenefitsPanel() {
  return (
    <Box
      sx={{
        height: '100%',
        borderRadius: '20px',
        p: 3,
        background: 'linear-gradient(160deg, #EEF2FF 0%, #F5F3FF 55%, #ECFDF5 100%)',
        border: '1px solid #EEF2F6',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        minHeight: 320
      }}
    >
      <Stack direction="row" spacing={1.5} justifyContent="center" sx={{ mb: 3 }}>
        <Box
          sx={{
            width: 56,
            height: 56,
            borderRadius: '50%',
            bgcolor: '#25D366',
            display: 'grid',
            placeItems: 'center',
            boxShadow: '0 10px 24px -6px rgba(37,211,102,0.55)'
          }}
        >
          <WhatsAppIcon sx={{ fontSize: 28, color: '#fff' }} />
        </Box>
        <Box
          sx={{
            width: 56,
            height: 56,
            borderRadius: '50%',
            bgcolor: '#2563EB',
            display: 'grid',
            placeItems: 'center',
            boxShadow: '0 10px 24px -6px rgba(37,99,235,0.55)',
            mt: 2
          }}
        >
          <EmailRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
        </Box>
      </Stack>

      <Box>
        <Typography sx={{ fontSize: '1.3rem', fontWeight: 800, color: '#1E1B4B', textAlign: 'center' }}>
          Stay Connected with Your Guests
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'center', mt: 0.5, mb: 2.5 }}>
          Send bills, reports and important notifications via WhatsApp &amp; Email.
        </Typography>

        <Stack spacing={1.25}>
          {BENEFITS.map((b) => (
            <Stack key={b} direction="row" spacing={1.25} alignItems="center">
              <Box
                sx={{
                  width: 24,
                  height: 24,
                  borderRadius: '50%',
                  bgcolor: '#fff',
                  display: 'grid',
                  placeItems: 'center',
                  flexShrink: 0,
                  boxShadow: '0 2px 6px -1px rgba(15,23,42,0.15)'
                }}
              >
                <CheckCircleRoundedIcon sx={{ fontSize: 16, color: '#6D28D9' }} />
              </Box>
              <Typography sx={{ fontSize: 13.5, fontWeight: 600, color: '#334155' }}>{b}</Typography>
            </Stack>
          ))}
        </Stack>
      </Box>
    </Box>
  );
}
