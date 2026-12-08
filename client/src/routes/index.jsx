import { createBrowserRouter, Navigate } from 'react-router-dom';

// routes

import LoginRoutes from './LoginRoutes';
import GroupRoutes from './GroupRoutes';
import MainRoutes from './MainRoutes';
import DineRoutes from './DineRoutes';
import LegalRoutes from './LegalRoutes';
import RouteError from './RouteError';

// ==============================|| ROUTING RENDER ||============================== //

// An address that no longer exists (a removed report, an old bookmark) goes home, not to an error page.
const notFound = { path: '*', element: <Navigate to="/" replace /> };

const routes = [DineRoutes, LegalRoutes, LoginRoutes, GroupRoutes, MainRoutes, notFound].map((route) => ({ errorElement: <RouteError />, ...route }));

const router = createBrowserRouter(routes, {
  basename: import.meta.env.VITE_APP_BASE_NAME
});

export default router;
