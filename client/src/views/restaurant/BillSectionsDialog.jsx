import PropTypes from 'prop-types';
import { useEffect, useMemo, useState } from 'react';

import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControlLabel from '@mui/material/FormControlLabel';
import Grid from '@mui/material/Grid';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';

import AddRoundedIcon from '@mui/icons-material/AddRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';

import { deleteBillSection, fetchBillSections, saveBillSection } from '../../api/billSections';

// Bill Sections (Tenant.sectionBillEnabled) — which menu categories print together on the
// Section-wise Bill (e.g. "Drinks" = bar, bar-beer). Opened from the Menu Item page. A category
// can be in one section only; categories in no section print under "Others".

const GRADIENT = 'linear-gradient(135deg, #DE5A3D 0%, #B4432A 100%)';
const EMPTY_FORM = { id: null, name: '', sortOrder: '', categories: [] };
const fieldSx = { '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } };

function FieldLabel({ children }) {
  return (
    <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
      {children}
    </Typography>
  );
}

FieldLabel.propTypes = { children: PropTypes.node };

export default function BillSectionsDialog({ open, onClose, menuItems = [] }) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const [sections, setSections] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  // null: the list. An object: the add/edit form.
  const [form, setForm] = useState(null);

  // Every menu category once: [{ value: 'bar', label: 'Bar' }], by label.
  const categories = useMemo(() => {
    const byValue = new Map();
    menuItems.forEach((item) => {
      const value = String(item.category || '')
        .trim()
        .toLowerCase();
      if (value && !byValue.has(value)) byValue.set(value, item.categoryLabel || item.category);
    });
    return [...byValue.entries()].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
  }, [menuItems]);
  const labelOf = (value) => categories.find((c) => c.value === value)?.label || value;

  // category -> the section it is in (excluding the one being edited).
  const takenBy = useMemo(() => {
    const map = new Map();
    sections.forEach((section) => {
      if (form && section._id === form.id) return;
      (section.categories || []).forEach((category) => map.set(category, section.name));
    });
    return map;
  }, [sections, form]);

  const othersCategories = useMemo(() => {
    const used = new Set(sections.flatMap((s) => s.categories || []));
    return categories.filter((c) => !used.has(c.value));
  }, [sections, categories]);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      setSections(await fetchBillSections());
    } catch (err) {
      setError(err?.message || 'Could not load bill sections');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    setForm(null);
    load();
  }, [open]);

  const startAdd = () => {
    const nextOrder = sections.reduce((max, s) => Math.max(max, Number(s.sortOrder) || 0), 0) + 1;
    setError('');
    setForm({ ...EMPTY_FORM, sortOrder: String(nextOrder) });
  };

  const startEdit = (section) => {
    setError('');
    setForm({
      id: section._id,
      name: section.name,
      sortOrder: String(section.sortOrder ?? 0),
      categories: [...(section.categories || [])]
    });
  };

  const toggleCategory = (value) => {
    setForm((prev) => ({
      ...prev,
      categories: prev.categories.includes(value) ? prev.categories.filter((c) => c !== value) : [...prev.categories, value]
    }));
  };

  const handleSave = async () => {
    if (!form.name.trim()) return setError('Section name is required');
    if (!form.categories.length) return setError('Pick at least one category');
    setSaving(true);
    setError('');
    try {
      await saveBillSection(form.id, { name: form.name.trim(), sortOrder: Number(form.sortOrder) || 0, categories: form.categories });
      setForm(null);
      await load();
    } catch (err) {
      setError(err?.message || 'Could not save the section');
    } finally {
      setSaving(false);
    }
    return undefined;
  };

  const handleDelete = async (section) => {
    if (!window.confirm(`Delete the "${section.name}" section? Its categories will print under "Others".`)) return;
    setError('');
    try {
      await deleteBillSection(section._id);
      await load();
    } catch (err) {
      setError(err?.message || 'Could not delete the section');
    }
  };

  const formValid = form && form.name.trim() && form.categories.length > 0;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullWidth
      maxWidth="sm"
      fullScreen={isMobile}
      PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}
    >
      <DialogTitle sx={{ p: 0 }}>
        <Box sx={{ background: GRADIENT, px: { xs: 2, sm: 3 }, py: 2.5 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
            <Stack direction="row" spacing={2} alignItems="center" sx={{ minWidth: 0 }}>
              <Box
                sx={{
                  width: 48,
                  height: 48,
                  borderRadius: 2.5,
                  bgcolor: 'rgba(255,255,255,0.15)',
                  display: 'grid',
                  placeItems: 'center',
                  flexShrink: 0
                }}
              >
                <ReceiptLongRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
              </Box>
              <Box sx={{ minWidth: 0 }}>
                <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>
                  {form ? (form.id ? 'Edit Bill Section' : 'Add Bill Section') : 'Bill Sections'}
                </Typography>
                <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>
                  Categories that print together on the Section-wise Bill
                </Typography>
              </Box>
            </Stack>
            <IconButton
              size="small"
              onClick={onClose}
              sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}
            >
              <CloseRoundedIcon fontSize="small" />
            </IconButton>
          </Stack>
        </Box>
      </DialogTitle>

      <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
        <Stack spacing={2} sx={{ pt: 2 }}>
          {error && <Alert severity="error">{error}</Alert>}

          {!form && loading && (
            <Box sx={{ display: 'grid', placeItems: 'center', py: 4 }}>
              <CircularProgress size={28} />
            </Box>
          )}

          {!form && !loading && (
            <>
              {sections.length === 0 && (
                <Typography variant="body2" color="text.secondary">
                  No sections yet. Add one, for example "Drinks" with the bar categories and "Food" with the rest.
                </Typography>
              )}
              {sections.map((section) => (
                <Box key={section._id} sx={{ p: 1.5, borderRadius: 2, bgcolor: '#fff', border: '1px solid', borderColor: 'divider' }}>
                  <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1}>
                    <Box sx={{ minWidth: 0 }}>
                      <Typography sx={{ fontWeight: 700 }}>
                        {section.name}
                        <Typography component="span" variant="caption" color="text.secondary" sx={{ ml: 1 }}>
                          Order {section.sortOrder ?? 0}
                        </Typography>
                      </Typography>
                      <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 0.5, mt: 0.75 }}>
                        {(section.categories || []).map((category) => (
                          <Chip key={category} size="small" label={labelOf(category)} />
                        ))}
                      </Stack>
                    </Box>
                    <Stack direction="row" spacing={0.5} sx={{ flexShrink: 0 }}>
                      <IconButton size="small" onClick={() => startEdit(section)} aria-label={`Edit ${section.name}`}>
                        <EditRoundedIcon fontSize="small" />
                      </IconButton>
                      <IconButton size="small" color="error" onClick={() => handleDelete(section)} aria-label={`Delete ${section.name}`}>
                        <DeleteOutlineRoundedIcon fontSize="small" />
                      </IconButton>
                    </Stack>
                  </Stack>
                </Box>
              ))}
              {sections.length > 0 && othersCategories.length > 0 && (
                <Box sx={{ p: 1.5, borderRadius: 2, border: '1px dashed', borderColor: 'divider' }}>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
                    Printed under &quot;Others&quot; (in no section)
                  </Typography>
                  <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 0.5, mt: 0.75 }}>
                    {othersCategories.map((c) => (
                      <Chip key={c.value} size="small" variant="outlined" label={c.label} />
                    ))}
                  </Stack>
                </Box>
              )}
            </>
          )}

          {form && (
            <>
              <Grid container spacing={2}>
                <Grid size={{ xs: 12, sm: 8 }}>
                  <Stack spacing={0.75}>
                    <FieldLabel>Section Name *</FieldLabel>
                    <TextField
                      fullWidth
                      size="small"
                      value={form.name}
                      placeholder="e.g. Drinks"
                      inputProps={{ maxLength: 60 }}
                      onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                      sx={fieldSx}
                    />
                  </Stack>
                </Grid>
                <Grid size={{ xs: 12, sm: 4 }}>
                  <Stack spacing={0.75}>
                    <FieldLabel>Print Order</FieldLabel>
                    <TextField
                      fullWidth
                      size="small"
                      type="number"
                      value={form.sortOrder}
                      onChange={(e) => setForm((prev) => ({ ...prev, sortOrder: e.target.value }))}
                      sx={fieldSx}
                    />
                  </Stack>
                </Grid>
              </Grid>

              <Stack spacing={0.75}>
                <FieldLabel>Categories *</FieldLabel>
                {categories.length === 0 ? (
                  <Typography variant="body2" color="text.secondary">
                    No menu categories yet.
                  </Typography>
                ) : (
                  <Box sx={{ p: 1, borderRadius: 2, bgcolor: '#fff', border: '1px solid', borderColor: 'divider' }}>
                    <Grid container>
                      {categories.map((c) => {
                        const owner = takenBy.get(c.value);
                        return (
                          <Grid key={c.value} size={{ xs: 12, sm: 6 }}>
                            <FormControlLabel
                              control={
                                <Checkbox
                                  size="small"
                                  checked={form.categories.includes(c.value)}
                                  disabled={Boolean(owner)}
                                  onChange={() => toggleCategory(c.value)}
                                />
                              }
                              label={
                                <Typography variant="body2" sx={{ wordBreak: 'break-word' }}>
                                  {c.label}
                                  {owner && (
                                    <Typography component="span" variant="caption" color="text.secondary">
                                      {` (in ${owner})`}
                                    </Typography>
                                  )}
                                </Typography>
                              }
                            />
                          </Grid>
                        );
                      })}
                    </Grid>
                  </Box>
                )}
              </Stack>
            </>
          )}
        </Stack>
      </DialogContent>

      <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
        <Stack direction="row" spacing={1} justifyContent="flex-end" flexWrap="wrap" useFlexGap sx={{ width: '100%' }}>
          {form ? (
            <>
              <Button color="secondary" sx={{ borderRadius: 2 }} onClick={() => setForm(null)} disabled={saving}>
                Back
              </Button>
              <Button
                variant="contained"
                onClick={handleSave}
                disabled={!formValid || saving}
                sx={{ borderRadius: 2, px: 3, background: GRADIENT, '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}
              >
                {saving ? 'Saving...' : 'Save'}
              </Button>
            </>
          ) : (
            <>
              <Button color="secondary" sx={{ borderRadius: 2 }} onClick={onClose}>
                Close
              </Button>
              <Button
                variant="contained"
                startIcon={<AddRoundedIcon />}
                onClick={startAdd}
                disabled={loading}
                sx={{ borderRadius: 2, px: 3, background: GRADIENT, '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}
              >
                Add Section
              </Button>
            </>
          )}
        </Stack>
      </DialogActions>
    </Dialog>
  );
}

BillSectionsDialog.propTypes = {
  open: PropTypes.bool,
  onClose: PropTypes.func,
  menuItems: PropTypes.array
};
