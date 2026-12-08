import { lazy } from 'react';

import Loadable from '../ui-component/Loadable';

const DinePage = Loadable(lazy(() => import('../views/dine/DinePage')));

// The customer ordering page: outside the staff layout and its login, one address per table link.
const DineRoutes = {
  path: '/dine/:tenantKey/:token',
  element: <DinePage />
};

export default DineRoutes;
