// action - state management
import { LOGIN, LOGOUT, REGISTER } from './actions';

const initialState = {
  isLoggedIn: false,
  isInitialized: false,
  user: null,
  printConfig: null,
  modules: null,
};

export default function accountReducer(state = initialState, action) {
  switch (action.type) {
    case REGISTER: {
      const { user } = action.payload;
      return {
        ...state,
        user
      };
    }
    case LOGIN: {
      const { user, printConfig, modules } = action.payload;
      return {
        ...state,
        isLoggedIn: true,
        isInitialized: true,
        user,
        printConfig: printConfig ?? state.printConfig,
        modules: modules !== undefined ? modules : state.modules,
      };
    }
    case LOGOUT: {
      return {
        ...state,
        isInitialized: true,
        isLoggedIn: false,
        user: null,
        printConfig: null,
        modules: null,
      };
    }
    default: {
      return { ...state };
    }
  }
}
