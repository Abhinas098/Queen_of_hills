import PropTypes from 'prop-types';

import { importHotelCompanyRows } from '../../api/hotel';
import { importSupplierRows } from '../../api/restaurant';
import { downloadDemoSheet, readSheet } from './companyExcel';
import ExcelImportButton from './ExcelImportButton';

const IMPORTERS = { restaurant: importSupplierRows, hotel: importHotelCompanyRows };
const PATHS = { restaurant: '/api/v1/restaurant-masters/suppliers', hotel: '/api/v1/hotel/companies' };

// "Import Excel" for a Company Master. `type` is "restaurant" or "hotel"; `onImported` reloads the list.
export default function CompanyImportButton({ type, onImported, variant, sx }) {
  return (
    <ExcelImportButton
      title="Import Companies"
      subtitle="Add many companies from an Excel sheet"
      noun="companies"
      skipText="A company already in the master (same GST number, or same name when there is none) is skipped, not changed."
      downloadDemo={downloadDemoSheet}
      readSheet={readSheet}
      importRows={IMPORTERS[type]}
      managePath={PATHS[type]}
      onImported={onImported}
      variant={variant}
      sx={sx}
    />
  );
}

CompanyImportButton.propTypes = {
  type: PropTypes.oneOf(['restaurant', 'hotel']).isRequired,
  onImported: PropTypes.func,
  variant: PropTypes.string,
  sx: PropTypes.object
};
