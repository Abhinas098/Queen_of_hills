import { useState } from 'react';
import { Link } from 'react-router-dom';

import { useTheme } from '@mui/material/styles';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import FormControl from '@mui/material/FormControl';
import FormHelperText from '@mui/material/FormHelperText';
import Grid from '@mui/system/Grid';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import InputLabel from '@mui/material/InputLabel';
import OutlinedInput from '@mui/material/OutlinedInput';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';

import * as Yup from 'yup';
import { Formik } from 'formik';

import Visibility from '@mui/icons-material/Visibility';
import VisibilityOff from '@mui/icons-material/VisibilityOff';
import { IconBuildingSkyscraper } from '@tabler/icons-react';

import AnimateButton from '../../ui-component/extended/AnimateButton';
import AuthWrapper1 from '../pages/authentication/AuthWrapper1';
import AuthCardWrapper from '../pages/authentication/AuthCardWrapper';
import AuthFooter from '../../ui-component/cards/AuthFooter';

import useAuth from '../../hooks/useAuth';
import useScriptRef from '../../hooks/useScriptRef';

export default function GroupLogin() {
  const theme = useTheme();
  const { groupAdminLogin } = useAuth();
  const scriptedRef = useScriptRef();
  const [showPassword, setShowPassword] = useState(false);

  return (
    <AuthWrapper1>
      <Grid container direction="column" sx={{ justifyContent: 'flex-end', minHeight: '100vh' }}>
        <Grid size={12}>
          <Grid container sx={{ justifyContent: 'center', alignItems: 'center', minHeight: 'calc(100vh - 68px)' }}>
            <Grid sx={{ m: { xs: 1, sm: 3 }, mb: 0 }}>
              <AuthCardWrapper>
                <Grid container spacing={2} sx={{ alignItems: 'center', justifyContent: 'center' }}>
                  {/* Icon + heading */}
                  <Grid sx={{ mb: 1 }}>
                    <Stack spacing={1.5} alignItems="center">
                      <Box
                        sx={{
                          width: 60, height: 60, borderRadius: 3,
                          bgcolor: 'primary.main', display: 'flex',
                          alignItems: 'center', justifyContent: 'center',
                          boxShadow: '0 8px 20px rgba(25,118,210,0.35)',
                        }}
                      >
                        <IconBuildingSkyscraper size={30} color="#fff" />
                      </Box>
                      <Chip label="Group Owner Portal" color="primary" size="small" sx={{ fontWeight: 600 }} />
                    </Stack>
                  </Grid>

                  <Grid size={12}>
                    <Stack spacing={0.5} alignItems="center">
                      <Typography variant="h2" color="secondary.main">Group Dashboard</Typography>
                      <Typography variant="caption" sx={{ fontSize: 15, textAlign: 'center', color: 'text.secondary' }}>
                        Read-only overview across your properties
                      </Typography>
                    </Stack>
                  </Grid>

                  {/* Form */}
                  <Grid size={12}>
                    <Formik
                      initialValues={{ email: '', password: '', submit: null }}
                      validationSchema={Yup.object().shape({
                        email: Yup.string().email('Enter a valid email').required('Email is required'),
                        password: Yup.string().required('Password is required'),
                      })}
                      onSubmit={async (values, { setErrors, setStatus, setSubmitting }) => {
                        try {
                          await groupAdminLogin(values.email.trim().toLowerCase(), values.password);
                          if (scriptedRef.current) { setStatus({ success: true }); setSubmitting(false); }
                        } catch (err) {
                          if (scriptedRef.current) {
                            const msg = err?.message || (typeof err === 'string' ? err : 'Invalid credentials');
                            setStatus({ success: false });
                            setErrors({ submit: msg });
                            setSubmitting(false);
                          }
                        }
                      }}
                    >
                      {({ errors, handleBlur, handleChange, handleSubmit, isSubmitting, touched, values }) => (
                        <form noValidate onSubmit={handleSubmit}>
                          {errors.submit && (
                            <Alert severity="error" sx={{ mb: 2, borderRadius: 2 }}>{errors.submit}</Alert>
                          )}

                          <FormControl fullWidth error={Boolean(touched.email && errors.email)} sx={{ ...theme.typography.customInput }}>
                            <InputLabel htmlFor="group-email">Email Address</InputLabel>
                            <OutlinedInput
                              id="group-email"
                              type="email"
                              value={values.email}
                              name="email"
                              onBlur={handleBlur}
                              onChange={handleChange}
                            />
                            {touched.email && errors.email && (
                              <FormHelperText error>{errors.email}</FormHelperText>
                            )}
                          </FormControl>

                          <FormControl fullWidth error={Boolean(touched.password && errors.password)} sx={{ ...theme.typography.customInput }}>
                            <InputLabel htmlFor="group-password">Password</InputLabel>
                            <OutlinedInput
                              id="group-password"
                              type={showPassword ? 'text' : 'password'}
                              value={values.password}
                              name="password"
                              onBlur={handleBlur}
                              onChange={handleChange}
                              endAdornment={
                                <InputAdornment position="end">
                                  <IconButton onClick={() => setShowPassword(!showPassword)} edge="end" size="large">
                                    {showPassword ? <Visibility /> : <VisibilityOff />}
                                  </IconButton>
                                </InputAdornment>
                              }
                              label="Password"
                            />
                            {touched.password && errors.password && (
                              <FormHelperText error>{errors.password}</FormHelperText>
                            )}
                          </FormControl>

                          <Box sx={{ mt: 2 }}>
                            <AnimateButton>
                              <Button
                                color="primary"
                                disabled={isSubmitting}
                                fullWidth
                                size="large"
                                type="submit"
                                variant="contained"
                              >
                                {isSubmitting ? 'Signing in...' : 'Sign In'}
                              </Button>
                            </AnimateButton>
                          </Box>
                        </form>
                      )}
                    </Formik>
                  </Grid>

                  {/* Back link */}
                  <Grid size={12}>
                    <Stack alignItems="center">
                      <Typography
                        component={Link}
                        to="/login"
                        variant="subtitle2"
                        color="secondary"
                        sx={{ textDecoration: 'none' }}
                      >
                        ← Back to regular login
                      </Typography>
                    </Stack>
                  </Grid>
                </Grid>
              </AuthCardWrapper>
            </Grid>
          </Grid>
        </Grid>
        <Grid sx={{ px: 3, my: 3 }} size={12}>
          <AuthFooter />
        </Grid>
      </Grid>
    </AuthWrapper1>
  );
}
