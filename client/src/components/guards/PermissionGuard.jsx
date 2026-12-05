import PropTypes from 'prop-types';
import { Navigate } from 'react-router-dom';

import useAuth from '../../hooks/useAuth';
import { getDefaultLandingRoute, hasAnyPermission } from '../../utils/accessControl';

export default function PermissionGuard({ permissionKey, children }) {
  const { user } = useAuth();

  if (hasAnyPermission(user, permissionKey)) {
    return children;
  }

  return <Navigate to={getDefaultLandingRoute(user)} replace />;
}

PermissionGuard.propTypes = {
  permissionKey: PropTypes.oneOfType([PropTypes.string, PropTypes.arrayOf(PropTypes.string)]).isRequired,
  children: PropTypes.node
};
