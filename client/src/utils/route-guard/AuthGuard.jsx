import PropTypes from 'prop-types';
import { useNavigate } from 'react-router-dom';

// project imports
import useAuth from '../../hooks/useAuth';
import { useEffect } from 'react';

// ==============================|| AUTH GUARD ||============================== //

/**
 * Authentication guard for routes
 * @param {PropTypes.node} children children element/node
 */
export default function AuthGuard({ children }) {
  const { isInitialized, isLoggedIn } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!isInitialized) {
      return;
    }
    if (!isLoggedIn) {
      navigate('/login', { replace: true });
    }
  }, [isInitialized, isLoggedIn, navigate]);

  if (!isInitialized) {
    return null;
  }

  if (!isLoggedIn) {
    return null;
  }

  return children;
}

AuthGuard.propTypes = { children: PropTypes.any };
