import PropTypes from 'prop-types';

import { importReceiptNoteRows } from '../../api/restaurant';
import ExcelImportButton from './ExcelImportButton';
import { downloadBarDemoSheet, downloadDemoSheet, readBarSheet, readSheet } from './receiptNoteExcel';

const SHEET_TYPES = [
  { value: 'food', label: 'Food', downloadDemo: downloadDemoSheet, readSheet },
  { value: 'bar', label: 'Bar', downloadDemo: downloadBarDemoSheet, readSheet: readBarSheet }
];

// "Import Excel" for Inventory > Purchase (Receipt Notes). `onImported` reloads the list.
export default function ReceiptNoteImportButton({ onImported, variant, sx }) {
  return (
    <ExcelImportButton
      title="Import Purchases"
      subtitle="Add Receipt Notes from an Excel sheet"
      noun="purchases"
      skipText="One row is one item. Rows with the same Party and Invoice No make one Receipt Note. An invoice already in Receipt Notes is skipped, and an invoice with a mistake on any row is not imported at all. Location, Unit and Category must already be in their masters (Bar sheets use the category Bar and the unit PCS)."
      downloadDemo={downloadDemoSheet}
      readSheet={readSheet}
      sheetTypes={SHEET_TYPES}
      importRows={(rows) => importReceiptNoteRows(rows)}
      previewRows={(rows) => importReceiptNoteRows(rows, true)}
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
