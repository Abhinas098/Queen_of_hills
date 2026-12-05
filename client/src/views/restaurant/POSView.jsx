import { useLocation, Navigate } from 'react-router-dom';
import useAuth from '../../hooks/useAuth';

import RestaurantTablesPOSModule from './tables/RestaurantTablesPOSModule';

export default function POSView() {
  const location = useLocation();
  const { modules } = useAuth();

  // Take Away-only companies have no restaurant module — redirect to the dedicated Take Away page
  if (modules && !modules.includes('restaurant') && modules.includes('takeaway')) {
    return <Navigate to="/takeaway" replace />;
  }

  const hasTableContext = Boolean(location.state?.selectedTableId);
  const requestedOrderType = hasTableContext
    ? 'dine-in'
    : ['bar', 'take-away', 'delivery', 'room-service'].includes(location.state?.orderType)
    ? location.state.orderType
    : 'dine-in';

  return (
    <RestaurantTablesPOSModule
      autoSelectOccupied
      initialOrderType={requestedOrderType}
      lockOrderType={hasTableContext || requestedOrderType !== 'dine-in'}
    />
  );
}
