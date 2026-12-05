import dashboard from './dashboard';
import banquetManagement from './banquetManagement';
import restaurantManagement from './restaurantManagement';
import hotelManagement from './hotelManagement';
import syncManagement from './syncManagement';
import accessManagement from './accessManagement';
import superAdminMenu from './superAdminMenu';

// ==============================|| MENU ITEMS ||============================== //

const menuItems = {
  items: [superAdminMenu, dashboard, hotelManagement, banquetManagement, restaurantManagement, syncManagement, accessManagement]
};

export default menuItems;
