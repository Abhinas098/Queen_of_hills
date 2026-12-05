import BakeryDiningRoundedIcon from '@mui/icons-material/BakeryDiningRounded';

import SectionInventoryPage from './inventoryTransfer/SectionInventoryPage';

// Puff Inventory: Tenant.puffInventoryEnabled, merged into modules[] as 'puff-inventory'.
export default function PuffInventory() {
  return (
    <SectionInventoryPage
      target="puff"
      title="Puff Inventory"
      subtitle="Puff stock received from Main Inventory"
      moduleKey="puff-inventory"
      icon={BakeryDiningRoundedIcon}
      gradient="linear-gradient(135deg, #BE185D 0%, #831843 100%)"
    />
  );
}
