import PropTypes from 'prop-types';
import { useSelector } from 'react-redux';
import BillReceiptDialog from '../tables/components/BillReceiptDialog';

// Kitchen Order Ticket of an accepted table order: the same receipt dialog every other KOT uses.
// With BOT on it prints the numbered KOT and BOT of that order.
export default function QrKotDialog({ request, onClose }) {
  const menuItems = useSelector((state) => state.restaurant.menuItems);
  if (!request) return null;
  const stationOf = (item) => (menuItems || []).find((entry) => entry.id === item.menuItem)?.kotStation || null;
  return (
    <BillReceiptDialog
      open
      onClose={onClose}
      onAfterPrint={onClose}
      ticketSource={{ orderIds: [request.order] }}
      orderItems={request.items.map((item) => ({
        itemId: item.menuItem,
        name: item.rateLabel ? `${item.name} (${item.rateLabel})` : item.name,
        kotStation: stationOf(item),
        quantity: item.quantity,
        price: item.unitPrice,
        lineTotal: item.unitPrice * item.quantity,
        note: item.notes || ''
      }))}
      orderType="dine-in"
      table={{ id: request.table, name: request.tableName, code: request.tableCode }}
      orderNo={request.orderNo || request.requestNo}
      isPaid={false}
      receiptType="kot"
      customerName={request.customerName || ''}
      customerPhone={request.customerPhone || ''}
    />
  );
}

QrKotDialog.propTypes = { request: PropTypes.object, onClose: PropTypes.func.isRequired };
