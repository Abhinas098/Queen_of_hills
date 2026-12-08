import { useCallback, useState } from 'react';
import { useDispatch } from 'react-redux';
import { useNavigate } from 'react-router-dom';

import { acceptQrOrder, rejectQrOrder } from '../../../api/qrOrdering';
import { refreshRestaurantOperations } from '../../../store/slices/restaurant';
import useAuth from '../../../hooks/useAuth';
import { hasPermission } from '../../../utils/accessControl';

// Accept and reject, shared by the alert and the QR Orders page. `onDone` reads the list again.
export default function useQrActions(onDone) {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { user } = useAuth();
  const canMakeBill = hasPermission(user, 'restaurant-billing-settlement') && hasPermission(user, 'table');
  // Opens the table's bill on the Table screen. Undefined for a login that cannot bill, so no button.
  const makeBill = canMakeBill ? (request) => navigate('/table', { state: { makeBillTableId: request.table } }) : undefined;
  const [busyId, setBusyId] = useState('');
  const [message, setMessage] = useState(null);
  const [printing, setPrinting] = useState(null);

  const run = useCallback(
    async (request, action, after) => {
      setBusyId(request.id);
      try {
        const result = await action();
        setMessage({ severity: 'success', text: result.message });
        after?.(result.data);
        dispatch(refreshRestaurantOperations());
      } catch (error) {
        setMessage({ severity: 'error', text: error?.message || 'Could not do that' });
      } finally {
        setBusyId('');
        onDone();
      }
    },
    [dispatch, onDone]
  );

  const accept = useCallback(
    (request) => run(request, () => acceptQrOrder(request.id), (data) => setPrinting({ ...request, status: 'accepted', order: data.orderId, orderNo: data.orderNo })),
    [run]
  );
  const reject = useCallback((request, reason) => run(request, () => rejectQrOrder(request.id, reason)), [run]);

  return { busyId, message, setMessage, printing, setPrinting, accept, reject, makeBill };
}
