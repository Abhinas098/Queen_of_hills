import { lazy } from 'react';
import { Navigate } from 'react-router-dom';

// project imports
import MainLayout from '../layout/MainLayout';
import Loadable from '../ui-component/Loadable';
import DeferredPage from '../ui-component/DeferredPage';
import AuthGuard from '../utils/route-guard/AuthGuard';
import SuperAdminGuard from '../utils/route-guard/SuperAdminGuard';
import PermissionGuard from '../components/guards/PermissionGuard';
import useAuth from '../hooks/useAuth';
import { getDefaultLandingRoute } from '../utils/accessControl';

const Dashboard = Loadable(lazy(() => import('../views/restaurant/Dashboard')));
const BanquetReservationsList = Loadable(lazy(() => import('../views/banquet/BanquetReservationsList')));
const BanquetReservation = Loadable(lazy(() => import('../views/banquet/BanquetReservation')));
const BanquetInvoice = Loadable(lazy(() => import('../views/banquet/BanquetInvoice')));
const BanquetServiceItems = Loadable(lazy(() => import('../views/banquet/masters/BanquetServiceItems')));
const BanquetFunctionRooms = Loadable(lazy(() => import('../views/banquet/masters/BanquetFunctionRooms')));
const BanquetProperties = Loadable(lazy(() => import('../views/banquet/masters/BanquetProperties')));
const BanquetEventTypes = Loadable(lazy(() => import('../views/banquet/masters/BanquetEventTypes')));
const POS = Loadable(lazy(() => import('../views/restaurant/POS')));
const TakeAway = Loadable(lazy(() => import('../views/restaurant/TakeAway')));
const Kitchen = Loadable(lazy(() => import('../views/restaurant/Kitchen')));
const OnlineOrders = Loadable(lazy(() => import('../views/restaurant/OnlineOrders')));
const QrOrdersPage = Loadable(lazy(() => import('../views/restaurant/qr/QrOrdersPage')));
const QrSetupPage = Loadable(lazy(() => import('../views/restaurant/qr/QrSetupPage')));
const OnlineOrdersReport = Loadable(lazy(() => import('../views/restaurant/report/OnlineOrdersReport')));
const Table = Loadable(lazy(() => import('../views/restaurant/Table')));
const Order = Loadable(lazy(() => import('../views/restaurant/Order')));
const Menu = Loadable(lazy(() => import('../views/restaurant/Menu')));
const Inventory = Loadable(lazy(() => import('../views/restaurant/Inventory')));
const BarInventory = Loadable(lazy(() => import('../views/restaurant/BarInventory')));
const KitchenInventory = Loadable(lazy(() => import('../views/restaurant/KitchenInventory')));
const PuffInventory = Loadable(lazy(() => import('../views/restaurant/PuffInventory')));
const HappyHour = Loadable(lazy(() => import('../views/restaurant/HappyHour')));
const SpecialCustomers = Loadable(lazy(() => import('../views/restaurant/SpecialCustomers')));
const SupplierMaster = Loadable(lazy(() => import('../views/restaurant/masters/SupplierMaster')));
const StockItemMaster = Loadable(lazy(() => import('../views/restaurant/masters/StockItemMaster')));
const LocationMaster = Loadable(lazy(() => import('../views/restaurant/masters/LocationMaster')));
const ItemTypeMaster = Loadable(lazy(() => import('../views/restaurant/masters/ItemTypeMaster')));
const UnitMaster = Loadable(lazy(() => import('../views/restaurant/masters/UnitMaster')));
const ChannelMaster = Loadable(lazy(() => import('../views/restaurant/masters/ChannelMaster')));
const SaleTypeMaster = Loadable(lazy(() => import('../views/restaurant/masters/SaleTypeMaster')));
const Channel = Loadable(lazy(() => import('../views/restaurant/Channel')));
const DesignationMaster = Loadable(lazy(() => import('../views/restaurant/masters/DesignationMaster')));
const Staff = Loadable(lazy(() => import('../views/restaurant/Staff')));
const AccessControl = Loadable(lazy(() => import('../views/restaurant/AccessControl')));
const CommunicationSettings = Loadable(lazy(() => import('../views/restaurant/CommunicationSettings')));
const NotificationSettings = Loadable(lazy(() => import('../views/restaurant/NotificationSettings')));
const PrintStations = Loadable(lazy(() => import('../views/restaurant/PrintStations')));
const CloudSyncSettings = Loadable(lazy(() => import('../views/sync/CloudSyncSettings')));
const DataBackup = Loadable(lazy(() => import('../views/sync/DataBackup')));
const SyncTallyReport = Loadable(lazy(() => import('../views/sync/SyncTallyReport')));
const KotRegister = Loadable(lazy(() => import('../views/restaurant/report/KotRegister')));
const CancelKotReport = Loadable(lazy(() => import('../views/restaurant/report/CancelKotReport')));
const BillingRegister = Loadable(lazy(() => import('../views/restaurant/report/BillingRegister')));
const EventReport = Loadable(lazy(() => import('../views/restaurant/report/EventReport')));
const BtcReport = Loadable(lazy(() => import('../views/restaurant/report/BtcReport')));
const OnAccountReport = Loadable(lazy(() => import('../views/restaurant/report/OnAccountReport')));
const BarStockReport = Loadable(lazy(() => import('../views/restaurant/report/BarStockReport')));
const ExciseReport = Loadable(lazy(() => import('../views/restaurant/report/ExciseReport')));
// const KotVsBillingReport = Loadable(lazy(() => import('../views/restaurant/report/KotVsBillingReport')));
const GstWiseGuest = Loadable(lazy(() => import('../views/restaurant/report/GstWiseGuest')));
const NcReport = Loadable(lazy(() => import('../views/restaurant/report/NcReport')));
const TenantFlagGuard = Loadable(lazy(() => import('../components/guards/TenantFlagGuard')));
const DiscountReport = Loadable(lazy(() => import('../views/restaurant/report/DiscountReport')));
const HappyHourReport = Loadable(lazy(() => import('../views/restaurant/report/HappyHourReport')));
const SpecialOfferReport = Loadable(lazy(() => import('../views/restaurant/report/SpecialOfferReport')));
const ModifiedBillsReport = Loadable(lazy(() => import('../views/restaurant/report/ModifiedBillsReport')));
const ModifiedKotReport = Loadable(lazy(() => import('../views/restaurant/report/ModifiedKotReport')));
const VoidBillReport = Loadable(lazy(() => import('../views/restaurant/report/VoidBillReport')));
const DeletedBillsReport = Loadable(lazy(() => import('../views/reports/DeletedBillsReport')));
const CategorySaleReport = Loadable(lazy(() => import('../views/restaurant/report/CategorySaleReport')));
const SaleDashboard = Loadable(lazy(() => import('../views/restaurant/report/SaleDashboard')));
const DailySalesReport = Loadable(lazy(() => import('../views/restaurant/report/DailySalesReport')));
const WaiterReport = Loadable(lazy(() => import('../views/restaurant/report/WaiterReport')));
const CashierReport = Loadable(lazy(() => import('../views/restaurant/report/CashierReport')));
const RepeatCustomerReport = Loadable(lazy(() => import('../views/restaurant/report/RepeatCustomerReport')));
const CompaniesPage = Loadable(lazy(() => import('../views/superAdmin/CompaniesPage')));
const AdminAccountsPage = Loadable(lazy(() => import('../views/superAdmin/AdminAccountsPage')));
const GroupsPage = Loadable(lazy(() => import('../views/superAdmin/GroupsPage')));
const PlatformSettingsPage = Loadable(lazy(() => import('../views/superAdmin/PlatformSettingsPage')));

// Hotel Management
const HotelRooms = Loadable(lazy(() => import('../views/hotel/masters/Rooms')));
const HotelRoomType = Loadable(lazy(() => import('../views/hotel/masters/RoomType')));
const HotelBookingType = Loadable(lazy(() => import('../views/hotel/masters/BookingType')));
const HotelFoodPlan = Loadable(lazy(() => import('../views/hotel/masters/FoodPlan')));
const HotelServiceType = Loadable(lazy(() => import('../views/hotel/masters/ServiceType')));
const HotelBillingInstruction = Loadable(lazy(() => import('../views/hotel/masters/BillingInstruction')));
const HotelBookedVia = Loadable(lazy(() => import('../views/hotel/masters/BookedVia')));
const HotelCompany = Loadable(lazy(() => import('../views/hotel/masters/Company')));
const HotelFloor = Loadable(lazy(() => import('../views/hotel/masters/Floor')));
const HotelBedType = Loadable(lazy(() => import('../views/hotel/masters/BedType')));
const HotelInventoryItem  = Loadable(lazy(() => import('../views/hotel/masters/InventoryItem')));
const HotelInventoryCategory = Loadable(lazy(() => import('../views/hotel/masters/InventoryCategory')));
const HotelInventoryReport = Loadable(lazy(() => import('../views/hotel/reports/HotelInventoryReport')));
const HotelDashboard = Loadable(lazy(() => import('../views/hotel/transactions/HotelDashboard')));
const HotelBilling = Loadable(lazy(() => import('../views/hotel/transactions/HotelBilling')));
const HotelReceiptCollection = Loadable(lazy(() => import('../views/hotel/transactions/HotelReceiptCollection')));
const HotelSettlementPending = Loadable(lazy(() => import('../views/hotel/reports/SettlementPending')));
const HotelMISReport = Loadable(lazy(() => import('../views/hotel/reports/HotelMISReport')));
const HotelMISSubReport = Loadable(lazy(() => import('../views/hotel/reports/HotelMISSubReport')));
const FutureBookingReport = Loadable(lazy(() => import('../views/hotel/reports/FutureBookingReport')));
const NoShowReport = Loadable(lazy(() => import('../views/hotel/reports/NoShowReport')));
const EarlyCheckoutReport = Loadable(lazy(() => import('../views/hotel/reports/EarlyCheckoutReport')));
const CompanyInHouseReport = Loadable(lazy(() => import('../views/hotel/reports/CompanyInHouseReport')));
const OccupancyRoomReport = Loadable(lazy(() => import('../views/hotel/reports/OccupancyRoomReport')));
const RoomSalesReport = Loadable(lazy(() => import('../views/hotel/reports/RoomSalesReport')));
const RoomPlanReport = Loadable(lazy(() => import('../views/hotel/reports/RoomPlanReport')));
const GuestReport = Loadable(lazy(() => import('../views/hotel/reports/GuestReport')));
const HotelRepeatCustomerReport = Loadable(lazy(() => import('../views/hotel/reports/HotelRepeatCustomerReport')));
const GuestWiseGstReport = Loadable(lazy(() => import('../views/hotel/reports/GuestWiseGstReport')));
const GstReports = Loadable(lazy(() => import('../views/hotel/reports/GstReports')));
const RestaurantDayEnd = Loadable(lazy(() => import('../views/restaurant/report/RestaurantDayEnd')));
const GuestSpecialRequestsReport = Loadable(lazy(() => import('../views/hotel/reports/GuestSpecialRequestsReport')));
const DayEndReport = Loadable(lazy(() => import('../views/hotel/reports/DayEndReport')));
const ManagerReport = Loadable(lazy(() => import('../views/hotel/reports/ManagerReport')));
const ForecastReport = Loadable(lazy(() => import('../views/hotel/reports/ForecastReport')));
const RoomRegisterReport = Loadable(lazy(() => import('../views/hotel/reports/RoomRegisterReport')));
const ComplimentaryRoomReport = Loadable(lazy(() => import('../views/hotel/reports/ComplimentaryRoomReport')));
const BookingRegisterReport = Loadable(lazy(() => import('../views/hotel/reports/BookingRegisterReport')));
const ConsolidatedBillingReport = Loadable(lazy(() => import('../views/hotel/reports/ConsolidatedBillingReport')));
const AllBillingRegister = Loadable(lazy(() => import('../views/hotel/reports/AllBillingRegister')));
const BotRegister = Loadable(lazy(() => import('../views/restaurant/report/BotRegister')));
const KindBillingRegister = Loadable(lazy(() => import('../views/restaurant/report/KindBillingRegister')));
const ReceiptRegister = Loadable(lazy(() => import('../views/hotel/reports/ReceiptRegister')));
const AdvanceReceiptReport = Loadable(lazy(() => import('../views/hotel/reports/AdvanceReceiptReport')));
const CashierSummaryReport = Loadable(lazy(() => import('../views/hotel/reports/CashierSummaryReport')));
const ThirdPartyLedger = Loadable(lazy(() => import('../views/hotel/reports/ThirdPartyLedger')));
const PartyLedger = Loadable(lazy(() => import('../views/hotel/reports/PartyLedger')));
const RoomCancellationRegister = Loadable(lazy(() => import('../views/hotel/reports/RoomCancellationRegister')));

function RoleLandingRedirect() {
  const { user } = useAuth();
  return <Navigate to={getDefaultLandingRoute(user)} replace />;
}

// Per-tenant report switches (Super Admin) — the page does not open when the switch is off.
function withTenantFlag(flag, element) {
  return <TenantFlagGuard flag={flag}>{element}</TenantFlagGuard>;
}

function withAccess(permissionKey, element) {
  return <PermissionGuard permissionKey={permissionKey}>{element}</PermissionGuard>;
}

// ==============================|| MAIN ROUTING ||============================== //

const MainRoutes = {
  path: '/',
  element: (
    <AuthGuard>
      <MainLayout />
    </AuthGuard>
  ),
  children: [
    {
      path: '/sample-page',
      element: <RoleLandingRedirect />
    },
    {
      index: true,
      element: <RoleLandingRedirect />
    },
    {
      path: '/dashboard',
      element: withAccess('dashboard', <Dashboard />)
    },
    // Sync (project-wide, not tied to any single module)
    { path: '/sync/cloud',            element: <CloudSyncSettings /> },
    { path: '/data-backup',           element: withAccess('data-backup', <DataBackup />) },
    { path: '/sync/tally/sales-report',   element: <SyncTallyReport /> },
    { path: '/sync/tally/receipt-report', element: <SyncTallyReport /> },
    { path: '/sync/channel-manager',  element: <HotelMISSubReport /> },
    {
      path: '/banquet',
      element: withAccess('banquet', <BanquetReservationsList />)
    },
    {
      path: '/banquet/create',
      element: withAccess('banquet', <BanquetReservation />)
    },
    {
      path: '/banquet/edit/:id',
      element: withAccess('banquet', <BanquetReservation />)
    },
    {
      path: '/banquet/invoice',
      element: withAccess('banquet', <BanquetInvoice />)
    },
    {
      path: '/banquet/masters/service-items',
      element: withAccess('banquet', <BanquetServiceItems />)
    },
    {
      path: '/banquet/masters/function-rooms',
      element: withAccess('banquet', <BanquetFunctionRooms />)
    },
    {
      path: '/banquet/masters/properties',
      element: withAccess('banquet', <BanquetProperties />)
    },
    {
      path: '/banquet/masters/event-types',
      element: withAccess('banquet', <BanquetEventTypes />)
    },
    {
      path: '/pos',
      element: withAccess(['pos', 'table'], <POS />)
    },
    {
      path: '/takeaway',
      element: withAccess('order', <TakeAway />)
    },
    {
      path: '/online-orders',
      element: withAccess('online-orders', withTenantFlag('onlineOrdersEnabled', <OnlineOrders />))
    },
    {
      path: '/qr-orders',
      element: withTenantFlag('qrOrderingEnabled', withAccess('qr-orders', <QrOrdersPage />))
    },
    {
      path: '/qr-setup',
      element: withTenantFlag('qrOrderingEnabled', withAccess('qr-ordering', <QrSetupPage />))
    },
    {
      path: '/kitchen',
      element: withAccess('kitchen', <Kitchen />)
    },
    {
      path: '/table',
      element: withAccess('table', <DeferredPage><Table /></DeferredPage>)
    },
    {
      path: '/order',
      element: withAccess('order', <Order />)
    },
    {
      path: '/menu',
      element: withAccess('menu-management', <DeferredPage><Menu /></DeferredPage>)
    },
    {
      path: '/inventory',
      element: withAccess('inventory', <Inventory />)
    },
    {
      path: '/bar-inventory',
      element: withAccess('bar-inventory', <BarInventory />)
    },
    {
      path: '/kitchen-inventory',
      element: withAccess('kitchen-inventory', <KitchenInventory />)
    },
    {
      path: '/puff-inventory',
      element: withAccess('puff-inventory', <PuffInventory />)
    },
    {
      path: '/special-customers',
      element: withAccess('special-customers', withTenantFlag('birthdayOfferEnabled', <SpecialCustomers />))
    },
    {
      path: '/happy-hour',
      element: withAccess('happy-hour', withTenantFlag('happyHourEnabled', <HappyHour />))
    },
    {
      path: '/master/company',
      element: withAccess('menu-management', <SupplierMaster />)
    },
    {
      path: '/master/stock-item',
      element: withAccess('menu-management', <StockItemMaster />)
    },
    {
      path: '/master/location',
      element: withAccess('menu-management', <LocationMaster />)
    },
    {
      path: '/master/item-type',
      element: withAccess('menu-management', <ItemTypeMaster />)
    },
    {
      path: '/master/unit',
      element: withAccess('menu-management', <UnitMaster />)
    },
    {
      path: '/master/channel',
      element: withAccess('menu-management', <ChannelMaster />)
    },
    {
      path: '/master/sale-type',
      element: withAccess('menu-management', <SaleTypeMaster />)
    },
    {
      path: '/channel/:channelKey',
      element: withAccess('order', <Channel />)
    },
    {
      path: '/master/designation',
      element: withAccess('staff', <DesignationMaster />)
    },
    {
      path: '/staff',
      element: withAccess('staff', <Staff />)
    },
    {
      path: '/access-control',
      element: withAccess('access-control', <AccessControl />)
    },
    {
      path: '/communication-settings',
      element: withAccess('communication-settings', <CommunicationSettings />)
    },
    {
      path: '/notification-settings',
      element: withAccess('communication-settings', <NotificationSettings />)
    },
    {
      path: '/print-stations',
      element: withAccess('menu-management', <PrintStations />)
    },
    {
      path: '/report/kot-register',
      element: withAccess('restaurant-report', <KotRegister />)
    },
    {
      path: '/report/bot-register',
      element: withTenantFlag('botEnabled', withAccess('restaurant-report', <BotRegister />))
    },
    {
      path: '/report/food-billing-register',
      element: withTenantFlag('separateBarBillEnabled', withAccess('restaurant-report', <KindBillingRegister key="food" kind="food" />))
    },
    {
      path: '/report/liquor-billing-register',
      element: withTenantFlag('separateBarBillEnabled', withAccess('restaurant-report', <KindBillingRegister key="bar" kind="bar" />))
    },
    {
      path: '/report/cancel-kot',
      element: withAccess('restaurant-report', <CancelKotReport />)
    },
    {
      path: '/report/online-orders',
      element: withAccess('online-orders-report', withTenantFlag('onlineOrdersEnabled', <OnlineOrdersReport />))
    },
    {
      path: '/report/billing-register',
      element: withAccess('restaurant-report', <BillingRegister />)
    },
    {
      path: '/report/event-report',
      element: withAccess('restaurant-report', <EventReport />)
    },
    {
      path: '/report/btc-report',
      element: withAccess('restaurant-report', <BtcReport />)
    },
    {
      path: '/report/on-account-report',
      element: withAccess('restaurant-report', <OnAccountReport />)
    },
    {
      path: '/report/bar-stock-report',
      element: withAccess('restaurant-report', <BarStockReport />)
    },
    {
      path: '/report/excise-report',
      element: withAccess('restaurant-report', <ExciseReport />)
    },
    // {
    //   path: '/report/kot-vs-billing',
    //   element: withAccess('restaurant-report', <KotVsBillingReport />)
    // },
    {
      path: '/report/gst-wise-guest',
      element: withAccess('restaurant-report', <GstWiseGuest />)
    },
    { path: '/report/day-end', element: withAccess('restaurant-report', <RestaurantDayEnd />) },
    { path: '/report/gst', element: withTenantFlag('gstRegistered', withAccess('restaurant-report', <GstReports scope="restaurant" />)) },
    { path: '/report/gst/:tab', element: withTenantFlag('gstRegistered', withAccess('restaurant-report', <GstReports scope="restaurant" />)) },
    {
      path: '/report/nc-report',
      element: withAccess('restaurant-report', <NcReport />)
    },
    {
      path: '/report/discount-report',
      element: withAccess('restaurant-report', withTenantFlag('discountReportEnabled', <DiscountReport />))
    },
    {
      path: '/report/special-offer-report',
      element: withAccess('restaurant-report', withTenantFlag('birthdayOfferEnabled', <SpecialOfferReport />))
    },
    {
      path: '/report/happy-hour-report',
      element: withAccess('restaurant-report', withTenantFlag('happyHourEnabled', <HappyHourReport />))
    },
    {
      path: '/report/modified-bills-report',
      element: withAccess('restaurant-report', withTenantFlag('modifiedBillsReportEnabled', <ModifiedBillsReport />))
    },
    {
      path: '/report/modified-kot-report',
      element: withAccess('restaurant-report', withTenantFlag('modifiedKotReportEnabled', <ModifiedKotReport />))
    },
    {
      path: '/report/void-bill-report',
      element: withAccess('restaurant-report', <VoidBillReport />)
    },
    {
      // :module? (2026-09-09) — optional so the bare URL (bookmarks, direct nav) still works
      // exactly as before, defaulting to "All Modules"; the per-module menu links now deep-link to
      // e.g. /report/deleted-bills-report/banquet (see DeletedBillsReport.jsx's matching comment).
      path: '/report/deleted-bills-report/:module?',
      element: withAccess('deleted-bills-report', <DeletedBillsReport />)
    },
    {
      path: '/report/all-item-sale',
      element: withAccess('restaurant-report', withTenantFlag('allItemSalesReportEnabled', <CategorySaleReport category="all" />))
    },
    {
      path: '/report/beverage-sale',
      element: withAccess('restaurant-report', <CategorySaleReport category="beverage" />)
    },
    {
      path: '/report/food-sale',
      element: withAccess('restaurant-report', <CategorySaleReport category="food" />)
    },
    {
      path: '/report/bar-sale',
      element: withAccess('restaurant-report', <CategorySaleReport category="bar" />)
    },
    {
      path: '/report/open-item-sale',
      element: withAccess('restaurant-report', <CategorySaleReport category="open-item" />)
    },
    {
      path: '/report/sale-dashboard',
      element: withAccess('restaurant-report', <SaleDashboard />)
    },
    {
      path: '/report/daily-sales',
      element: withAccess('restaurant-report', <DailySalesReport />)
    },
    {
      path: '/report/waiter-report',
      element: withAccess('restaurant-report', <WaiterReport />)
    },
    {
      path: '/report/cashier-report',
      element: withAccess('restaurant-report', <CashierReport />)
    },
    {
      path: '/report/repeat-customer-report',
      element: withAccess('restaurant-report', <RepeatCustomerReport />)
    },
    {
      path: '/admin/companies',
      element: (
        <SuperAdminGuard>
          <CompaniesPage />
        </SuperAdminGuard>
      )
    },
    {
      path: '/admin/restaurant-admins',
      element: (
        <SuperAdminGuard>
          <AdminAccountsPage />
        </SuperAdminGuard>
      )
    },
    {
      path: '/admin/groups',
      element: (
        <SuperAdminGuard>
          <GroupsPage />
        </SuperAdminGuard>
      )
    },
    {
      path: '/admin/platform-settings',
      element: (
        <SuperAdminGuard>
          <PlatformSettingsPage />
        </SuperAdminGuard>
      )
    },
    // Hotel Management — Masters
    {
      path: '/hotel/rooms',
      element: withAccess('hotel', <HotelRooms />)
    },
    {
      path: '/hotel/room-type',
      element: withAccess('hotel', <HotelRoomType />)
    },
    {
      path: '/hotel/booking-type',
      element: withAccess('hotel', <HotelBookingType />)
    },
    {
      path: '/hotel/food-plan',
      element: withAccess('hotel', <HotelFoodPlan />)
    },
    {
      path: '/hotel/service-types',
      element: withAccess('hotel', <HotelServiceType />)
    },
    {
      path: '/hotel/billing-instructions',
      element: withAccess('hotel', <HotelBillingInstruction />)
    },
    {
      path: '/hotel/booked-via',
      element: withAccess('hotel', <HotelBookedVia />)
    },
    {
      path: '/hotel/companies',
      element: withAccess('hotel', <HotelCompany />)
    },
    {
      path: '/hotel/floor',
      element: withAccess('hotel', <HotelFloor />)
    },
    {
      path: '/hotel/bed-type',
      element: withAccess('hotel', <HotelBedType />)
    },
    {
      path: '/hotel/inventory-items',
      element: withAccess('hotel', <HotelInventoryItem />)
    },
    {
      path: '/hotel/inventory-categories',
      element: withAccess('hotel', <HotelInventoryCategory />)
    },
    // Hotel Management — Transactions
    {
      path: '/hotel/dashboard',
      element: withAccess('hotel', <HotelDashboard />)
    },
    {
      path: '/hotel/billing',
      element: withAccess('hotel', <HotelBilling />)
    },
    {
      path: '/hotel/receipt-collection',
      element: withAccess('hotel-receipt-collection', <HotelReceiptCollection />)
    },
    // Hotel Management — Reports
    {
      path: '/hotel/report/settlement-pending',
      element: withAccess('hotel', <HotelSettlementPending />)
    },
    {
      path: '/hotel/report/mis-report',
      element: withAccess('hotel', <HotelMISReport />)
    },
    // Hotel Management — MIS Sub-Reports
    { path: '/hotel/report/inhouse',            element: withAccess('hotel', <CompanyInHouseReport />) },
    { path: '/hotel/report/occupancy-room',     element: withAccess('hotel', <OccupancyRoomReport />) },
    { path: '/hotel/report/occupancy-others',   element: withAccess('hotel', <HotelMISSubReport />) },
    { path: '/hotel/report/room-sales',         element: withAccess('hotel', <RoomSalesReport />) },
    { path: '/hotel/report/room-plan',          element: withAccess('hotel', <RoomPlanReport />) },
    { path: '/hotel/report/guest',              element: withAccess('hotel', <GuestReport />) },
    { path: '/hotel/report/repeat-customer',    element: withAccess('hotel', <HotelRepeatCustomerReport />) },
    { path: '/hotel/report/guest-gst',          element: withAccess('hotel', <GuestWiseGstReport />) },
    { path: '/hotel/report/special-requests',   element: withAccess('hotel', <GuestSpecialRequestsReport />) },
    { path: '/hotel/report/guest-feedback',     element: withAccess('hotel', <HotelMISSubReport />) },
    { path: '/hotel/report/day-end',            element: withAccess('hotel', <DayEndReport />) },
    { path: '/hotel/report/manager-report',     element: withAccess('hotel', <ManagerReport />) },
    { path: '/hotel/report/inventory',          element: withAccess('hotel', <HotelInventoryReport />) },
    { path: '/hotel/report/future-booking',     element: withAccess('hotel', <FutureBookingReport />) },
    { path: '/hotel/report/future-booking-adv', element: withAccess('hotel', <HotelMISSubReport />) },
    { path: '/hotel/report/no-show',            element: withAccess('hotel', <NoShowReport />) },
    { path: '/hotel/report/early-checkout',     element: withAccess('hotel', <EarlyCheckoutReport />) },
    { path: '/hotel/report/commission',         element: withAccess('hotel', <HotelMISSubReport />) },
    { path: '/hotel/report/booking-register',   element: withAccess('hotel', <BookingRegisterReport />) },
    { path: '/hotel/report/consolidated-billing', element: withAccess('hotel', <ConsolidatedBillingReport />) },
    { path: '/hotel/report/all-billing-register', element: withAccess('hotel', <AllBillingRegister />) },
    { path: '/hotel/report/receipt-register', element: withAccess('hotel', <ReceiptRegister />) },
    { path: '/hotel/report/advance-receipt-register', element: withAccess('hotel', <AdvanceReceiptReport />) },
    { path: '/hotel/report/cashier-summary', element: withAccess('hotel', <CashierSummaryReport />) },
    { path: '/hotel/report/party-ledger', element: withAccess('hotel', <PartyLedger />) },
    { path: '/hotel/report/third-party-ledger', element: withAccess('hotel', <ThirdPartyLedger />) },
    { path: '/hotel/report/room-cancellations', element: withAccess('hotel', <RoomCancellationRegister />) },
    { path: '/hotel/report/forecast',           element: withAccess('hotel', <ForecastReport />) },
    { path: '/hotel/report/room-register',      element: withAccess('hotel', <RoomRegisterReport />) },
    { path: '/hotel/report/complimentary',      element: withAccess('hotel', <ComplimentaryRoomReport />) },
    // GST Reports (2026-10-04) — one page, :tab = b2b | b2c | nil | hsn | docs
    { path: '/hotel/report/gst',                element: withAccess('hotel', <GstReports />) },
    { path: '/hotel/report/gst/:tab',           element: withAccess('hotel', <GstReports />) }
  ]
};

export default MainRoutes;
