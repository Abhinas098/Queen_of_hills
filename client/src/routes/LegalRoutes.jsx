import { lazy } from 'react';

import Loadable from '../ui-component/Loadable';

const LegalPage = Loadable(lazy(() => import('../views/pages/legal/LegalPage')));

// Open to everyone, signed in or not.
const LegalRoutes = {
  path: '/',
  children: [
    { path: '/terms', element: <LegalPage key="terms" page="terms" /> },
    { path: '/privacy', element: <LegalPage key="privacy" page="privacy" /> }
  ]
};

export default LegalRoutes;
