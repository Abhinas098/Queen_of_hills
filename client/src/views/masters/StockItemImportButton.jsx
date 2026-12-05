import PropTypes from 'prop-types';

import { importStockItemRows } from '../../api/restaurant';
import ExcelImportButton from './ExcelImportButton';
import { downloadDemoSheet, readSheet } from './stockItemExcel';

// "Import Excel" for the Stock Item Master. `withLiquor` adds the Liquor Item column (Bar Module only).
export default function StockItemImportButton({ withLiquor, onImported, variant, sx }) {
  return (
    <ExcelImportButton
      title="Import Stock Items"
      subtitle="Add many stock items from an Excel sheet"
      noun="stock items"
      skipText="A stock item whose name is already in the master is skipped, not changed. Category and Unit must already be in the Item Type Master and Unit Master."
      downloadDemo={() => downloadDemoSheet(withLiquor)}
      readSheet={(data) => readSheet(data, withLiquor)}
      importRows={importStockItemRows}
      managePath="/api/v1/restaurant-masters/stock-items"
      onImported={onImported}
      variant={variant}
      sx={sx}
    />
  );
}

StockItemImportButton.propTypes = {
  withLiquor: PropTypes.bool,
  onImported: PropTypes.func,
  variant: PropTypes.string,
  sx: PropTypes.object
};
