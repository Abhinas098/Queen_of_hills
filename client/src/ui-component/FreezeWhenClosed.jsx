import { memo } from 'react';
import PropTypes from 'prop-types';

// Skips re-rendering a dialog that is closed and stays closed. A busy screen holds many dialogs and
// re-renders on every tap and live update; without this each closed dialog is worked through every
// time. The dialog stays mounted, so its own state is kept, and the render that opens or closes it
// always runs with the latest props.
const FreezeWhenClosed = memo(
  function FreezeWhenClosed({ children }) {
    return children;
  },
  (previous, next) => !previous.open && !next.open
);

FreezeWhenClosed.propTypes = { open: PropTypes.any, children: PropTypes.node };

export default FreezeWhenClosed;
