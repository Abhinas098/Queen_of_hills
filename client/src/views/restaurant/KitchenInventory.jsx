import SoupKitchenRoundedIcon from '@mui/icons-material/SoupKitchenRounded';

import SectionInventoryPage from './inventoryTransfer/SectionInventoryPage';

// Kitchen Inventory: Tenant.kitchenInventoryEnabled, merged into modules[] as 'kitchen-inventory'.
export default function KitchenInventory() {
  return (
    <SectionInventoryPage
      target="kitchen"
      title="Kitchen Inventory"
      subtitle="Kitchen stock received from Main Inventory"
      moduleKey="kitchen-inventory"
      icon={SoupKitchenRoundedIcon}
      gradient="linear-gradient(135deg, #B45309 0%, #78350F 100%)"
    />
  );
}
