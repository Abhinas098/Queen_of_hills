import PropTypes from 'prop-types';
import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import useAuth from '../../hooks/useAuth';

export default function GroupAdminGuard({ children }) {
  const { isInitialized, isLoggedIn, user } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!isInitialized) return;
    if (!isLoggedIn) { navigate('/group/login', { replace: true }); return; }
    if (!user?.isGroupAdmin) { navigate('/', { replace: true }); }
  }, [isInitialized, isLoggedIn, user, navigate]);

  if (!isInitialized || !isLoggedIn || !user?.isGroupAdmin) return null;

  return children;
}

GroupAdminGuard.propTypes = { children: PropTypes.node };
