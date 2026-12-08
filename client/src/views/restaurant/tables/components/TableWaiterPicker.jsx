import PropTypes from 'prop-types';

import AssignPicker from '../../../../ui-component/AssignPicker';
import useTableWaiters from '../../../../hooks/useTableWaiters';

// "Who looks after this table", on the create and edit table dialogs.
export default function TableWaiterPicker({ active, value, onChange }) {
  const { waiters } = useTableWaiters(active);

  return (
    <AssignPicker
      label="Waiters (optional)"
      placeholder={waiters.length ? 'Choose waiters' : 'Add staff with the Waiter role first'}
      helperText="They get this table's alerts. Leave empty to alert everyone."
      options={waiters.map((waiter) => ({ ...waiter, note: waiter.status === 'off-duty' ? 'Off duty' : '' }))}
      value={value}
      onChange={onChange}
    />
  );
}

TableWaiterPicker.propTypes = {
  active: PropTypes.bool,
  value: PropTypes.array.isRequired,
  onChange: PropTypes.func.isRequired
};
