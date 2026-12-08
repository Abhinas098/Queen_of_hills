import PropTypes from 'prop-types';
import { useSelector } from 'react-redux';
import BillReceiptDialog from '../tables/components/BillReceiptDialog';

// Kitchen Order Ticket for an online order — the same shared receipt dialog every other KOT uses
// (preview, thermal / A4 print through the browser), fed from the order the Online Orders API returns.
export default function OnlineKotDialog({ order, reprint = false, onClose }) {
  const menuItems = useSelector((state) => state.restaurant.menuItems);
  if (!order) return null;
  // The item's Print Station, so a Print Agent can send each line to its kitchen.
  const stationOf = (item) => (menuItems || []).find((entry) => entry.id === String(item.menuItem?._id || item.menuItem || ''))?.kotStation || null;
  return (
    <BillReceiptDialog
      ticketSource={order._id || order.id ? { orderIds: [order._id || order.id] } : null}
      open
      onClose={onClose}
      onAfterPrint={onClose}
      orderItems={(order.items || []).map((item) => ({
        itemId: String(item.menuItem?._id || item.menuItem || ''),
        name: item.name,
        kotStation: stationOf(item),
        quantity: item.quantity,
        price: item.unitPrice || 0,
        lineTotal: (item.unitPrice || 0) * (item.quantity || 1),
        note: item.notes || ''
      }))}
      orderType={order.fulfilment === 'take-away' ? 'take-away' : 'delivery'}
      orderNo={order.orderNo || ''}
      isPaid={false}
      receiptType={reprint ? 'latest-kot' : 'kot'}
      customerName={`${order.source}${order.customerName ? ` · ${order.customerName}` : ''}`}
      customerPhone={order.customerPhone || ''}
    />
  );
}

OnlineKotDialog.propTypes = {
  order: PropTypes.object,
  reprint: PropTypes.bool,
  onClose: PropTypes.func.isRequired
};
