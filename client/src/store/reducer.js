// third party
import { combineReducers } from 'redux';

// project imports
import snackbarReducer from './slices/snackbar';
import restaurantReducer from './slices/restaurant';
import banquetReducer from './slices/banquet';
import accessControlReducer from './slices/accessControl';
import hotelReducer from './slices/hotel';
import businessDateReducer from './slices/businessDate';

// ==============================|| COMBINE REDUCER ||============================== //

const reducer = combineReducers({
  snackbar: snackbarReducer,
  restaurant: restaurantReducer,
  banquet: banquetReducer,
  accessControl: accessControlReducer,
  hotel: hotelReducer,
  businessDate: businessDateReducer,
});

export default reducer;
