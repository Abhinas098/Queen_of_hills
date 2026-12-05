// The starting values of the Special Customers filters. The server does the filtering
// (server/utils/specialCustomerList.js).
export const EMPTY_FILTERS = { occasion: 'all', when: 'all', month: new Date().getMonth() + 1, from: '', to: '', offer: 'all' };
