import PropTypes from 'prop-types';

import { importSimpleMasterRows } from '../../api/restaurant';
import ExcelImportButton from './ExcelImportButton';
import { SIMPLE_MASTERS, downloadDemoSheet, readSheet } from './simpleMasterExcel';

// "Import Excel" for the Location, Item Type and Unit masters. `kind` is "location", "itemType" or "unit";
// `onImported` reloads the list.
export default function SimpleMasterImportButton({ kind, onImported, variant, sx }) {
  const config = SIMPLE_MASTERS[kind];
  return (
    <ExcelImportButton
      title={config.title}
      subtitle={`Add many ${config.noun} from an Excel sheet`}
      noun={config.noun}
      skipText={`A name already in the master (any capital or small letters) is skipped, not changed.`}
      downloadDemo={() => downloadDemoSheet(kind)}
      readSheet={(data) => readSheet(kind, data)}
      importRows={(rows, updateExisting) => importSimpleMasterRows(config.path, rows, updateExisting)}
      managePath={`/api/v1/restaurant-masters/${config.path}`}
      onImported={onImported}
      variant={variant}
      sx={sx}
    />
  );
}

SimpleMasterImportButton.propTypes = {
  kind: PropTypes.oneOf(['location', 'itemType', 'unit']).isRequired,
  onImported: PropTypes.func,
  variant: PropTypes.string,
  sx: PropTypes.object
};
