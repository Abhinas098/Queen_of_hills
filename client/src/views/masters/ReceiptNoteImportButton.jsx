import PropTypes from 'prop-types';

import { importReceiptNoteRows } from '../../api/restaurant';
import ExcelImportButton from './ExcelImportButton';
import { downloadDemoSheet, readSheet } from './receiptNoteExcel';

// "Import Excel" for Inventory > Purchase (Receipt Notes). `onImported` reloads the list.
export default function ReceiptNoteImportButton({ onImported, variant, sx }) {
  return (
    <ExcelImportButton
      title="Import Purchases"
      subtitle="Add Receipt Notes from an Excel sheet"
      noun="purchases"
      skipText="One row is one item. Rows with the same Party and Invoice No make one Receipt Note. An invoice already in Receipt Notes is skipped, and an invoice with a mistake on any row is not imported at all. Location, Unit and Category must already be in their masters."
      downloadDemo={downloadDemoSheet}
      readSheet={readSheet}
      importRows={importReceiptNoteRows}
      onImported={onImported}
      variant={variant}
      sx={sx}
    />
  );
}

ReceiptNoteImportButton.propTypes = {
  onImported: PropTypes.func,
  variant: PropTypes.string,
  sx: PropTypes.object
};
