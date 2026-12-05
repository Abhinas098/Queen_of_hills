import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

// material-ui
import { useTheme } from '@mui/material/styles';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormHelperText from '@mui/material/FormHelperText';
import Alert from '@mui/material/Alert';
import Grid from '@mui/system/Grid';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import Box from '@mui/material/Box';

// third party
import * as Yup from 'yup';
import { Formik } from 'formik';

// project imports
import AnimateButton from '../../../../ui-component/extended/AnimateButton';
import useAuth from '../../../../hooks/useAuth';
import useScriptRef from '../../../../hooks/useScriptRef';

// assets
import MailOutlineRoundedIcon from '@mui/icons-material/MailOutlineRounded';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import Visibility from '@mui/icons-material/Visibility';
import VisibilityOff from '@mui/icons-material/VisibilityOff';

const TOKENS = {
  primary: '#6D28D9',
  secondary: '#9333EA',
  accent: '#D946EF',
  textSecondary: '#64748B',
  inputBg: '#F8F8FC',
  borderColor: '#E8E5F0',
  radiusInput: '14px',
  radiusButton: '12px'
};

const GRADIENT = `linear-gradient(135deg, ${TOKENS.primary} 0%, ${TOKENS.secondary} 55%, ${TOKENS.accent} 100%)`;

const fieldSx = {
  '& .MuiOutlinedInput-root': {
    bgcolor: TOKENS.inputBg,
    borderRadius: TOKENS.radiusInput,
    '& fieldset': { borderColor: TOKENS.borderColor },
    '&:hover fieldset': { borderColor: TOKENS.primary },
    '&.Mui-focused fieldset': { borderColor: TOKENS.primary }
  }
};

// ===============================|| JWT - LOGIN ||=============================== //

export default function JWTLogin({ ...others }) {
  useTheme();

  const { login, isLoggedIn } = useAuth();
  const scriptedRef = useScriptRef();

  const [checked, setChecked] = useState(true);
  const [submitError, setSubmitError] = useState('');

  const [showPassword, setShowPassword] = useState(false);
  const handleClickShowPassword = () => {
    setShowPassword(!showPassword);
  };

  const handleMouseDownPassword = (event) => {
    event.preventDefault();
  };

  const [searchParams] = useSearchParams();
  const authParam = searchParams.get('auth');

  return (
    <Formik
      initialValues={{
        email: '',
        password: '',
        submit: null
      }}
      validationSchema={Yup.object().shape({
        email: Yup.string()
          .required('Email or phone is required')
          .test('email-or-phone', 'Enter a valid email or 10-digit phone number', (value) => {
            if (!value) return false;
            const trimmed = value.trim();
            const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
            const phoneRegex = /^[0-9]{10}$/;
            return emailRegex.test(trimmed) || phoneRegex.test(trimmed);
          }),
        password: Yup.string()
          .required('Password is required')
          .test('no-leading-trailing-whitespace', 'Password can not start or end with spaces', (value) => value === value.trim())
          .max(20, 'Password must be less than 20 characters')
      })}
      onSubmit={async (values, { setErrors, setStatus, setSubmitting }) => {
        try {
          setSubmitError('');
          const trimmedContact = values.email.trim();
          const normalizedContact = trimmedContact.includes('@') ? trimmedContact.toLowerCase() : trimmedContact;
          await login?.(normalizedContact, values.password);

          if (scriptedRef.current) {
            setStatus({ success: true });
            setSubmitting(false);
          }
        } catch (err) {
          console.error(err);
          if (scriptedRef.current) {
            const submitError =
              err?.message ||
              err?.error ||
              err?.msg ||
              (typeof err === 'string' ? err : null) ||
              'Invalid credentials';
            setStatus({ success: false, submitError });
            setErrors({ submit: submitError });
            setSubmitError(submitError);
            setSubmitting(false);
          }
        }
      }}
    >
      {({ errors, handleBlur, handleChange, handleSubmit, isSubmitting, status, touched, values }) => (
        <form noValidate onSubmit={handleSubmit} {...others}>
          {(submitError || errors.submit || status?.submitError) && (
            <Box sx={{ mb: 2 }}>
              <Alert severity="error" sx={{ borderRadius: 2 }}>
                {submitError || errors.submit || status?.submitError}
              </Alert>
            </Box>
          )}

          <Stack spacing={0.75} sx={{ mb: 2 }}>
            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
              Email Address *
            </Typography>
            <TextField
              fullWidth
              id="outlined-adornment-email-login"
              type="text"
              value={values.email}
              name="email"
              placeholder="you@example.com"
              onBlur={handleBlur}
              onChange={handleChange}
              error={Boolean(touched.email && errors.email)}
              sx={fieldSx}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <MailOutlineRoundedIcon fontSize="small" sx={{ color: 'text.secondary' }} />
                  </InputAdornment>
                )
              }}
            />
            {touched.email && errors.email && (
              <FormHelperText error id="standard-weight-helper-text-email-login">
                {errors.email}
              </FormHelperText>
            )}
          </Stack>

          <Stack spacing={0.75} sx={{ mb: 1 }}>
            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
              Password *
            </Typography>
            <TextField
              fullWidth
              id="outlined-adornment-password-login"
              type={showPassword ? 'text' : 'password'}
              value={values.password}
              name="password"
              placeholder="Enter your password"
              onBlur={handleBlur}
              onChange={handleChange}
              error={Boolean(touched.password && errors.password)}
              sx={fieldSx}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <LockOutlinedIcon fontSize="small" sx={{ color: 'text.secondary' }} />
                  </InputAdornment>
                ),
                endAdornment: (
                  <InputAdornment position="end">
                    <IconButton
                      aria-label="toggle password visibility"
                      onClick={handleClickShowPassword}
                      onMouseDown={handleMouseDownPassword}
                      edge="end"
                      size="small"
                    >
                      {showPassword ? <Visibility fontSize="small" /> : <VisibilityOff fontSize="small" />}
                    </IconButton>
                  </InputAdornment>
                )
              }}
            />
            {touched.password && errors.password && (
              <FormHelperText error id="standard-weight-helper-text-password-login">
                {errors.password}
              </FormHelperText>
            )}
          </Stack>

          <Grid container sx={{ alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <Grid>
              <FormControlLabel
                control={
                  <Checkbox checked={checked} onChange={(event) => setChecked(event.target.checked)} name="checked" color="secondary" />
                }
                label={<Typography variant="body2">Remember Me</Typography>}
              />
            </Grid>
            <Grid>
              <Typography
                variant="body2"
                component={Link}
                to={
                  isLoggedIn
                    ? '/pages/forgot-password/forgot-password3'
                    : authParam
                      ? `/forgot-password?auth=${authParam}`
                      : '/forgot-password'
                }
                sx={{ textDecoration: 'none', fontWeight: 600, color: TOKENS.primary }}
              >
                Forgot Password?
              </Typography>
            </Grid>
          </Grid>

          <Box sx={{ mt: 2 }}>
            <AnimateButton>
              <Button
                disabled={isSubmitting}
                fullWidth
                size="large"
                type="submit"
                variant="contained"
                sx={{
                  borderRadius: TOKENS.radiusButton,
                  py: 1.4,
                  fontWeight: 700,
                  fontSize: 16,
                  textTransform: 'none',
                  background: GRADIENT,
                  boxShadow: '0 10px 24px rgba(111,60,156,0.32)',
                  '&:hover': { background: GRADIENT, filter: 'brightness(0.95)' },
                  '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' }
                }}
              >
                {isSubmitting ? 'Signing in...' : 'Sign In'}
              </Button>
            </AnimateButton>
          </Box>
        </form>
      )}
    </Formik>
  );
}
