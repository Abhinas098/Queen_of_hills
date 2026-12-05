import PropTypes from 'prop-types';
import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import useAuth from '../../hooks/useAuth';

export default function SuperAdminGuard({ children }) {
  const { isInitialized, isLoggedIn, user } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!isInitialized) return;
    if (!isLoggedIn) { navigate('/admin/login', { replace: true }); return; }
    if (!user?.isSuperAdmin) { navigate('/', { replace: true }); }
  }, [isInitialized, isLoggedIn, user, navigate]);

  if (!isInitialized || !isLoggedIn || !user?.isSuperAdmin) return null;

  return children;
}

SuperAdminGuard.propTypes = { children: PropTypes.node };
