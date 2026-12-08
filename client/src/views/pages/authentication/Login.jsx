import { Link, useSearchParams } from 'react-router-dom';
import { useEffect, useState } from 'react';

import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';

// project imports
import ViewOnlyAlert from './ViewOnlyAlert';
import AuthFooter from '../../../ui-component/cards/AuthFooter';

import logoMark from '../../../assets/images/serveops-mark.svg';
import heroPhoto from '../../../assets/images/auth/login-hero.png';

import useAuth from '../../../hooks/useAuth';
import { LanguageSwitcher } from '../../../i18n';
import { APP_AUTH } from 'config';

// assets
import RestaurantMenuRoundedIcon from '@mui/icons-material/RestaurantMenuRounded';
import HotelRoundedIcon from '@mui/icons-material/HotelRounded';
import CelebrationRoundedIcon from '@mui/icons-material/CelebrationRounded';
import DinnerDiningOutlinedIcon from '@mui/icons-material/DinnerDiningOutlined';

// A mapping of auth types to dynamic imports
const authLoginImports = {
  firebase: () => import('./firebase/AuthLogin'),
  jwt: () => import('./jwt/AuthLogin'),
  aws: () => import('./aws/AuthLogin'),
  auth0: () => import('./auth0/AuthLogin'),
  supabase: () => import('./supabase/AuthLogin')
};

const MODULES = [
  {
    key: 'restaurant',
    label: 'Restaurant',
    blurb: 'Manage orders, tables & dining',
    icon: RestaurantMenuRoundedIcon,
    chipBg: '#FCE4E8',
    chipColor: '#E54C6A'
  },
  {
    key: 'hotel',
    label: 'Hotel',
    blurb: 'Handle rooms, guests & stays',
    icon: HotelRoundedIcon,
    chipBg: '#DCEAFB',
    chipColor: '#2F7FE0'
  },
  {
    key: 'banquet',
    label: 'Banquet',
    blurb: 'Plan events & manage bookings',
    icon: CelebrationRoundedIcon,
    chipBg: '#EDE3FB',
    chipColor: '#9333EA'
  }
];

// Design tokens
const TOKENS = {
  primary: '#6D28D9',
  secondary: '#9333EA',
  accent: '#D946EF',
  textPrimary: '#15172B',
  textSecondary: '#64748B',
  pageBg: '#F7F5FC',
  cardBg: '#FFFFFF',
  inputBg: '#F8F8FC',
  borderColor: '#E8E5F0',
  radiusCard: '22px',
  radiusInput: '14px',
  radiusButton: '12px',
  fontFamily: "'Inter', sans-serif"
};

const GRADIENT = `linear-gradient(135deg, ${TOKENS.primary} 0%, ${TOKENS.secondary} 55%, ${TOKENS.accent} 100%)`;

function SquiggleUnderline({ color, width = 110, sx }) {
  return (
    <Box
      component="svg"
      viewBox="0 0 110 14"
      sx={{ width, height: 14, display: 'block', ...sx }}
    >
      <path
        d="M2 9 C 20 2, 40 2, 55 7 S 90 13, 108 5"
        fill="none"
        stroke={color}
        strokeWidth={3}
        strokeLinecap="round"
      />
    </Box>
  );
}

function BrandMark({ textColor = TOKENS.textPrimary, size = 40 }) {
  return (
    <Stack direction="row" spacing={1.25} alignItems="center">
      <Box component="img" src={logoMark} alt="ServeOps" sx={{ width: size, height: size, objectFit: 'contain' }} />
      <Box>
        <Typography
          sx={{ fontFamily: TOKENS.fontFamily, fontSize: size * 0.5, fontWeight: 800, color: textColor, lineHeight: 1, letterSpacing: '0.01em' }}
        >
          ServeOps
        </Typography>
        <Typography sx={{ fontFamily: TOKENS.fontFamily, fontSize: size * 0.18, fontWeight: 600, color: textColor, opacity: 0.65, lineHeight: 1.4 }}>
          Smart Operations. Seamless Experience.
        </Typography>
      </Box>
    </Stack>
  );
}

// ================================|| AUTH3 - LOGIN ||================================ //

export default function Login() {
  const { isLoggedIn } = useAuth();
  const [AuthLoginComponent, setAuthLoginComponent] = useState(null);
  const [activeModule, setActiveModule] = useState('restaurant');

  const [searchParams] = useSearchParams();
  const authParam = searchParams.get('auth') || '';

  useEffect(() => {
    const selectedAuth = authParam || APP_AUTH;

    const importAuthLoginComponent = authLoginImports[selectedAuth];

    importAuthLoginComponent()
      .then((module) => setAuthLoginComponent(() => module.default))
      .catch((error) => {
        console.error(`Error loading ${selectedAuth} AuthLogin`, error);
      });
  }, [authParam]);

  return (
    <Box
      sx={{
        minHeight: '100vh',
        bgcolor: TOKENS.pageBg,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        p: { xs: 0, md: 3 },
        fontFamily: TOKENS.fontFamily,
        position: 'relative',
        overflow: 'hidden'
      }}
    >
      {/* page-level decorative blobs, outside the card */}
      <Box
        sx={{
          position: 'absolute',
          width: 420,
          height: 420,
          borderRadius: '50%',
          background: `radial-gradient(circle, ${TOKENS.primary} 0%, rgba(109,40,217,0) 70%)`,
          opacity: 0.35,
          bottom: -220,
          left: -180,
          display: { xs: 'none', md: 'block' }
        }}
      />
      <Box
        sx={{
          position: 'absolute',
          width: 360,
          height: 360,
          borderRadius: '50%',
          background: `radial-gradient(circle, ${TOKENS.accent} 0%, rgba(217,70,239,0) 70%)`,
          opacity: 0.25,
          top: -160,
          right: -140,
          display: { xs: 'none', md: 'block' }
        }}
      />

      <Box
        sx={{
          width: '100%',
          maxWidth: 1180,
          display: 'flex',
          flexDirection: { xs: 'column', md: 'row' },
          borderRadius: { xs: 0, md: TOKENS.radiusCard },
          overflow: 'hidden',
          boxShadow: { xs: 'none', md: '0 30px 60px rgba(76, 29, 109, 0.20)' },
          minHeight: { xs: 'calc(100vh - 56px)', md: 660 },
          bgcolor: TOKENS.cardBg,
          position: 'relative',
          zIndex: 1
        }}
      >
        {/* Left - branding, photo background */}
        <Box
          sx={{
            display: { xs: 'none', md: 'flex' },
            flexDirection: 'column',
            justifyContent: 'space-between',
            flex: '0 0 46%',
            position: 'relative',
            p: 5,
            overflow: 'hidden',
            color: TOKENS.textPrimary
          }}
        >
          {/* photo layer, kept at near-full color/crop — the earlier desaturation grayed it out */}
          <Box
            sx={{
              position: 'absolute',
              inset: 0,
              backgroundImage: `url(${heroPhoto})`,
              backgroundSize: 'cover',
              backgroundPosition: '78% 62%',
              zIndex: 0
            }}
          />
          {/* wash fades top-to-bottom: strong behind the logo/headline/cards for legibility,
              fully clear by the bottom so the table/glasses show with no haze over them */}
          <Box
            sx={{
              position: 'absolute',
              inset: 0,
              background:
                'linear-gradient(to bottom, rgba(255,255,255,0.4) 0%, rgba(255,255,255,0.3) 30%, rgba(255,255,255,0.1) 50%, rgba(255,255,255,0) 65%)',
              zIndex: 0
            }}
          />

          {/* decorative purple swirl, top-left corner only */}
          <Box
            sx={{
              position: 'absolute',
              width: 340,
              height: 340,
              borderRadius: '50%',
              background: `radial-gradient(circle at 30% 30%, ${TOKENS.primary} 0%, ${TOKENS.accent} 55%, rgba(217,70,239,0) 75%)`,
              opacity: 0.6,
              top: -220,
              left: -200,
              zIndex: 1
            }}
          />
          {/* decorative swirl, bottom-left corner only */}
          <Box
            sx={{
              position: 'absolute',
              width: 220,
              height: 220,
              borderRadius: '50%',
              background: `radial-gradient(circle at 70% 70%, ${TOKENS.accent} 0%, ${TOKENS.primary} 55%, rgba(109,40,217,0) 75%)`,
              opacity: 0.45,
              bottom: -140,
              left: -120,
              zIndex: 1
            }}
          />

          <Box sx={{ position: 'relative', zIndex: 2 }}>
            <BrandMark textColor={TOKENS.textPrimary} size={44} />

            <Typography sx={{ fontFamily: TOKENS.fontFamily, fontSize: 34, fontWeight: 800, mt: 5, lineHeight: 1.25, color: TOKENS.textPrimary }}>
              Manage. Operate.{' '}
              <Box component="span" sx={{ position: 'relative', color: TOKENS.primary, display: 'inline-block' }}>
                Grow.
                <SquiggleUnderline color={TOKENS.primary} width={78} sx={{ position: 'absolute', left: 4, bottom: -10 }} />
              </Box>
            </Typography>
            <Typography
              sx={{
                fontFamily: TOKENS.fontFamily,
                fontSize: 15,
                fontWeight: 500,
                color: '#3F3A52',
                mt: 2.5,
                maxWidth: 360,
                textShadow: '0 1px 3px rgba(255,255,255,0.8), 0 1px 10px rgba(255,255,255,0.6)'
              }}
            >
              A complete solution for Restaurant, Hotel and Banquet management.
            </Typography>

            <Stack direction="row" spacing={1.75} sx={{ mt: 3, maxWidth: 340 }}>
              {MODULES.map((m) => {
                const Icon = m.icon;
                return (
                  <Box
                    key={m.key}
                    sx={{
                      flex: 1,
                      minWidth: 0,
                      bgcolor: 'rgba(255,255,255,0.26)',
                      backdropFilter: 'blur(22px)',
                      WebkitBackdropFilter: 'blur(22px)',
                      border: '1px solid rgba(255,255,255,0.75)',
                      borderRadius: 2.5,
                      px: 1.1,
                      py: 1.1,
                      boxShadow: '0 4px 16px rgba(15,23,42,0.08)'
                    }}
                  >
                    <Box
                      sx={{
                        width: 28,
                        height: 28,
                        borderRadius: 1.5,
                        bgcolor: m.chipBg,
                        display: 'grid',
                        placeItems: 'center',
                        mb: 0.75
                      }}
                    >
                      <Icon sx={{ fontSize: 15, color: m.chipColor }} />
                    </Box>
                    <Typography
                      sx={{
                        fontFamily: TOKENS.fontFamily,
                        fontWeight: 700,
                        fontSize: 12,
                        color: TOKENS.textPrimary,
                        textShadow: '0 1px 4px rgba(255,255,255,0.7)'
                      }}
                    >
                      {m.label}
                    </Typography>
                    <Typography
                      sx={{
                        fontFamily: TOKENS.fontFamily,
                        fontSize: 9.5,
                        fontWeight: 500,
                        color: '#423D54',
                        mt: 0.25,
                        textShadow: '0 1px 4px rgba(255,255,255,0.7)'
                      }}
                    >
                      {m.blurb}
                    </Typography>
                  </Box>
                );
              })}
            </Stack>
          </Box>

          <Box sx={{ position: 'relative', zIndex: 2 }}>
            <Typography
              sx={{
                fontFamily: "'Dancing Script', cursive",
                fontSize: 20,
                color: '#fff',
                textShadow: '0 2px 6px rgba(0,0,0,0.35)'
              }}
            >
              Better Hospitality,
              <br />
              Powered by ServeOps.
            </Typography>
            <SquiggleUnderline color={TOKENS.accent} width={150} sx={{ mt: -0.5 }} />
          </Box>
        </Box>

        {/* Right - form */}
        <Box
          sx={{
            flex: 1,
            position: 'relative',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            p: { xs: 3, sm: 5, md: 6 },
            bgcolor: TOKENS.cardBg,
            overflow: 'hidden'
          }}
        >
          <DinnerDiningOutlinedIcon
            sx={{
              position: 'absolute',
              top: 28,
              right: 28,
              fontSize: 56,
              color: 'rgba(109,40,217,0.22)',
              display: { xs: 'none', sm: 'block' }
            }}
          />

          {!isLoggedIn && <ViewOnlyAlert />}

          <LanguageSwitcher variant="chips" sx={{ mb: 2.5, pr: { sm: 8 } }} />

          <Link to="#" aria-label="logo" style={{ textDecoration: 'none' }}>
            <Box sx={{ mb: 3, display: { xs: 'flex', md: 'none' }, justifyContent: 'center' }}>
              <BrandMark size={40} />
            </Box>
          </Link>

          <Typography sx={{ fontFamily: TOKENS.fontFamily, fontSize: 26, fontWeight: 800, color: TOKENS.textPrimary }}>
            Welcome Back!
          </Typography>
          <Typography sx={{ fontFamily: TOKENS.fontFamily, fontSize: 14, color: TOKENS.textSecondary, mt: 0.5, mb: 3 }}>
            Sign in to continue to your ServeOps account
          </Typography>

          <Stack direction="row" spacing={1} sx={{ mb: 3, flexWrap: 'wrap', gap: 1 }}>
            {MODULES.map((m) => {
              const Icon = m.icon;
              const selected = activeModule === m.key;
              return (
                <Box
                  key={m.key}
                  onClick={() => setActiveModule(m.key)}
                  sx={{
                    cursor: 'pointer',
                    flex: '1 1 auto',
                    minWidth: 100,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 0.75,
                    borderRadius: TOKENS.radiusInput,
                    px: 1.5,
                    py: 1.1,
                    fontFamily: TOKENS.fontFamily,
                    fontSize: 13.5,
                    fontWeight: 700,
                    transition: 'all 0.15s ease',
                    background: selected ? GRADIENT : TOKENS.inputBg,
                    color: selected ? '#fff' : TOKENS.textSecondary,
                    border: selected ? 'none' : `1px solid ${TOKENS.borderColor}`,
                    boxShadow: selected ? '0 8px 18px rgba(109,40,217,0.30)' : 'none'
                  }}
                >
                  <Icon sx={{ fontSize: 18 }} />
                  {m.label}
                </Box>
              );
            })}
          </Stack>

          {AuthLoginComponent && <AuthLoginComponent />}

          <Typography sx={{ fontFamily: TOKENS.fontFamily, fontSize: 13.5, textAlign: 'center', color: TOKENS.textSecondary, mt: 3 }}>
            Don&apos;t have an account?{' '}
            <Box component="span" sx={{ color: TOKENS.primary, fontWeight: 700 }}>
              Contact Administrator
            </Box>
          </Typography>
          <Typography sx={{ fontFamily: TOKENS.fontFamily, fontSize: 12, textAlign: 'center', color: TOKENS.textSecondary, mt: 1.5 }}>
            By signing in you accept the{' '}
            <Link to="/terms" style={{ color: TOKENS.primary }}>
              Terms of Service
            </Link>{' '}
            and{' '}
            <Link to="/privacy" style={{ color: TOKENS.primary }}>
              Privacy Policy
            </Link>
            .
          </Typography>
        </Box>
      </Box>

      <Box sx={{ width: '100%', maxWidth: 1180, px: { xs: 3, md: 3 }, py: 2 }}>
        <AuthFooter />
      </Box>
    </Box>
  );
}
