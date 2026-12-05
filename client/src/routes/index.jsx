import { createBrowserRouter } from 'react-router-dom';

// routes

import LoginRoutes from './LoginRoutes';
import GroupRoutes from './GroupRoutes';
import MainRoutes from './MainRoutes';

// ==============================|| ROUTING RENDER ||============================== //

const router = createBrowserRouter([LoginRoutes, GroupRoutes, MainRoutes], {
  basename: import.meta.env.VITE_APP_BASE_NAME
});

export default router;
