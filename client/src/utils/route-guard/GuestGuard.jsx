import PropTypes from 'prop-types';
import { useNavigate } from 'react-router-dom';

// project imports
import useAuth from '../../hooks/useAuth';
import { useEffect } from 'react';

// ==============================|| GUEST GUARD ||============================== //

/**
 * Guest guard for routes having no auth required
 * @param {PropTypes.node} children children element/node
 */

export default function GuestGuard({ children }) {
  const { isInitialized, isLoggedIn, user } = useAuth();
  const navigate = useNavigate();
  const normalizedRole = String(user?.role || '')
    .trim()
    .toLowerCase();
  const nextPath = user?.isSuperAdmin
    ? '/admin/companies'
    : user?.isGroupAdmin
    ? '/group/dashboard'
    : normalizedRole.includes('waiter') ||
      normalizedRole.includes('cashier') ||
      normalizedRole.includes('biller') ||
      normalizedRole.includes('billing') ||
      normalizedRole.includes('cahier')
    ? '/table'
    : '/dashboard';

  useEffect(() => {
    if (!isInitialized) {
      return;
    }
    if (isLoggedIn) {
      navigate(nextPath, { replace: true });
    }
  }, [isInitialized, isLoggedIn, navigate, nextPath]);

  return children;
}

GuestGuard.propTypes = { children: PropTypes.any };
