import RestaurantTablesPOSModule from './tables/RestaurantTablesPOSModule';

export default function TakeAway() {
  return <RestaurantTablesPOSModule initialOrderType="take-away" lockOrderType forcePosMode backRoute="/takeaway" />;
}
