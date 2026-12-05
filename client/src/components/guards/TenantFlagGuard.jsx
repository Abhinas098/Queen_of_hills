import PropTypes from 'prop-types';
import { Navigate } from 'react-router-dom';

import useAuth from '../../hooks/useAuth';
import { getDefaultLandingRoute } from '../../utils/accessControl';

// Renders the page only when this tenant has the Super Admin switch turned on.
export default function TenantFlagGuard({ flag, children }) {
  const { user, printConfig } = useAuth();

  if (printConfig?.[flag]) return children;

  return <Navigate to={getDefaultLandingRoute(user)} replace />;
}

TenantFlagGuard.propTypes = {
  flag: PropTypes.string.isRequired,
  children: PropTypes.node
};
