import PropTypes from 'prop-types';
// material-ui
import { alpha, useTheme } from '@mui/material/styles';
import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Grid from '@mui/material/Grid';
import Typography from '@mui/material/Typography';

export default function HoverSocialCard({ primary, secondary, iconPrimary, color, valueColor }) {
  const theme = useTheme();
  const IconPrimary = iconPrimary;
  const primaryIcon = iconPrimary ? <IconPrimary fontSize="large" /> : null;
  const baseColor = color
    ? color.split('.').reduce((acc, key) => (acc && acc[key] ? acc[key] : null), theme.palette)
    : theme.palette.primary.main;
  const mainColor = baseColor || theme.palette.primary.main;
  const secondaryColor = valueColor || theme.palette.warning.light || '#FFE082';

  return (
    <Card
      sx={{
        position: 'relative',
        overflow: 'hidden',
        color: '#fff',
        borderRadius: '24px',

        background: `linear-gradient(135deg, ${alpha(mainColor, 0.95)} 0%, ${alpha(mainColor, 0.65)} 100%)`,
        border: `1px solid ${alpha(mainColor, 0.4)}`,
        boxShadow: `0 14px 28px -18px ${alpha(mainColor, 0.8)}`,
        transition: 'transform .2s ease, box-shadow .2s ease',
        '&:hover': {
          transform: 'translateY(-2px)',
          boxShadow: `0 18px 36px -18px ${alpha(mainColor, 0.9)}`
        },
        '&:hover svg': {
          opacity: '1',
          transform: 'scale(1.1)'
        }
      }}
    >
      <Box
        sx={{
          position: 'absolute',
          inset: 0,
          opacity: 0.2,
          background:
            'radial-gradient(circle at 20% 20%, rgba(255,255,255,0.45), transparent 55%), radial-gradient(circle at 80% 0%, rgba(255,255,255,0.35), transparent 50%)'
        }}
      />
      <CardContent sx={{ textAlign: 'center', position: 'relative', zIndex: 1 }}>
        <Typography
          variant="body2"
          sx={{
            position: 'absolute',
            right: 15,
            top: 25,
            color: '#fff',
            '&> svg': {
              width: 40,
              height: 40,
              opacity: '0.4',
              transition: 'all .3s ease-in-out'
            }
          }}
        >
          {primaryIcon}
        </Typography>
        <Grid container spacing={0} sx={{ justifyContent: 'center' }}>
          <Grid size={12}>
            <Typography variant="h2" sx={{ letterSpacing: 0.3, color: secondaryColor }}>
              {secondary}
            </Typography>
          </Grid>
          <Grid size={12}>
            <Typography variant="h5" color="inherit" sx={{ opacity: 0.95 }}>
              {primary}
            </Typography>
          </Grid>
        </Grid>
      </CardContent>
    </Card>
  );
}

HoverSocialCard.propTypes = {
  primary: PropTypes.any,
  secondary: PropTypes.any,
  iconPrimary: PropTypes.any,
  color: PropTypes.any,
  valueColor: PropTypes.any
};
