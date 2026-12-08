import PropTypes from 'prop-types';
import React, { createContext, useEffect, useReducer, useState } from 'react';

import { jwtDecode } from 'jwt-decode';

import { LOGIN, LOGOUT } from '../store/actions';
import accountReducer from '../store/accountReducer';

import Loader from '../ui-component/Loader';
import axios from '../utils/axios';
import { setPrintConfig } from '../utils/printConfigStore';


const initialState = {
  isLoggedIn: false,
  isInitialized: false,
  user: null
};

function verifyToken(serviceToken) {
  if (!serviceToken) return false;
  const decoded = jwtDecode(serviceToken);
  if (!decoded.exp) throw new Error("Token missing 'exp'");
  return decoded.exp > Date.now() / 1000;
}

function setSession(serviceToken) {
  if (serviceToken) {
    localStorage.setItem('serviceToken', serviceToken);
    axios.defaults.headers.common.Authorization = `Bearer ${serviceToken}`;
  } else {
    localStorage.removeItem('serviceToken');
    delete axios.defaults.headers.common.Authorization;
  }
}

// ==============================|| JWT CONTEXT & PROVIDER ||============================== //

const JWTContext = createContext(null);

export function JWTProvider({ children }) {
  const [state, dispatch] = useReducer(accountReducer, initialState);

  // selectedTenant: the company the super admin is currently viewing
  const [selectedTenant, setSelectedTenantState] = useState(() => {
    try {
      const raw = localStorage.getItem('selectedTenant');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });

  const setSelectedTenant = (tenant) => {
    if (tenant) {
      localStorage.setItem('selectedTenant', JSON.stringify(tenant));
      localStorage.setItem('selectedTenantId', tenant.tenantId);
    } else {
      localStorage.removeItem('selectedTenant');
      localStorage.removeItem('selectedTenantId');
    }
    setSelectedTenantState(tenant);
  };

  // Mirror printConfig into a plain-JS singleton so non-React code (thermal receipt
  // builders in views/restaurant/tables/utils.js) can read the current company header
  // without a Redux "account" slice, which does not exist — see printConfigStore.js.
  useEffect(() => {
    setPrintConfig(state.printConfig);
  }, [state.printConfig]);

  // Another tab of this browser switched to a different restaurant (api/myRestaurants.js). This tab
  // still shows the old one while its requests would now go to the new one, so it starts again.
  useEffect(() => {
    const tenantOf = (token) => {
      try {
        return token ? jwtDecode(token).tenantId || '' : '';
      } catch {
        return '';
      }
    };
    const onStorage = (event) => {
      if (event.key !== 'serviceToken') return;
      const before = tenantOf(event.oldValue);
      const after = tenantOf(event.newValue);
      if (before && after && before !== after) window.location.replace('/');
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // Refresh regular user profile
  const refreshUser = async () => {
    // Cache-buster: prevents the browser from returning a 304 "Not Modified"
    // with a stale body that has null printConfig.
    const response = await axios.get(`/api/v1/auth/me?_t=${Date.now()}`);
    const { data: user } = response.data;
    // Always sync selectedTenantId from the server response so a stale/wrong
    // value in localStorage never prevents tenant resolution.
    if (user.tenantId) {
      localStorage.setItem('selectedTenantId', user.tenantId);
    }
    dispatch({
      type: LOGIN,
      payload: { isLoggedIn: true, user, printConfig: user.printConfig ?? null, modules: user.modules ?? null }
    });
    return user;
  };

  // Refresh super admin profile
  const refreshSuperAdmin = async () => {
    const response = await axios.get('/api/v1/super-admin/auth/me');
    const { data } = response.data;
    dispatch({
      type: LOGIN,
      payload: { isLoggedIn: true, user: { ...data, isSuperAdmin: true }, printConfig: null }
    });
    return data;
  };

  // Refresh group admin profile
  const refreshGroupAdmin = async () => {
    const response = await axios.get('/api/v1/group-admin/auth/me');
    const { data } = response.data;
    dispatch({
      type: LOGIN,
      payload: { isLoggedIn: true, user: { ...data, isGroupAdmin: true }, printConfig: null }
    });
    return data;
  };

  useEffect(() => {
    const init = async () => {
      try {
        const serviceToken = window.localStorage.getItem('serviceToken');
        if (!serviceToken) {
          setSession(null);
          dispatch({ type: LOGOUT });
          return;
        }

        let isValid = false;
        try { isValid = verifyToken(serviceToken); } catch { isValid = false; }

        if (!isValid) {
          setSession(null);
          dispatch({ type: LOGOUT });
          return;
        }

        setSession(serviceToken);

        const decoded = jwtDecode(serviceToken);
        if (decoded.isSuperAdmin) {
          await refreshSuperAdmin();
        } else if (decoded.isGroupAdmin) {
          await refreshGroupAdmin();
        } else {
          // Always write tenantId from JWT so a stale localStorage value gets corrected.
          if (decoded.tenantId) {
            localStorage.setItem('selectedTenantId', decoded.tenantId);
          }
          await refreshUser();
        }
      } catch {
        setSession(null);
        dispatch({ type: LOGOUT });
      }
    };

    init();
  }, []);

  // Regular user login
  const login = async (email, password, tenantId) => {
    if (tenantId) {
      localStorage.setItem('selectedTenantId', tenantId.trim().toLowerCase());
    }
    try {
      const response = await axios.post('/api/v1/auth/login', { contactValue: email, password });
      const { token, data: loginData } = response.data;
      setSession(token);
      // Store tenantId so axios interceptor always sends X-Tenant-ID header.
      const decoded = jwtDecode(token);
      if (decoded.tenantId) {
        localStorage.setItem('selectedTenantId', decoded.tenantId);
      }
      // If the server returned printConfig/modules in the login response, load
      // them into Redux immediately — receipt header and module filtering work
      // right after login without waiting for a separate getMe round-trip.
      if (loginData?.printConfig?.name || loginData?.modules) {
        dispatch({
          type: LOGIN,
          payload: {
            isLoggedIn: true,
            user: loginData,
            printConfig: loginData.printConfig || null,
            modules: loginData.modules || null,
          }
        });
      }
      await refreshUser();
    } catch (err) {
      if (tenantId) localStorage.removeItem('selectedTenantId');
      throw err;
    }
  };

  // Super admin login — separate endpoint
  const adminLogin = async (email, password) => {
    const response = await axios.post('/api/v1/super-admin/auth/login', { email, password });
    const { token } = response.data;
    setSession(token);
    await refreshSuperAdmin();
  };

  // Group admin login — separate endpoint, third auth tier
  const groupAdminLogin = async (email, password) => {
    const response = await axios.post('/api/v1/group-admin/auth/login', { email, password });
    const { token } = response.data;
    setSession(token);
    await refreshGroupAdmin();
  };

  const register = async (email, password, firstName, lastName) => {
    const id = Math.random().toString(16).slice(2, 10).toUpperCase();
    const response = await axios.post('/api/account/register', { id, email, password, firstName, lastName });
    let users = response.data;
    if (window.localStorage.getItem('users') !== undefined && window.localStorage.getItem('users') !== null) {
      const localUsers = window.localStorage.getItem('users');
      users = [...JSON.parse(localUsers), { id, email, password, name: `${firstName} ${lastName}` }];
    }
    window.localStorage.setItem('users', JSON.stringify(users));
  };

  const logout = () => {
    setSession(null);
    setSelectedTenant(null);
    dispatch({ type: LOGOUT });
  };

  const resetPassword = async () => {};
  const updateProfile = () => {};

  if (state.isInitialized !== undefined && !state.isInitialized) {
    return <Loader />;
  }

  return (
    <JWTContext.Provider
      value={{
        ...state,
        login,
        adminLogin,
        groupAdminLogin,
        logout,
        register,
        resetPassword,
        updateProfile,
        refreshUser,
        selectedTenant,
        setSelectedTenant,
      }}
    >
      {children}
    </JWTContext.Provider>
  );
}

export default JWTContext;

JWTProvider.propTypes = { children: PropTypes.node };
