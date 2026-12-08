// action - state management
import { isEqual } from 'lodash-es';
import { LOGIN, LOGOUT, REGISTER } from './actions';

const keep = (previous, next) => (isEqual(previous, next) ? previous : next);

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
      const next = {
        ...state,
        isLoggedIn: true,
        isInitialized: true,
        user: keep(state.user, user),
        printConfig: keep(state.printConfig, printConfig ?? state.printConfig),
        modules: keep(state.modules, modules !== undefined ? modules : state.modules),
      };
      // The bill and payment dialogs re-read the profile each time they open. When nothing changed,
      // the same state is kept, so that not every screen that reads the signed-in user re-renders.
      return Object.keys(next).every((key) => next[key] === state[key]) ? state : next;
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
