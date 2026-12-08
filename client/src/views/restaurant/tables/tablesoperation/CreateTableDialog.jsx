import PropTypes from 'prop-types';

import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import Grid from '@mui/system/Grid';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';

import TableWaiterPicker from '../components/TableWaiterPicker';

export default function CreateTableDialog({
  open,
  createTableForm,
  createTableConflict,
  newQuickAreaValue,
  quickDiningAreas,
  quickBarAreas,
  suggestedTableIdentity,
  isCreateTableValid,
  isCashierTableView,
  onClose,
  onFieldChange,
  onAreaSelect,
  onAddQuickArea,
  onRequestDeleteArea,
  onCreateTable,
  onNewQuickAreaChange
}) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const isBar = Boolean(createTableForm.isBar);

  return (
    <Dialog
      open={!isCashierTableView && open}
      onClose={onClose}
      fullWidth
      maxWidth="sm"
      fullScreen={isMobile}
      slotProps={{
        backdrop: {
          sx: {
            backdropFilter: 'blur(8px)',
            bgcolor: 'rgba(15, 23, 42, 0.45)',
            transition: 'all 0.3s ease-in-out'
          }
        }
      }}
      PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4 } }}
    >
      <DialogTitle component="div" sx={{ pb: 1 }}>
        <Stack direction="row" spacing={1.5} sx={{ alignItems: 'flex-start', justifyContent: 'space-between' }}>
          <Box>
            <Typography variant="h4" component="div">Create Table</Typography>
            <Typography variant="body2" color="text.secondary">
              Create restaurant and BAR tables with separate numbering.
            </Typography>
          </Box>
          <IconButton size="small" onClick={onClose} sx={{ mt: -0.5, mr: -0.5 }}>
            <CloseRoundedIcon fontSize="small" />
          </IconButton>
        </Stack>
      </DialogTitle>
      <DialogContent>
        <Stack spacing={2.25} sx={{ pt: 1 }}>
          <Box
            sx={{
              p: 1.75,
              borderRadius: 3,
              bgcolor: isBar ? 'rgba(15,118,110,0.08)' : 'rgba(255,107,53,0.08)',
              border: '1px solid',
              borderColor: isBar ? 'rgba(15,118,110,0.18)' : 'rgba(255,107,53,0.18)'
            }}
          >
            <Stack
              direction={{ xs: 'column', sm: 'row' }}
              spacing={1}
              sx={{ justifyContent: 'space-between', alignItems: { sm: 'center' } }}
            >
              <Box>
                <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                  {isBar ? 'BAR sequence' : 'Restaurant sequence'}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {suggestedTableIdentity.code
                    ? `Next suggested table is ${suggestedTableIdentity.code} / ${suggestedTableIdentity.name}`
                    : 'Choose an area to generate the next table automatically'}
                </Typography>
              </Box>
              {suggestedTableIdentity.code ? (
                <Stack direction="row" spacing={1}>
                  <Chip size="small" label={suggestedTableIdentity.code} sx={{ fontWeight: 700 }} />
                  <Chip size="small" label={suggestedTableIdentity.name} variant="outlined" sx={{ fontWeight: 700 }} />
                </Stack>
              ) : null}
            </Stack>
          </Box>

          <Box>
            <Typography variant="subtitle2" sx={{ mb: 1 }}>
              Quick Area
            </Typography>
            <Stack spacing={1.5}>
              <Box>
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.75 }}>
                  Dining Areas
                </Typography>
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ mb: 1 }}>
                  <TextField
                    fullWidth
                    size="small"
                    label="Add dining area"
                    placeholder="Indoor, Garden…"
                    value={!isBar ? newQuickAreaValue : ''}
                    onFocus={() => onAreaSelect(createTableForm.area, false)}
                    onChange={(event) => onNewQuickAreaChange(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        onAddQuickArea(false);
                      }
                    }}
                  />
                  <Button variant="outlined" onClick={() => onAddQuickArea(false)} sx={{ minWidth: { sm: 120 } }}>
                    Add Area
                  </Button>
                </Stack>
                {quickDiningAreas.length ? (
                  <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', rowGap: 1 }}>
                    {quickDiningAreas.map((areaOption) => {
                      const isActive =
                        !isBar &&
                        String(createTableForm.area || '')
                          .trim()
                          .toUpperCase() === areaOption.toUpperCase();

                      return (
                        <Chip
                          key={areaOption}
                          label={areaOption}
                          clickable
                          color={isActive ? 'primary' : 'default'}
                          variant={isActive ? 'filled' : 'outlined'}
                          onClick={() => onAreaSelect(areaOption, false)}
                          onDelete={() => onRequestDeleteArea(areaOption, false)}
                          sx={{
                            fontWeight: 700,
                            borderRadius: 2,
                            bgcolor: isActive ? '#FF6B35' : undefined,
                            color: isActive ? '#fff' : undefined,
                            '& .MuiChip-label': { px: 1.5 }
                          }}
                        />
                      );
                    })}
                  </Stack>
                ) : (
                  <Typography variant="body2" color="text.secondary">
                    No saved dining areas yet. Type a new area above.
                  </Typography>
                )}
              </Box>
              <Box>
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.75 }}>
                  Bar Areas
                </Typography>
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ mb: 1 }}>
                  <TextField
                    fullWidth
                    size="small"
                    label="Add bar area"
                    placeholder="Indoor, Outdoor, Lounge…"
                    value={isBar ? newQuickAreaValue : ''}
                    onFocus={() => onAreaSelect(createTableForm.area, true)}
                    onChange={(event) => onNewQuickAreaChange(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        onAddQuickArea(true);
                      }
                    }}
                  />
                  <Button variant="outlined" onClick={() => onAddQuickArea(true)} sx={{ minWidth: { sm: 120 } }}>
                    Add Area
                  </Button>
                </Stack>
                {quickBarAreas.length ? (
                  <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', rowGap: 1 }}>
                    {quickBarAreas.map((areaOption) => {
                      const isActive =
                        isBar &&
                        String(createTableForm.area || '')
                          .trim()
                          .toUpperCase() === areaOption.toUpperCase();

                      return (
                        <Chip
                          key={areaOption}
                          label={areaOption}
                          clickable
                          color={isActive ? 'primary' : 'default'}
                          variant={isActive ? 'filled' : 'outlined'}
                          onClick={() => onAreaSelect(areaOption, true)}
                          onDelete={() => onRequestDeleteArea(areaOption, true)}
                          sx={{
                            fontWeight: 700,
                            borderRadius: 2,
                            bgcolor: isActive ? '#0f766e' : undefined,
                            color: isActive ? '#fff' : undefined,
                            '& .MuiChip-label': { px: 1.5 }
                          }}
                        />
                      );
                    })}
                  </Stack>
                ) : (
                  <Typography variant="body2" color="text.secondary">
                    No saved bar areas yet. Type a new bar area above.
                  </Typography>
                )}
              </Box>
            </Stack>
          </Box>

          {createTableConflict ? (
            <Box
              sx={{
                p: 1.5,
                borderRadius: 3,
                bgcolor: 'rgba(220,38,38,0.08)',
                border: '1px solid rgba(220,38,38,0.16)'
              }}
            >
              <Typography variant="body2" sx={{ color: '#b91c1c', fontWeight: 600 }}>
                {createTableConflict}
              </Typography>
            </Box>
          ) : null}

          <Grid container spacing={2}>
            <Grid size={{ xs: 12, sm: 6 }}>
              <TextField
                fullWidth
                label="Table Code"
                placeholder="T1"
                value={createTableForm.code}
                onChange={onFieldChange('code')}
                error={Boolean(createTableConflict && createTableConflict.toLowerCase().includes('code'))}
                helperText="Auto-filled from area, but you can change it"
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <TextField
                fullWidth
                label="Display Name"
                placeholder="T1"
                value={createTableForm.name}
                onChange={onFieldChange('name')}
                error={Boolean(createTableConflict && createTableConflict.toLowerCase().includes('display name'))}
                helperText="Auto-filled from area, but you can change it"
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <TextField
                fullWidth
                label="Area"
                placeholder="Indoor, Garden, Lounge…"
                value={createTableForm.area}
                onChange={onFieldChange('area')}
                helperText={`Renames this ${isBar ? 'Bar' : 'Dining'} table's area — does not change its section`}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <TextField
                fullWidth
                type="number"
                label="Seats"
                value={createTableForm.seats}
                onChange={onFieldChange('seats')}
                inputProps={{ min: 1 }}
              />
            </Grid>
            <Grid size={12}>
              <TableWaiterPicker
                active={open}
                value={createTableForm.assignedWaiters || []}
                onChange={(ids) => onFieldChange('assignedWaiters')({ target: { value: ids } })}
              />
            </Grid>
            <Grid size={12}>
              <TextField
                fullWidth
                multiline
                minRows={3}
                label="Notes"
                placeholder="Optional notes"
                value={createTableForm.notes}
                onChange={onFieldChange('notes')}
              />
            </Grid>
          </Grid>
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button color="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="contained" onClick={onCreateTable} disabled={!isCreateTableValid}>
          Create Table
        </Button>
      </DialogActions>
    </Dialog>
  );
}

CreateTableDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  createTableForm: PropTypes.object.isRequired,
  createTableConflict: PropTypes.string,
  newQuickAreaValue: PropTypes.string.isRequired,
  quickDiningAreas: PropTypes.array.isRequired,
  quickBarAreas: PropTypes.array.isRequired,
  suggestedTableIdentity: PropTypes.object.isRequired,
  isCreateTableValid: PropTypes.bool.isRequired,
  isCashierTableView: PropTypes.bool,
  onClose: PropTypes.func.isRequired,
  onFieldChange: PropTypes.func.isRequired,
  onAreaSelect: PropTypes.func.isRequired,
  onAddQuickArea: PropTypes.func.isRequired,
  onRequestDeleteArea: PropTypes.func.isRequired,
  onCreateTable: PropTypes.func.isRequired,
  onNewQuickAreaChange: PropTypes.func.isRequired
};
