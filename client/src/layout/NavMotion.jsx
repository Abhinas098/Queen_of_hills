import PropTypes from 'prop-types';
import Box from '@mui/material/Box';
import { keyframes } from '@mui/material/styles';

// ==============================|| ANIMATION FOR CONTENT ||============================== //

// A plain CSS fade, so the animation library is not part of every page's first load.
const fadeIn = keyframes`
  from { opacity: 0; transform: scale(0.99); }
  to { opacity: 1; transform: scale(1); }
`;

export default function NavMotion({ children }) {
  // "backwards": no transform is left behind once it ends, which would trap fixed-position children.
  return <Box sx={{ animation: `${fadeIn} 0.4s ease-out backwards` }}>{children}</Box>;
}

NavMotion.propTypes = { children: PropTypes.node };
