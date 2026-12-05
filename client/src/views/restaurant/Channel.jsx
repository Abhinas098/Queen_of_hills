import { useParams } from 'react-router-dom';
import RestaurantTablesPOSModule from './tables/RestaurantTablesPOSModule';

// Generic Channel Master POS page (2026-11-22) — same lockOrderType+forcePosMode recipe as
// TakeAway.jsx, but for any tenant-defined Channel Master entry instead of a fixed route per type.
// The :channelKey param becomes Order.orderType, same as 'take-away' does for TakeAway.jsx.
export default function Channel() {
  const { channelKey } = useParams();
  return (
    <RestaurantTablesPOSModule
      initialOrderType={channelKey}
      lockOrderType
      forcePosMode
      backRoute="/dashboard"
    />
  );
}
