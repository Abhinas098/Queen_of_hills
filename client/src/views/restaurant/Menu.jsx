import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import AccessTimeRoundedIcon from '@mui/icons-material/AccessTimeRounded';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import HistoryRoundedIcon from '@mui/icons-material/HistoryRounded';
import PriceChangeRoundedIcon from '@mui/icons-material/PriceChangeRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import RestaurantRoundedIcon from '@mui/icons-material/RestaurantRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import UploadRoundedIcon from '@mui/icons-material/UploadRounded';
import UploadFileRoundedIcon from '@mui/icons-material/UploadFileRounded';
import VisibilityRoundedIcon from '@mui/icons-material/VisibilityRounded';
import MuiAlert from '@mui/material/Alert';
import Autocomplete from '@mui/material/Autocomplete';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
import Collapse from '@mui/material/Collapse';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import MenuItem from '@mui/material/MenuItem';
import Snackbar from '@mui/material/Snackbar';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';
import Grid from '@mui/system/Grid';

import { useDispatch, useSelector } from 'store';
import {
  createRestaurantMenuItem,
  createRestaurantRateCategory,
  createRestaurantStockGroup,
  deleteRestaurantMenuItem,
  deleteRestaurantRateCategory,
  deleteRestaurantStockGroup,
  fetchIngredientRatesData,
  fetchRestaurantData,
  fetchStockItemsData,
  toggleRestaurantMenuStock,
  updateRestaurantMenuItem,
  updateRestaurantRateCategory,
  updateRestaurantStockGroup,
  uploadRestaurantMenuImage
} from '../../store/slices/restaurant';
import { useGetMenuMaster } from '../../api/menu';
import MenuOrderingFields from './MenuOrderingFields';
import useAuth from '../../hooks/useAuth';
import { hasPermission } from '../../utils/accessControl';
import BarStockSection from './barInventory/BarStockSection';
import useBarMenuLink from './barInventory/useBarMenuLink';
import { fetchBarLinks } from '../../api/barInventory';
import MenuCombosDialog from './MenuCombosDialog';
import BillSectionsDialog from './BillSectionsDialog';
import MenuExcelImportDialog from './menuImport/MenuExcelImportDialog';

function slugify(value) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

// Natural conversion numbers: "how many alt units = 1 base unit"
// e.g. kg→gm: 1000 means "1 KG = 1000 GM"
// Stored internally as factor = 1/naturalNumber (price multiplier)
const KNOWN_FACTORS = {
  kg: { g: 1000, gm: 1000, gram: 1000, grams: 1000, '500g': 2, '250g': 4, '100g': 10, '50g': 20 },
  g: { kg: 0.001 },
  gm: { kg: 0.001 },
  gram: { kg: 0.001 },
  l: { ml: 1000 },
  litre: { ml: 1000 },
  liter: { ml: 1000 },
  lt: { ml: 1000 },
  ml: { l: 0.001, litre: 0.001, liter: 0.001, lt: 0.001 },
  dozen: { pcs: 12, piece: 12, pieces: 12 },
  pcs: { dozen: +(1 / 12).toFixed(4), piece: 1 }
};

function getAutoFactor(baseUom, altUom) {
  const base = baseUom.trim().toLowerCase();
  const alt = altUom.trim().toLowerCase();
  return KNOWN_FACTORS[base]?.[alt] ?? null;
}

function getInitialFormState() {
  return {
    name: '',
    shortName: '',
    itemCode: '',
    // Liquor Item (2026-11-23, Bar Module) — gated by Tenant.barModuleEnabled; Bar Stock Report/
    // Excise Report sum real POS sales of whichever items carry this flag.
    isLiquor: false,
    description: '',
    dietaryType: 'veg',
    categoryLabel: '',
    subCategory: '',
    price: '',
    prepTime: '',
    hsn: '',
    // Optional — see StockGroup master. Blank keeps this item on the old flat GST/VAT behavior.
    stockGroup: '',
    uom: '',
    allowDecimalQty: false,
    uomConversions: [],
    image: '',
    imageAssetId: '',
    kotStation: '',
    // KOT / BOT routing and QR ordering add-ons (MenuOrderingFields.jsx).
    addOnItems: [],
    qrModifiers: [],
    // Alternate named prices for this item (e.g. "Student" @ ₹70) — see RateCategory master.
    // Empty by default: an item with no rateOptions shows no rate picker at order time at all.
    rateOptions: [],
    // Recipe & ingredient costing, off by default (agent.md §8: absent, not zeroed, when unused).
    portionControl: getInitialPortionControl()
  };
}

// ── Portion Control (recipe & ingredient costing) ───────────────────────────

const CARD_BATCH = 48;

const PORTION_CONTROL_UNITS = ['GM', 'KG', 'ML', 'L', 'PCS'];
// Ingredient Lines number inputs (2026-10-01) — the browser's spin arrows ate ~20px of an already
// narrow field, clipping values like "500" / "0.5". Typing is unchanged; arrows are just hidden.
const NO_SPINNER_SX = {
  '& input[type=number]': { MozAppearance: 'textfield' },
  '& input[type=number]::-webkit-outer-spin-button, & input[type=number]::-webkit-inner-spin-button': { WebkitAppearance: 'none', margin: 0 }
};

// Same order-type vocabulary used across the restaurant module (Table.jsx/Order.jsx/
// useRestaurantFloor.js) — reused here rather than inventing a new list.
const APPLICABLE_FOR_OPTIONS = [
  { value: 'dine-in', label: 'Dine In' },
  { value: 'bar', label: 'Bar' },
  { value: 'take-away', label: 'Take Away' },
  { value: 'delivery', label: 'Delivery' },
  { value: 'room-service', label: 'Room Service' }
];

function getInitialPortionControl() {
  return { enabled: false, recipeCode: '', servingSizeGm: '', yieldPercent: '', applicableFor: [], ingredients: [] };
}

let portionIngredientKeySeq = 0;
function emptyPortionIngredient() {
  portionIngredientKeySeq += 1;
  return { _key: `ing-${portionIngredientKeySeq}`, name: '', unit: '', netQty: '', wastagePercent: '', purchaseRate: '' };
}

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

// Gross Qty Required = Net Qty inflated by wastage (10% wastage on 180 GM needs 200 GM bought);
// Ingredient Cost = Gross Qty * Purchase Rate — mirrors the source recipe-costing sheet exactly.
function computeIngredientDerived(ingredient) {
  const netQty = Number(ingredient.netQty) || 0;
  const wastagePercent = Number(ingredient.wastagePercent) || 0;
  const purchaseRate = Number(ingredient.purchaseRate) || 0;
  const wastageFactor = 1 - wastagePercent / 100;
  const grossQtyRequired = wastageFactor > 0 ? round2(netQty / wastageFactor) : netQty;
  const ingredientCost = round2(grossQtyRequired * purchaseRate);
  return { grossQtyRequired, ingredientCost };
}

// Trims/coerces the form's string-valued fields into the shape the API expects. Rows with a
// blank Ingredient Name are dropped — mirrors ReceiptNoteDialog's item-row submit filtering.
function serializePortionControlForSubmit(pc) {
  return {
    enabled: Boolean(pc?.enabled),
    recipeCode: (pc?.recipeCode || '').trim(),
    servingSizeGm: Number(pc?.servingSizeGm) || 0,
    yieldPercent: Number(pc?.yieldPercent) || 0,
    applicableFor: pc?.applicableFor || [],
    ingredients: (pc?.ingredients || [])
      .filter((ing) => ing.name.trim())
      .map((ing) => ({
        name: ing.name.trim(),
        unit: ing.unit.trim(),
        netQty: Number(ing.netQty) || 0,
        wastagePercent: Number(ing.wastagePercent) || 0,
        purchaseRate: Number(ing.purchaseRate) || 0
      }))
  };
}

function computePortionControlSummary(portionControl, price) {
  const ingredients = portionControl?.ingredients || [];
  const totalRecipeCost = round2(ingredients.reduce((sum, ing) => sum + computeIngredientDerived(ing).ingredientCost, 0));
  const menuSellingPrice = Number(price) || 0;
  const foodCostPercent = menuSellingPrice > 0 ? round2((totalRecipeCost / menuSellingPrice) * 100) : 0;
  const grossProfit = round2(menuSellingPrice - totalRecipeCost);
  const grossProfitMarginPercent = menuSellingPrice > 0 ? round2((grossProfit / menuSellingPrice) * 100) : 0;
  return { totalRecipeCost, menuSellingPrice, foodCostPercent, grossProfit, grossProfitMarginPercent };
}

// value/onChange follow the same controlled-object pattern as DietaryToggle above. `ingredientRates`
// (from ReceiptNote purchase history, state.restaurant.ingredientRates) drives the Ingredient Name
// autocomplete and the Purchase Rate auto-fill — same freeSolo-Autocomplete-over-history pattern
// already used for Party Name in ReceiptNoteDialog.jsx (no managed ingredient master).
function PortionControlSection({ value, onChange, price, ingredientRates }) {
  const pc = value || getInitialPortionControl();
  const setField = (field, val) => onChange({ ...pc, [field]: val });

  const updateIngredient = (index, field, val) => {
    const next = pc.ingredients.map((ing, i) => {
      if (i !== index) return ing;
      const updated = { ...ing, [field]: val };
      if (field === 'name') {
        const match = (ingredientRates || []).find((r) => r.itemName.trim().toLowerCase() === String(val).trim().toLowerCase());
        if (match) updated.purchaseRate = String(match.avgRate);
      }
      return updated;
    });
    setField('ingredients', next);
  };

  const addIngredient = () => setField('ingredients', [...pc.ingredients, emptyPortionIngredient()]);
  const removeIngredient = (index) =>
    setField(
      'ingredients',
      pc.ingredients.filter((_, i) => i !== index)
    );

  const summary = computePortionControlSummary(pc, price);

  return (
    <Box sx={{ p: 2.5, borderRadius: '20px', border: '1.2px solid #E2E8F0', bgcolor: '#FFFFFF', boxShadow: '0 2px 6px rgba(0,0,0,0.02)' }}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: pc.enabled ? 2 : 0 }}>
        <Box>
          <Typography
            sx={{ color: '#0F172A', textTransform: 'uppercase', letterSpacing: '0.05em', fontSize: '0.78rem', fontWeight: 900, display: 'block' }}
          >
            PORTION CONTROL
          </Typography>
          <Typography sx={{ color: '#64748B', fontSize: '0.75rem', fontWeight: 500, mt: 0.25 }}>
            Recipe &amp; ingredient costing for this item (optional)
          </Typography>
        </Box>
        <Switch checked={pc.enabled} onChange={(e) => setField('enabled', e.target.checked)} />
      </Stack>

      {pc.enabled && (
        <Stack spacing={2.5}>
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, sm: 4 }}>
              <Typography sx={{ fontWeight: 800, fontSize: '0.72rem', color: '#1E293B', textTransform: 'uppercase', mb: 0.75 }}>
                Recipe Code
              </Typography>
              <TextField
                fullWidth
                size="small"
                placeholder="e.g. RC001"
                value={pc.recipeCode}
                onChange={(e) => setField('recipeCode', e.target.value)}
                sx={{
                  '& .MuiOutlinedInput-root': {
                    borderRadius: '12px',
                    bgcolor: '#FAF8F7',
                    fontWeight: 700,
                    color: '#0F172A',
                    '& fieldset': { borderColor: '#CBD5E1' },
                    '&:hover fieldset': { borderColor: '#94A3B8' },
                    '&.Mui-focused fieldset': { borderColor: '#DE5A3D' }
                  }
                }}
              />
            </Grid>
            <Grid size={{ xs: 6, sm: 4 }}>
              <Typography sx={{ fontWeight: 800, fontSize: '0.72rem', color: '#1E293B', textTransform: 'uppercase', mb: 0.75 }}>
                Serving Size (gm)
              </Typography>
              <TextField
                fullWidth
                size="small"
                type="number"
                placeholder="e.g. 150"
                value={pc.servingSizeGm}
                onChange={(e) => setField('servingSizeGm', e.target.value)}
                inputProps={{ min: 0 }}
                sx={{
                  '& .MuiOutlinedInput-root': {
                    borderRadius: '12px',
                    bgcolor: '#FAF8F7',
                    fontWeight: 700,
                    color: '#0F172A',
                    '& fieldset': { borderColor: '#CBD5E1' },
                    '&:hover fieldset': { borderColor: '#94A3B8' },
                    '&.Mui-focused fieldset': { borderColor: '#DE5A3D' }
                  }
                }}
              />
            </Grid>
            <Grid size={{ xs: 6, sm: 4 }}>
              <Typography sx={{ fontWeight: 800, fontSize: '0.72rem', color: '#1E293B', textTransform: 'uppercase', mb: 0.75 }}>
                Yield %
              </Typography>
              <TextField
                fullWidth
                size="small"
                type="number"
                placeholder="e.g. 95"
                value={pc.yieldPercent}
                onChange={(e) => setField('yieldPercent', e.target.value)}
                inputProps={{ min: 0, max: 100 }}
                sx={{
                  '& .MuiOutlinedInput-root': {
                    borderRadius: '12px',
                    bgcolor: '#FAF8F7',
                    fontWeight: 700,
                    color: '#0F172A',
                    '& fieldset': { borderColor: '#CBD5E1' },
                    '&:hover fieldset': { borderColor: '#94A3B8' },
                    '&.Mui-focused fieldset': { borderColor: '#DE5A3D' }
                  }
                }}
              />
            </Grid>
            <Grid size={12}>
              <Typography sx={{ fontWeight: 800, fontSize: '0.72rem', color: '#1E293B', textTransform: 'uppercase', mb: 0.75 }}>
                Applicable For
              </Typography>
              <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', gap: 1 }}>
                {APPLICABLE_FOR_OPTIONS.map((opt) => {
                  const selected = pc.applicableFor.includes(opt.value);
                  return (
                    <Chip
                      key={opt.value}
                      label={opt.label}
                      size="small"
                      onClick={() =>
                        setField(
                          'applicableFor',
                          selected ? pc.applicableFor.filter((v) => v !== opt.value) : [...pc.applicableFor, opt.value]
                        )
                      }
                      sx={{
                        height: 28,
                        fontSize: '0.75rem',
                        borderRadius: '10px',
                        fontWeight: selected ? 800 : 600,
                        border: `1.2px solid ${selected ? '#DE5A3D' : '#CBD5E1'}`,
                        bgcolor: selected ? '#FFF1EE' : '#FAF8F7',
                        color: selected ? '#DE5A3D' : '#334155',
                        cursor: 'pointer',
                        transition: 'all 0.15s',
                        '&:hover': { borderColor: '#DE5A3D', bgcolor: '#FFF1EE', color: '#DE5A3D' }
                      }}
                    />
                  );
                })}
              </Stack>
            </Grid>
          </Grid>

          <Stack spacing={1.5}>
            <Typography sx={{ fontWeight: 800, fontSize: '0.75rem', color: '#1E293B', textTransform: 'uppercase' }}>
              Ingredient Lines
            </Typography>
            {pc.ingredients.length === 0 && (
              <Typography sx={{ fontSize: '0.75rem', color: '#94A3B8', fontWeight: 500, fontStyle: 'italic' }}>
                No ingredients added yet. Click &quot;+ Add Ingredient&quot; below to define recipe portions.
              </Typography>
            )}
            {pc.ingredients.map((ing, idx) => {
              const derived = computeIngredientDerived(ing);
              return (
                <Box key={ing._key} sx={{ p: 1.5, borderRadius: '14px', border: '1.2px solid #E2E8F0', bgcolor: '#FAF8F7' }}>
                  <Grid container spacing={1.2} alignItems="flex-end">
                    {/* Ingredient Name gets its own full-width row (2026-10-01) — 7 fields in one 12-col row
                        left Unit/Net Qty/Rate/Cost too narrow, clipping "GM", "500" and "₹500.00". */}
                    <Grid size={{ xs: 12, sm: 12 }}>
                      <Typography sx={{ fontWeight: 800, fontSize: '0.7rem', color: '#334155', textTransform: 'uppercase', mb: 0.5 }}>
                        Ingredient Name
                      </Typography>
                      <Autocomplete
                        freeSolo
                        size="small"
                        options={(ingredientRates || []).map((r) => r.itemName)}
                        inputValue={ing.name}
                        onInputChange={(_, newValue) => updateIngredient(idx, 'name', newValue)}
                        renderInput={(params) => (
                          <TextField
                            {...params}
                            sx={{
                              '& .MuiOutlinedInput-root': {
                                borderRadius: '10px',
                                bgcolor: '#FFFFFF',
                                fontWeight: 700,
                                '& fieldset': { borderColor: '#CBD5E1' }
                              }
                            }}
                          />
                        )}
                      />
                    </Grid>
                    <Grid size={{ xs: 6, sm: 2.5 }}>
                      <Typography sx={{ fontWeight: 800, fontSize: '0.7rem', color: '#334155', textTransform: 'uppercase', mb: 0.5 }}>
                        Unit
                      </Typography>
                      <TextField
                        select
                        fullWidth
                        size="small"
                        value={ing.unit}
                        onChange={(e) => updateIngredient(idx, 'unit', e.target.value)}
                        sx={{
                          '& .MuiOutlinedInput-root': {
                            borderRadius: '10px',
                            bgcolor: '#FFFFFF',
                            fontWeight: 700,
                            '& fieldset': { borderColor: '#CBD5E1' }
                          }
                        }}
                      >
                        <MenuItem value="">
                          <em>—</em>
                        </MenuItem>
                        {PORTION_CONTROL_UNITS.map((u) => (
                          <MenuItem key={u} value={u}>
                            {u}
                          </MenuItem>
                        ))}
                      </TextField>
                    </Grid>
                    <Grid size={{ xs: 6, sm: 2.5 }}>
                      <Typography sx={{ fontWeight: 800, fontSize: '0.7rem', color: '#334155', textTransform: 'uppercase', mb: 0.5 }}>
                        Net Qty (per portion)
                      </Typography>
                      <TextField
                        fullWidth
                        size="small"
                        type="number"
                        value={ing.netQty}
                        onChange={(e) => updateIngredient(idx, 'netQty', e.target.value)}
                        inputProps={{ min: 0 }}
                        sx={{
                          ...NO_SPINNER_SX,
                          '& .MuiOutlinedInput-root': {
                            borderRadius: '10px',
                            bgcolor: '#FFFFFF',
                            fontWeight: 700,
                            '& fieldset': { borderColor: '#CBD5E1' }
                          }
                        }}
                      />
                    </Grid>
                    <Grid size={{ xs: 6, sm: 2 }}>
                      <Typography sx={{ fontWeight: 800, fontSize: '0.7rem', color: '#334155', textTransform: 'uppercase', mb: 0.5 }}>
                        Wastage %
                      </Typography>
                      <TextField
                        fullWidth
                        size="small"
                        type="number"
                        value={ing.wastagePercent}
                        onChange={(e) => updateIngredient(idx, 'wastagePercent', e.target.value)}
                        inputProps={{ min: 0, max: 100 }}
                        sx={{
                          ...NO_SPINNER_SX,
                          '& .MuiOutlinedInput-root': {
                            borderRadius: '10px',
                            bgcolor: '#FFFFFF',
                            fontWeight: 700,
                            '& fieldset': { borderColor: '#CBD5E1' }
                          }
                        }}
                      />
                    </Grid>
                    <Grid size={{ xs: 6, sm: 2.5 }}>
                      <Typography sx={{ fontWeight: 800, fontSize: '0.7rem', color: '#334155', textTransform: 'uppercase', mb: 0.5 }}>
                        {`Rate / ${ing.unit || 'unit'}`}
                      </Typography>
                      <TextField
                        fullWidth
                        size="small"
                        type="number"
                        value={ing.purchaseRate}
                        onChange={(e) => updateIngredient(idx, 'purchaseRate', e.target.value)}
                        inputProps={{ min: 0 }}
                        InputProps={{ startAdornment: <InputAdornment position="start">₹</InputAdornment> }}
                        sx={{
                          ...NO_SPINNER_SX,
                          '& .MuiOutlinedInput-root': {
                            borderRadius: '10px',
                            bgcolor: '#FFFFFF',
                            fontWeight: 700,
                            '& fieldset': { borderColor: '#CBD5E1' }
                          }
                        }}
                      />
                    </Grid>
                    <Grid size={{ xs: 8, sm: 1.5 }}>
                      <Typography sx={{ fontWeight: 800, fontSize: '0.7rem', color: '#64748B', textTransform: 'uppercase', mb: 0.5 }}>
                        Cost
                      </Typography>
                      <Typography sx={{ fontSize: '0.85rem', fontWeight: 900, color: '#0F172A', mt: 0.5, whiteSpace: 'nowrap' }}>
                        ₹{derived.ingredientCost.toFixed(2)}
                      </Typography>
                    </Grid>
                    <Grid size={{ xs: 4, sm: 1 }} sx={{ display: 'flex', justifyContent: 'flex-end', pb: 0.5 }}>
                      <IconButton size="small" color="error" onClick={() => removeIngredient(idx)} sx={{ borderRadius: '8px', bgcolor: '#FEF2F2', '&:hover': { bgcolor: '#FEE2E2' } }}>
                        <CloseRoundedIcon sx={{ fontSize: 16 }} />
                      </IconButton>
                    </Grid>
                  </Grid>
                </Box>
              );
            })}
            <Button
              size="small"
              variant="outlined"
              startIcon={<AddRoundedIcon sx={{ fontSize: 16 }} />}
              onClick={addIngredient}
              sx={{
                borderRadius: '10px',
                textTransform: 'none',
                fontSize: '0.78rem',
                fontWeight: 800,
                alignSelf: 'flex-start',
                borderColor: '#CBD5E1',
                color: '#334155',
                bgcolor: '#FAF8F7',
                '&:hover': { bgcolor: '#F1ECE8', borderColor: '#94A3B8' }
              }}
            >
              Add Ingredient
            </Button>
          </Stack>

          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ pt: 1, borderTop: '1px solid #F1ECE8' }}>
            <Chip size="small" label={`Total Recipe Cost: ₹${summary.totalRecipeCost.toFixed(2)}`} sx={{ bgcolor: '#FFF1EE', color: '#DE5A3D', fontWeight: 800, border: '1px solid #FCDCD5' }} />
            <Chip size="small" label={`Menu Selling Price: ₹${summary.menuSellingPrice.toFixed(2)}`} sx={{ bgcolor: '#F8FAFC', color: '#334155', fontWeight: 800, border: '1px solid #E2E8F0' }} />
            <Chip size="small" label={`Food Cost: ${summary.foodCostPercent.toFixed(2)}%`} sx={{ bgcolor: '#FEF3C7', color: '#B45309', fontWeight: 800, border: '1px solid #FDE68A' }} />
            <Chip size="small" label={`Gross Profit: ₹${summary.grossProfit.toFixed(2)}`} sx={{ bgcolor: '#F0FDF4', color: '#15803D', fontWeight: 800, border: '1px solid #BBF7D0' }} />
            <Chip
              size="small"
              label={`Gross Profit Margin: ${summary.grossProfitMarginPercent.toFixed(2)}%`}
              sx={{ bgcolor: '#EFF6FF', color: '#1D4ED8', fontWeight: 900, border: '1px solid #BFDBFE' }}
            />
          </Stack>
        </Stack>
      )}
    </Box>
  );
}

function groupMenuItems(items) {
  return items.reduce((acc, item) => {
    if (!acc[item.category]) acc[item.category] = { categoryLabel: item.categoryLabel, subGroups: {} };
    if (!acc[item.category].subGroups[item.subCategory]) acc[item.category].subGroups[item.subCategory] = [];
    acc[item.category].subGroups[item.subCategory].push(item);
    return acc;
  }, {});
}

function DietaryToggle({ value, onChange }) {
  const isPureVeg = value === 'veg';
  const isNonVeg = value === 'non-veg';

  return (
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ width: '100%' }}>
      {/* 100% Pure Veg Button */}
      <Box
        onClick={() => onChange('veg')}
        sx={{
          flex: 1,
          py: 1.2,
          px: 1.5,
          borderRadius: '14px',
          cursor: 'pointer',
          border: isPureVeg ? '2px solid #16A34A' : '1.5px solid #E2E8F0',
          bgcolor: isPureVeg ? '#F0FDF4' : '#FFFFFF',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 1.2,
          transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
          boxShadow: isPureVeg ? '0 2px 8px rgba(22, 163, 74, 0.12)' : 'none',
          '&:hover': {
            borderColor: '#16A34A',
            bgcolor: '#F0FDF4'
          }
        }}
      >
        {/* Radio Indicator */}
        <Box
          sx={{
            width: 16,
            height: 16,
            borderRadius: '50%',
            border: isPureVeg ? '4.5px solid #16A34A' : '2px solid #CBD5E1',
            bgcolor: '#FFFFFF'
          }}
        />
        {/* Veg Square Dot Icon */}
        <Box
          sx={{
            width: 15,
            height: 15,
            borderRadius: '3px',
            border: '1.5px solid #16A34A',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            bgcolor: '#FFFFFF'
          }}
        >
          <Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: '#16A34A' }} />
        </Box>
        <Typography sx={{ fontWeight: 800, fontSize: '0.85rem', color: isPureVeg ? '#15803D' : '#64748B' }}>100% Pure Veg</Typography>
      </Box>

      {/* Non-Vegetarian Button */}
      <Box
        onClick={() => onChange('non-veg')}
        sx={{
          flex: 1,
          py: 1.2,
          px: 1.5,
          borderRadius: '14px',
          cursor: 'pointer',
          border: isNonVeg ? '2px solid #DC2626' : '1.5px solid #E2E8F0',
          bgcolor: isNonVeg ? '#FEF2F2' : '#FFFFFF',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 1.2,
          transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
          boxShadow: isNonVeg ? '0 2px 8px rgba(220, 38, 38, 0.12)' : 'none',
          '&:hover': {
            borderColor: '#DC2626',
            bgcolor: '#FEF2F2'
          }
        }}
      >
        {/* Radio Indicator */}
        <Box
          sx={{
            width: 16,
            height: 16,
            borderRadius: '50%',
            border: isNonVeg ? '4.5px solid #DC2626' : '2px solid #CBD5E1',
            bgcolor: '#FFFFFF'
          }}
        />
        {/* Non-Veg Square Dot Icon */}
        <Box
          sx={{
            width: 15,
            height: 15,
            borderRadius: '3px',
            border: '1.5px solid #DC2626',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            bgcolor: '#FFFFFF'
          }}
        >
          <Box sx={{ width: 6, height: 6, borderRadius: '2px', bgcolor: '#DC2626' }} />
        </Box>
        <Typography sx={{ fontWeight: 800, fontSize: '0.85rem', color: isNonVeg ? '#B91C1C' : '#64748B' }}>Non-Vegetarian</Typography>
      </Box>
    </Stack>
  );
}

function ImageUploadBox({ image, onPickImage, onRemoveImage }) {
  return (
    <Box
      sx={{
        position: 'relative',
        height: '100%',
        minHeight: 180,
        borderRadius: '18px',
        border: '1.5px dashed #FCDCD5',
        bgcolor: '#FFFDFD',
        overflow: 'hidden',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        transition: 'all 0.2s ease',
        cursor: 'pointer',
        '&:hover': {
          borderColor: '#DE5A3D',
          bgcolor: '#FFF9F7'
        }
      }}
    >
      {image.trim() ? (
        <>
          <Box component="img" src={image.trim()} alt="Menu preview" sx={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          <Stack direction="row" spacing={1} sx={{ position: 'absolute', right: 12, bottom: 12 }}>
            <Button
              variant="contained"
              size="small"
              startIcon={<UploadRoundedIcon sx={{ fontSize: 14 }} />}
              onClick={(e) => {
                e.stopPropagation();
                onPickImage();
              }}
              sx={{
                borderRadius: '10px',
                textTransform: 'none',
                fontSize: 12,
                fontWeight: 700,
                py: 0.6,
                px: 1.5,
                bgcolor: '#DE5A3D',
                '&:hover': { bgcolor: '#C54A2F' }
              }}
            >
              Change
            </Button>
            <Button
              variant="outlined"
              size="small"
              onClick={(e) => {
                e.stopPropagation();
                onRemoveImage();
              }}
              sx={{
                borderRadius: '10px',
                textTransform: 'none',
                fontSize: 12,
                fontWeight: 700,
                py: 0.6,
                px: 1.5,
                bgcolor: '#FFFFFF',
                color: '#DC2626',
                borderColor: '#FECACA',
                '&:hover': { bgcolor: '#FEF2F2', borderColor: '#FCA5A5' }
              }}
            >
              Remove
            </Button>
          </Stack>
        </>
      ) : (
        <ButtonBase
          onClick={onPickImage}
          sx={{
            width: '100%',
            height: '100%',
            borderRadius: '18px',
            p: 3,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center'
          }}
        >
          <Stack spacing={1} sx={{ alignItems: 'center' }}>
            <Box
              sx={{
                width: 48,
                height: 48,
                borderRadius: '14px',
                bgcolor: '#FFF1EE',
                border: '1px solid #FCDCD5',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#DE5A3D'
              }}
            >
              <UploadRoundedIcon sx={{ fontSize: 24 }} />
            </Box>
            <Typography sx={{ fontWeight: 800, fontSize: '0.95rem', color: '#131E2C' }}>Upload Recipe Photo</Typography>
            <Typography sx={{ fontSize: '0.75rem', fontWeight: 600, color: '#94A3B8', textAlign: 'center' }}>
              Drag &amp; drop or click • JPG, PNG, WEBP (Max 5MB)
            </Typography>
          </Stack>
        </ButtonBase>
      )}
    </Box>
  );
}

// A locked field has to look locked: grey fill, dashed border and a "not allowed" pointer.
const LOCKED_FIELD_SX = {
  '& .MuiInputBase-root.Mui-disabled': { bgcolor: '#E2E8F0', cursor: 'not-allowed' },
  '& .MuiInputBase-root.Mui-disabled input': { cursor: 'not-allowed', caretColor: 'transparent', userSelect: 'none', pointerEvents: 'none', bgcolor: 'transparent' },
  '& .MuiInputBase-root.Mui-disabled fieldset': { borderStyle: 'dashed', borderColor: '#94A3B8' }
};

// ── Menu item card ────────────────────────────────────────────────────────
// Memoised so that typing in the Add/Edit dialogs does not re-render the cards. Every prop must
// keep the same identity between renders.
const MenuCard = memo(function MenuCard({ item, isSidebarOpen, comboEnabled, onToggleStock, onView, onEdit, onDelete }) {
  const inStock = item.status !== 'out-of-stock';
  const isVeg = item.dietaryType === 'veg';
  const hasImage = Boolean(item.image && item.image.trim());

  // 6 cards per row when sidebar is closed (span 2 out of 12 columns = 6 items), 5 cards when open (span 2.4)
  const gridCols = isSidebarOpen
    ? { xs: 12, sm: 6, md: 4, lg: 3, xl: 2.4 }
    : { xs: 12, sm: 6, md: 4, lg: 2.4, xl: 2 };

  return (
    <Grid size={gridCols}>
      <Box
        className="menu-item-card-box"
        sx={{
          p: 1.5,
          borderRadius: '18px',
          border: inStock ? '1.5px solid #E2E8F0' : '1.5px dashed #CBD5E1',
          bgcolor: '#FFFFFF',
          boxShadow: inStock
            ? '0 3px 12px rgba(15, 23, 42, 0.06), 0 1px 3px rgba(0, 0, 0, 0.03)'
            : '0 1px 4px rgba(0,0,0,0.03)',
          transition: 'all 0.24s cubic-bezier(0.34, 1.56, 0.64, 1)',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          height: '100%',
          opacity: inStock ? 1 : 0.72,
          position: 'relative',
          overflow: 'hidden',
          '&:hover': {
            transform: inStock ? 'translateY(-4px)' : 'none',
            borderColor: inStock ? '#DE5A3D' : '#CBD5E1',
            boxShadow: inStock
              ? '0 16px 30px -6px rgba(222, 90, 61, 0.2), 0 4px 12px -2px rgba(15, 23, 42, 0.08)'
              : 'none',
            '& .menu-item-title': {
              color: inStock ? '#DE5A3D' : '#64748B'
            },
            '& .menu-item-image': {
              transform: 'scale(1.06)'
            }
          }
        }}
      >
        <Box>
          {/* Image Area with Gradient & Glass Badge */}
          <Box
            sx={{
              mb: 1.25,
              height: 124,
              borderRadius: '14px',
              overflow: 'hidden',
              position: 'relative',
              bgcolor: hasImage ? '#0F172A' : '#F8FAFC',
              border: '1px solid #EEF2F6',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            {hasImage ? (
              <>
                <Box
                  component="img"
                  className="menu-item-image"
                  loading="lazy"
                  decoding="async"
                  src={item.image.trim()}
                  alt={item.name}
                  sx={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                    transition: 'transform 0.45s cubic-bezier(0.4, 0, 0.2, 1)'
                  }}
                />
                {/* Subtle bottom gradient for image readability */}
                <Box
                  sx={{
                    position: 'absolute',
                    inset: 0,
                    background: 'linear-gradient(180deg, rgba(0,0,0,0) 50%, rgba(0,0,0,0.35) 100%)',
                    pointerEvents: 'none'
                  }}
                />
              </>
            ) : (
              <Stack spacing={0.6} sx={{ alignItems: 'center', color: '#DE5A3D' }}>
                <Box
                  sx={{
                    width: 42,
                    height: 42,
                    borderRadius: '12px',
                    bgcolor: '#FFF1EE',
                    border: '1.2px solid #FCDCD5',
                    boxShadow: '0 2px 8px rgba(222,90,61,0.1)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#DE5A3D'
                  }}
                >
                  <RestaurantRoundedIcon sx={{ fontSize: 22 }} />
                </Box>
                <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#DE5A3D', letterSpacing: '0.02em' }}>
                  No Photo
                </Typography>
              </Stack>
            )}

            {/* In Stock / Out of Stock Pill Overlay (Top Right Glassmorphism) */}
            <Box
              sx={{
                position: 'absolute',
                top: 8,
                right: 8,
                px: 1.1,
                py: 0.35,
                borderRadius: '20px',
                bgcolor: inStock ? 'rgba(255, 255, 255, 0.96)' : 'rgba(254, 242, 242, 0.96)',
                backdropFilter: 'blur(8px)',
                boxShadow: '0 2px 8px rgba(0,0,0,0.1)',
                display: 'flex',
                alignItems: 'center',
                gap: 0.5,
                border: `1.2px solid ${inStock ? '#86EFAC' : '#FECACA'}`
              }}
            >
              <Box
                sx={{
                  width: 6,
                  height: 6,
                  borderRadius: '50%',
                  bgcolor: inStock ? '#16A34A' : '#DC2626',
                  boxShadow: inStock ? '0 0 0 2px rgba(22,163,74,0.25)' : '0 0 0 2px rgba(220,38,38,0.25)'
                }}
              />
              <Typography
                sx={{
                  fontSize: '0.62rem',
                  fontWeight: 800,
                  letterSpacing: '0.04em',
                  color: inStock ? '#15803D' : '#B91C1C',
                  textTransform: 'uppercase'
                }}
              >
                {inStock ? 'In Stock' : 'Out of Stock'}
              </Typography>
            </Box>
          </Box>

          {/* Veg/Non-Veg icon + Subcategory Tag + Price Row */}
          <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 0.75, gap: 0.75 }}>
            <Stack direction="row" spacing={0.75} alignItems="center" sx={{ minWidth: 0, flex: 1 }}>
              {/* Standard FSSAI Veg / Non-Veg Indicator */}
              <Box
                sx={{
                  width: 16,
                  height: 16,
                  borderRadius: '4px',
                  border: `1.8px solid ${isVeg ? '#16A34A' : '#DC2626'}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  bgcolor: '#FFFFFF',
                  flexShrink: 0
                }}
              >
                <Box
                  sx={{
                    width: 6,
                    height: 6,
                    borderRadius: isVeg ? '50%' : '1px',
                    bgcolor: isVeg ? '#16A34A' : '#DC2626'
                  }}
                />
              </Box>

              {/* Subcategory / Tag Pill */}
              {item.subCategory && (
                <Box
                  sx={{
                    px: 0.85,
                    py: 0.25,
                    borderRadius: '8px',
                    bgcolor: '#FFF7ED',
                    border: '1px solid #FFEDD5',
                    color: '#C2410C',
                    fontSize: '0.66rem',
                    fontWeight: 800,
                    maxWidth: 110,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap'
                  }}
                >
                  {item.subCategory}
                </Box>
              )}
            </Stack>

            {/* Price */}
            <Typography
              sx={{
                fontWeight: 900,
                fontSize: '1.1rem',
                color: inStock ? '#0F172A' : '#64748B',
                letterSpacing: '-0.02em',
                whiteSpace: 'nowrap'
              }}
            >
              ₹{item.price}
            </Typography>
          </Stack>

          {/* Dish Title */}
          <Typography
            className="menu-item-title"
            sx={{
              fontWeight: 800,
              fontSize: '0.92rem',
              color: inStock ? '#0F172A' : '#64748B',
              lineHeight: 1.25,
              mb: 0.5,
              transition: 'color 0.2s ease',
              display: '-webkit-box',
              WebkitLineClamp: 1,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden',
              textOverflow: 'ellipsis'
            }}
          >
            {item.name}
          </Typography>
          {comboEnabled && item.isCombo && (
            <Chip label="Combo" size="small" sx={{ height: 18, fontSize: 10, fontWeight: 800, bgcolor: '#FFEDD5', color: '#C2410C' }} />
          )}

          {/* Category Pill Tag & Prep Time */}
          <Stack direction="row" spacing={0.6} alignItems="center" sx={{ mb: 1.25 }}>
            <Box
              sx={{
                px: 0.85,
                py: 0.25,
                borderRadius: '6px',
                bgcolor: '#F1F5F9',
                border: '1px solid #E2E8F0',
                color: '#334155',
                fontSize: '0.66rem',
                fontWeight: 700
              }}
            >
              {item.categoryLabel || item.category || 'General'}
            </Box>
            <Typography sx={{ fontSize: '0.65rem', color: '#CBD5E1' }}>•</Typography>
            <Stack direction="row" spacing={0.3} alignItems="center">
              <AccessTimeRoundedIcon sx={{ fontSize: 12, color: '#94A3B8' }} />
              <Typography sx={{ fontSize: '0.68rem', color: '#64748B', fontWeight: 600 }}>
                {item.prepTime || '12 mins'}
              </Typography>
            </Stack>
          </Stack>
        </Box>

        {/* Bottom Controls: Switch & Actions */}
        <Stack
          direction="row"
          justifyContent="space-between"
          alignItems="center"
          sx={{ pt: 1.1, borderTop: '1px solid #F1ECE8' }}
        >
          <Stack direction="row" alignItems="center" spacing={0.75}>
            <Switch
              checked={inStock}
              onChange={() => onToggleStock(item.id)}
              sx={{
                width: 32,
                height: 18,
                padding: 0,
                '& .MuiSwitch-switchBase': {
                  padding: 0,
                  margin: '2px',
                  transitionDuration: '250ms',
                  '&.Mui-checked': {
                    transform: 'translateX(14px)',
                    color: '#fff',
                    '& + .MuiSwitch-track': {
                      backgroundColor: '#16A34A',
                      opacity: 1,
                      border: 0
                    }
                  }
                },
                '& .MuiSwitch-thumb': {
                  boxSizing: 'border-box',
                  width: 14,
                  height: 14
                },
                '& .MuiSwitch-track': {
                  borderRadius: 18 / 2,
                  backgroundColor: '#CBD5E1',
                  opacity: 1
                }
              }}
            />
            <Typography sx={{ fontSize: '0.72rem', fontWeight: 700, color: inStock ? '#0F172A' : '#94A3B8' }}>
              Active
            </Typography>
          </Stack>

          {/* Action Buttons: View, Edit, Delete */}
          <Stack direction="row" spacing={0.5}>
            {item.description && (
              <Tooltip title="View Recipe & Notes" arrow placement="top">
                <IconButton
                  size="small"
                  onClick={() => onView(item)}
                  sx={{
                    width: 28,
                    height: 28,
                    borderRadius: '8px',
                    bgcolor: '#EFF6FF',
                    border: '1px solid #BFDBFE',
                    color: '#2563EB',
                    transition: 'all 0.15s',
                    '&:hover': { bgcolor: '#DBEAFE', transform: 'scale(1.08)' }
                  }}
                >
                  <VisibilityRoundedIcon sx={{ fontSize: 14 }} />
                </IconButton>
              </Tooltip>
            )}
            <Tooltip title="Edit Item" arrow placement="top">
              <IconButton
                size="small"
                onClick={() => onEdit(item)}
                sx={{
                  width: 28,
                  height: 28,
                  borderRadius: '8px',
                  bgcolor: '#FFFBEB',
                  border: '1px solid #FDE68A',
                  color: '#D97706',
                  transition: 'all 0.15s',
                  '&:hover': { bgcolor: '#FEF3C7', transform: 'scale(1.08)' }
                }}
              >
                <EditRoundedIcon sx={{ fontSize: 14 }} />
              </IconButton>
            </Tooltip>
            <Tooltip title="Delete Item" arrow placement="top">
              <IconButton
                size="small"
                onClick={() => onDelete(item)}
                sx={{
                  width: 28,
                  height: 28,
                  borderRadius: '8px',
                  bgcolor: '#FEF2F2',
                  border: '1px solid #FECACA',
                  color: '#DC2626',
                  transition: 'all 0.15s',
                  '&:hover': { bgcolor: '#FEE2E2', transform: 'scale(1.08)' }
                }}
              >
                <DeleteOutlineRoundedIcon sx={{ fontSize: 14 }} />
              </IconButton>
            </Tooltip>
          </Stack>
        </Stack>
      </Box>
    </Grid>
  );
});

export default function Menu() {
  const dispatch = useDispatch();
  const { menuMaster } = useGetMenuMaster();
  const isSidebarOpen = menuMaster?.isDashboardDrawerOpened;
  const { user, modules, printConfig } = useAuth();
  // Bar Inventory — the "Bar Item" toggle of the new item form.
  const barInventoryAllowed = !!modules?.includes('bar-inventory') && hasPermission(user, 'bar-inventory');
  const isSweetShop = modules?.includes('sweet-shop');
  // Item UOM (2026-08-19) — extends the sweet-shop-only "sell by GM/KG" UOM engine to
  // restaurant/bar items too (e.g. 30 ML / 60 ML pegs), same schema/pricing/print paths, gated by
  // a dedicated tenant toggle so it doesn't turn on for every restaurant tenant automatically.
  const uomFeatureEnabled = isSweetShop || !!printConfig?.itemUomEnabled;
  const rateOptionsEnabled = !!printConfig?.rateOptionsEnabled;
  const kotShortNameEnabled = !!printConfig?.kotShortNameEnabled;
  const comboEnabled = !!printConfig?.comboEnabled;
  // Section-wise Bill (2026-11-28) — the Bill Sections button shows only when this switch is on.
  const sectionBillEnabled = !!printConfig?.sectionBillEnabled;
  const [billSectionsOpen, setBillSectionsOpen] = useState(false);
  // Menu Excel Import: the button shows only when this company switch is on.
  const excelImportEnabled = !!printConfig?.menuExcelImportEnabled;
  const [excelImportOpen, setExcelImportOpen] = useState(false);
  // null: closed. { startWith }: open, on the list or on one combo.
  const [comboDialog, setComboDialog] = useState(null);
  const itemCodeEnabled = !!printConfig?.itemCodeEnabled;
  // Bar Module (2026-11-23) — gates the "Liquor Item" toggle below; Bar Stock Report/Excise Report
  // read this flag off whichever Menu Items are tagged, not Stock Item Master.
  const barModuleEnabled = !!modules?.includes('bar-module');
  // Independent per-tenant switch (Super Admin's Portion Control toggle, brain.md §137) — same
  // one that gates the "Master" sidebar menu (Company/Stock Item/Location masters).
  const portionControlEnabled = !!modules?.includes('portion-control');
  const { menuItems, printStations, rateCategories, stockGroups, ingredientRates, stockItems, loading, mutating } = useSelector((state) => state.restaurant);
  const liquorStockItems = useMemo(() => (stockItems || []).filter((s) => s.isLiquor), [stockItems]);
  const imageInputRef = useRef(null);
  const editImageInputRef = useRef(null);

  const [openAddDialog, setOpenAddDialog] = useState(false);
  const [menuForm, setMenuForm] = useState(getInitialFormState);
  const [activeFilter, setActiveFilter] = useState('all');
  const [activeCategoryFilter, setActiveCategoryFilter] = useState('all');
  const [activeSubCategoryFilter, setActiveSubCategoryFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [editForm, setEditForm] = useState(getInitialFormState);
  const [viewTarget, setViewTarget] = useState(null);
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

  // ── Rate Categories dialog (named pricing tiers — Student/Staff/etc.) ──────
  const [rateCategoriesDialogOpen, setRateCategoriesDialogOpen] = useState(false);
  const [newRateCategoryName, setNewRateCategoryName] = useState('');
  const [editingRateCategoryId, setEditingRateCategoryId] = useState(null);
  const [editingRateCategoryName, setEditingRateCategoryName] = useState('');
  const [rateCategorySaving, setRateCategorySaving] = useState(false);

  // ── Stock Groups dialog (HSN + effective-dated GST/VAT %, e.g. "Beverage") ─
  const [stockGroupsDialogOpen, setStockGroupsDialogOpen] = useState(false);
  const [newStockGroup, setNewStockGroup] = useState({ name: '', hsn: '', taxType: 'GST', rate: '', effectiveFrom: '' });
  const [editingStockGroupId, setEditingStockGroupId] = useState(null);
  const [editingStockGroupForm, setEditingStockGroupForm] = useState({ name: '', hsn: '', taxType: 'GST', rate: '', effectiveFrom: '' });
  const [newRateForGroupId, setNewRateForGroupId] = useState(null);
  const [newRateForGroup, setNewRateForGroup] = useState({ rate: '', effectiveFrom: '' });
  const [stockGroupSaving, setStockGroupSaving] = useState(false);
  // Rate History expand/collapse per group (agent.md: past rate + effective-from date was stored
  // on rateHistory already but had no UI to view it — only "N% (current)" ever showed).
  const [expandedRateHistoryId, setExpandedRateHistoryId] = useState(null);
  // "Load from Categories" — bulk-creates Stock Groups (name only, no rate yet) from the menu's
  // own existing category labels (e.g. "Bakery", "bar", "beverage" chips) instead of retyping
  // them. Deliberately does NOT auto-assign any item to the new group (user's own instruction,
  // 2026-11-04) — each item is still assigned individually via the item Edit dialog.
  const [loadCategoriesDialogOpen, setLoadCategoriesDialogOpen] = useState(false);
  const [selectedCategoriesToLoad, setSelectedCategoriesToLoad] = useState([]);
  const [loadingCategories, setLoadingCategories] = useState(false);

  useEffect(() => {
    dispatch(fetchRestaurantData());
    if (portionControlEnabled) dispatch(fetchIngredientRatesData());
    // Stock Item Master list — only needed to populate the per-rate-option stock-link picker
    // below (Bar Module, 2026-11-23); skip the extra fetch entirely for every other tenant.
    if (barModuleEnabled) dispatch(fetchStockItemsData());
  }, [dispatch, portionControlEnabled, barModuleEnabled]);

  const barLink = useBarMenuLink({ menuName: menuForm.name, withRates: rateOptionsEnabled, rateCategories });
  const barOn = barInventoryAllowed && barLink.on;

  // Turning the switch on also fills what a bar item always has. The category must be a "bar" one:
  // the bill taxes it as a bar item.
  const handleBarToggle = (on) => {
    if (!on) {
      const rateOptions = barLink.turnOff();
      setMenuForm((prev) => ({ ...prev, rateOptions }));
      return;
    }
    barLink.turnOn(menuForm.rateOptions);
    setMenuForm((prev) => ({
      ...prev,
      categoryLabel: /bar/i.test(prev.categoryLabel) ? prev.categoryLabel : 'bar',
      subCategory: prev.subCategory.trim() ? prev.subCategory : 'Liquor',
      prepTime: prev.prepTime.trim() ? prev.prepTime : '1',
      // A bar item is always a liquor item (2026-11-29, user request) — forced on here and kept
      // undoable only by turning Bar Item back off (the Liquor switch itself is disabled while on).
      isLiquor: true
    }));
  };

  // Picking a bottle fills the item name, unless someone typed a different name.
  const fillName = (setForm, bar) => (picked) =>
    setForm((prev) => {
      const name = prev.name.trim();
      const auto = !name || bar.barItems.some((item) => item.name.toLowerCase() === name.toLowerCase());
      return auto ? { ...prev, name: picked.name } : prev;
    });

  // The same switch in the Edit dialog.
  const editBar = useBarMenuLink({ menuName: editForm.name, withRates: rateOptionsEnabled, rateCategories });
  const editBarOn = barInventoryAllowed && editBar.on;
  // The item whose bar links the Edit dialog is waiting for.
  const editLinksForRef = useRef('');
  const handleEditBarToggle = (on) => {
    if (!on) {
      const rateOptions = editBar.turnOff();
      setEditForm((prev) => ({ ...prev, rateOptions }));
      return;
    }
    editBar.turnOn(editForm.rateOptions);
    setEditForm((prev) => ({
      ...prev,
      categoryLabel: /bar/i.test(prev.categoryLabel) ? prev.categoryLabel : 'bar',
      // A bar item is always a liquor item (2026-11-29, user request) — same rule as the Add dialog.
      isLiquor: true
    }));
  };

  // Catches the OTHER way editBarOn becomes true: handleOpenEditDialog's async fetchBarLinks/
  // editBar.load() resolving `on: true` because the item already had bar links saved from before
  // this rule existed — that path never goes through handleEditBarToggle above, so an existing bar
  // item whose isLiquor was left false would otherwise stay that way forever.
  useEffect(() => {
    if (editBarOn && !editForm.isLiquor) setEditForm((prev) => ({ ...prev, isLiquor: true }));
  }, [editBarOn, editForm.isLiquor]);

  // With Bar Sub Category on, a Bar Item takes Selling Price and Prep Time on its own, so both are
  // locked as soon as Bar Item is on. The price comes from the first bar rate. Without Rate Options
  // there is no bar rate to take it from, so the price stays open.
  const barFieldsLocked = !!printConfig?.barSubCategoryEnabled;
  const lockPrice = barFieldsLocked && barOn && rateOptionsEnabled;
  const lockPrepTime = barFieldsLocked && barOn;
  const lockEditPrice = barFieldsLocked && editBarOn && editBar.ready && rateOptionsEnabled;
  const lockEditPrepTime = barFieldsLocked && editBarOn;

  useEffect(() => {
    if (lockPrice && barLink.firstPrice && menuForm.price !== barLink.firstPrice) setMenuForm((prev) => ({ ...prev, price: barLink.firstPrice }));
  }, [lockPrice, menuForm.price, barLink.firstPrice]);
  useEffect(() => {
    if (lockPrepTime && !menuForm.prepTime.trim()) setMenuForm((prev) => ({ ...prev, prepTime: '1' }));
  }, [lockPrepTime, menuForm.prepTime]);
  useEffect(() => {
    if (lockEditPrice && editBar.firstPrice && editForm.price !== editBar.firstPrice) setEditForm((prev) => ({ ...prev, price: editBar.firstPrice }));
  }, [lockEditPrice, editForm.price, editBar.firstPrice]);
  useEffect(() => {
    if (lockEditPrepTime && !String(editForm.prepTime).trim()) setEditForm((prev) => ({ ...prev, prepTime: '1' }));
  }, [lockEditPrepTime, editForm.prepTime]);

  // The selling price follows the first bar rate until someone types another price.
  const autoPriceRef = useRef('');
  useEffect(() => {
    if (!barOn || !barLink.firstPrice) return;
    const previous = autoPriceRef.current;
    autoPriceRef.current = barLink.firstPrice;
    setMenuForm((prev) => (prev.price === '' || prev.price === previous ? { ...prev, price: barLink.firstPrice } : prev));
  }, [barOn, barLink.firstPrice]);

  // ── Add dialog ────────────────────────────────────────────────────────────
  const handleOpenAddDialog = () => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    setMenuForm(getInitialFormState());
    barLink.reset();
    autoPriceRef.current = '';
    setOpenAddDialog(true);
  };

  const handleCloseAddDialog = () => setOpenAddDialog(false);
  const handleFormChange = (field) => (event) => setMenuForm((prev) => ({ ...prev, [field]: event.target.value }));
  const handlePortionControlChange = (portionControl) => setMenuForm((prev) => ({ ...prev, portionControl }));

  const handleImageUpload = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const uploaded = await dispatch(uploadRestaurantMenuImage(file)).unwrap();
      setMenuForm((prev) => ({ ...prev, image: uploaded.url, imageAssetId: uploaded.id }));
    } catch {
      setMenuForm((prev) => ({ ...prev, image: '', imageAssetId: '' }));
    } finally {
      event.target.value = '';
    }
  };

  const handleOpenImagePicker = () => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    imageInputRef.current?.click();
  };

  const handleRemoveImage = () => setMenuForm((prev) => ({ ...prev, image: '', imageAssetId: '' }));

  const handleAddMenuItem = async () => {
    const name = menuForm.name.trim();
    const categoryLabel = menuForm.categoryLabel.trim();
    const subCategory = menuForm.subCategory.trim();
    const price = Number(menuForm.price);
    const prepTime = menuForm.prepTime.trim();
    if (!name || !categoryLabel || !subCategory || Number.isNaN(price) || price <= 0 || !prepTime) return;
    const useBar = barOn;
    const barProblem = useBar ? barLink.problem() || (/bar/i.test(categoryLabel) ? '' : 'Bar Item: Main Category must be "bar"') : '';
    if (barProblem) {
      setSnackbar({ open: true, message: barProblem, severity: 'error' });
      return;
    }
    try {
      const barRates = useBar ? await barLink.prepare() : [];
      const created = await dispatch(
        createRestaurantMenuItem({
          name,
          shortName: menuForm.shortName.trim(),
          itemCode: menuForm.itemCode.trim(),
          isLiquor: menuForm.isLiquor,
          category: slugify(categoryLabel),
          categoryLabel,
          subCategory,
          description: menuForm.description.trim(),
          dietaryType: menuForm.dietaryType,
          price,
          prepTime,
          hsn: menuForm.hsn.trim(),
          stockGroup: menuForm.stockGroup || null,
          kotStation: menuForm.kotStation || null,
          ...(printConfig?.qrOrderingEnabled ? { addOnItems: menuForm.addOnItems, qrModifiers: menuForm.qrModifiers } : {}),
          // With the Bar Item switch on, the bar lines are the rate options.
          rateOptions: (useBar && rateOptionsEnabled ? barRates : menuForm.rateOptions)
            .filter((r) => r.category && r.price !== '')
            .map((r) => ({ category: r.category, price: Number(r.price) })),
          portionControl: serializePortionControlForSubmit(menuForm.portionControl),
          ...(uomFeatureEnabled && menuForm.uom
            ? {
                uom: menuForm.uom.trim(),
                allowDecimalQty: menuForm.allowDecimalQty,
                uomConversions: menuForm.uomConversions
                  .map((c) => ({ label: c.label.trim(), factor: +(1 / parseFloat(c.unitsPerBase)) }))
                  .filter((c) => c.label && isFinite(c.factor) && c.factor > 0)
              }
            : {}),
          imageAssetIds: menuForm.imageAssetId ? [menuForm.imageAssetId] : [],
          status: 'available'
        })
      ).unwrap();
      setActiveFilter(menuForm.dietaryType);
      handleCloseAddDialog();
      if (useBar) {
        try {
          await barLink.save(created.id, barRates);
        } catch (error) {
          setSnackbar({
            open: true,
            message: `"${name}" is on the menu, but the bar link failed: ${error?.message || 'unknown error'}. Edit the item to link it again.`,
            severity: 'error'
          });
          return;
        }
      }
      setSnackbar({ open: true, message: `"${name}" added to menu${useBar ? ' and linked to bar stock' : ''}`, severity: 'success' });
    } catch (error) {
      setSnackbar({ open: true, message: error?.message || 'Failed to save menu item', severity: 'error' });
    }
  };

  // ── Edit dialog ───────────────────────────────────────────────────────────
  const handleOpenEditDialog = (item) => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    if (comboEnabled && item.isCombo) {
      setComboDialog({ startWith: item });
      return;
    }
    setEditTarget(item);
    const itemId = String(item.id || item._id);
    editLinksForRef.current = itemId;
    if (barInventoryAllowed) {
      editBar.startLoad();
      const rateOptions = (item.rateOptions || []).map((r) => ({ category: r.category?._id || r.category || '', price: String(r.price ?? '') }));
      fetchBarLinks()
        .then((links) => {
          // Another item may have been opened since.
          if (editLinksForRef.current === itemId) editBar.load(rateOptions, links.filter((link) => String(link.menuItem) === itemId));
        })
        .catch(() => {
          if (editLinksForRef.current !== itemId) return;
          editBar.reset();
          setSnackbar({ open: true, message: 'Could not load the bar stock links', severity: 'error' });
        });
    } else {
      editBar.reset();
    }
    setEditForm({
      name: item.name || '',
      shortName: item.shortName || '',
      itemCode: item.itemCode || '',
      isLiquor: !!item.isLiquor,
      description: item.description || '',
      dietaryType: item.dietaryType || 'veg',
      categoryLabel: item.categoryLabel || '',
      subCategory: item.subCategory || '',
      price: String(item.price || ''),
      prepTime: item.prepTime || item.prepTimeLabel || '',
      hsn: item.hsn || '',
      stockGroup: item.stockGroup?._id || item.stockGroup || '',
      addOnItems: (item.addOnItems || []).map(String),
      qrModifiers: item.qrModifiers || [],
      kotStation: item.kotStation?._id || item.kotStation || '',
      rateOptions: (item.rateOptions || []).map((r) => ({
        category: r.category?._id || r.category || '',
        price: r.price !== undefined && r.price !== null ? String(r.price) : '',
        stockItem: r.stockItem?._id || r.stockItem || '',
        consumeQty: r.consumeQty ? String(r.consumeQty) : ''
      })),
      uom: item.uom || '',
      allowDecimalQty: item.allowDecimalQty || false,
      uomConversions: (item.uomConversions || []).map((c) => ({
        label: c.label,
        unitsPerBase: c.factor > 0 ? String(parseFloat((1 / c.factor).toPrecision(8))) : ''
      })),
      image: item.image || '',
      imageAssetId: '',
      imageChanged: false,
      portionControl: {
        enabled: Boolean(item.portionControl?.enabled),
        recipeCode: item.portionControl?.recipeCode || '',
        servingSizeGm: item.portionControl?.servingSizeGm ? String(item.portionControl.servingSizeGm) : '',
        yieldPercent: item.portionControl?.yieldPercent ? String(item.portionControl.yieldPercent) : '',
        applicableFor: item.portionControl?.applicableFor || [],
        ingredients: (item.portionControl?.ingredients || []).map((ing) => ({
          _key: `existing-${Math.random().toString(36).slice(2)}`,
          name: ing.name || '',
          unit: ing.unit || '',
          netQty: ing.netQty || ing.netQty === 0 ? String(ing.netQty) : '',
          wastagePercent: ing.wastagePercent || ing.wastagePercent === 0 ? String(ing.wastagePercent) : '',
          purchaseRate: ing.purchaseRate || ing.purchaseRate === 0 ? String(ing.purchaseRate) : ''
        }))
      }
    });
  };

  const handleCloseEditDialog = () => {
    editLinksForRef.current = '';
    setEditTarget(null);
  };
  const handleEditFormChange = (field) => (event) => setEditForm((prev) => ({ ...prev, [field]: event.target.value }));
  const handleEditPortionControlChange = (portionControl) => setEditForm((prev) => ({ ...prev, portionControl }));

  const handleEditImageUpload = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const uploaded = await dispatch(uploadRestaurantMenuImage(file)).unwrap();
      setEditForm((prev) => ({ ...prev, image: uploaded.url, imageAssetId: uploaded.id, imageChanged: true }));
    } catch {
      // keep existing image
    } finally {
      event.target.value = '';
    }
  };

  const handleOpenEditImagePicker = () => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    editImageInputRef.current?.click();
  };

  const handleRemoveEditImage = () => setEditForm((prev) => ({ ...prev, image: '', imageAssetId: '', imageChanged: true }));

  const handleUpdateMenuItem = async () => {
    const name = editForm.name.trim();
    const categoryLabel = editForm.categoryLabel.trim();
    const subCategory = editForm.subCategory.trim();
    const price = Number(editForm.price);
    const prepTime = editForm.prepTime.trim();
    if (!name || !categoryLabel || !subCategory || Number.isNaN(price) || price <= 0 || !prepTime) return;
    if (barInventoryAllowed && !editBar.ready) {
      setSnackbar({ open: true, message: 'Bar stock links are still loading. Try again in a moment.', severity: 'warning' });
      return;
    }
    const barProblem = editBarOn ? editBar.problem() || (/bar/i.test(categoryLabel) ? '' : 'Bar Item: Main Category must be "bar"') : '';
    if (barProblem) {
      setSnackbar({ open: true, message: barProblem, severity: 'error' });
      return;
    }
    let barRates = [];
    try {
      barRates = editBarOn ? await editBar.prepare() : [];
    } catch (error) {
      setSnackbar({ open: true, message: error?.message || 'Could not save the rate names', severity: 'error' });
      return;
    }

    const payload = {
      name,
      shortName: editForm.shortName.trim(),
      itemCode: editForm.itemCode.trim(),
      isLiquor: editForm.isLiquor,
      category: slugify(categoryLabel),
      categoryLabel,
      subCategory,
      description: editForm.description.trim(),
      dietaryType: editForm.dietaryType,
      price,
      prepTime,
      hsn: editForm.hsn.trim(),
      stockGroup: editForm.stockGroup || null,
      kotStation: editForm.kotStation || null,
      ...(printConfig?.qrOrderingEnabled ? { addOnItems: editForm.addOnItems, qrModifiers: editForm.qrModifiers } : {}),
      rateOptions: (editBarOn && rateOptionsEnabled ? barRates : editForm.rateOptions)
        .filter((r) => r.category && r.price !== '')
        .map((r) => ({ category: r.category, price: Number(r.price) })),
      portionControl: serializePortionControlForSubmit(editForm.portionControl),
      ...(uomFeatureEnabled
        ? {
            uom: editForm.uom.trim(),
            allowDecimalQty: editForm.allowDecimalQty,
            uomConversions: editForm.uomConversions
              .map((c) => ({ label: c.label.trim(), factor: +(1 / parseFloat(c.unitsPerBase)) }))
              .filter((c) => c.label && isFinite(c.factor) && c.factor > 0)
          }
        : {})
    };
    if (editForm.imageChanged) {
      payload.imageAssetIds = editForm.imageAssetId ? [editForm.imageAssetId] : [];
    }

    try {
      await dispatch(updateRestaurantMenuItem({ id: editTarget.id, payload })).unwrap();
      setEditTarget(null);
      if (editBarOn || editBar.existing.length) {
        try {
          await editBar.save(editTarget.id, barRates);
        } catch (error) {
          setSnackbar({ open: true, message: `"${name}" was updated, but the bar link failed: ${error?.message || 'unknown error'}`, severity: 'error' });
          return;
        }
      }
      setSnackbar({ open: true, message: `"${name}" updated successfully`, severity: 'success' });
    } catch (error) {
      setSnackbar({ open: true, message: error?.message || 'Failed to update menu item', severity: 'error' });
    }
  };

  // ── Rate Categories dialog ───────────────────────────────────────────────
  const handleOpenRateCategoriesDialog = () => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    setNewRateCategoryName('');
    setEditingRateCategoryId(null);
    setRateCategoriesDialogOpen(true);
  };
  const handleCloseRateCategoriesDialog = () => setRateCategoriesDialogOpen(false);

  const handleAddRateCategory = async () => {
    const name = newRateCategoryName.trim();
    if (!name) return;
    setRateCategorySaving(true);
    try {
      await dispatch(createRestaurantRateCategory({ name })).unwrap();
      setNewRateCategoryName('');
      setSnackbar({ open: true, message: `"${name}" rate category added`, severity: 'success' });
    } catch (error) {
      setSnackbar({ open: true, message: error?.message || 'Failed to add rate category', severity: 'error' });
    } finally {
      setRateCategorySaving(false);
    }
  };

  const handleStartEditRateCategory = (category) => {
    setEditingRateCategoryId(category.id || category._id);
    setEditingRateCategoryName(category.name || '');
  };
  const handleCancelEditRateCategory = () => setEditingRateCategoryId(null);

  const handleSaveEditRateCategory = async () => {
    const name = editingRateCategoryName.trim();
    if (!name) return;
    setRateCategorySaving(true);
    try {
      await dispatch(updateRestaurantRateCategory({ id: editingRateCategoryId, payload: { name } })).unwrap();
      setEditingRateCategoryId(null);
      setSnackbar({ open: true, message: 'Rate category updated', severity: 'success' });
    } catch (error) {
      setSnackbar({ open: true, message: error?.message || 'Failed to update rate category', severity: 'error' });
    } finally {
      setRateCategorySaving(false);
    }
  };

  const handleDeleteRateCategory = async (category) => {
    try {
      await dispatch(deleteRestaurantRateCategory(category.id || category._id)).unwrap();
      setSnackbar({ open: true, message: `"${category.name}" rate category removed`, severity: 'success' });
    } catch (error) {
      setSnackbar({ open: true, message: error?.message || 'Failed to remove rate category', severity: 'error' });
    }
  };

  // ── Stock Groups dialog ──────────────────────────────────────────────────
  const handleOpenStockGroupsDialog = () => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    setNewStockGroup({ name: '', hsn: '', taxType: 'GST', rate: '', effectiveFrom: new Date().toISOString().slice(0, 10) });
    setEditingStockGroupId(null);
    setNewRateForGroupId(null);
    setStockGroupsDialogOpen(true);
  };
  const handleCloseStockGroupsDialog = () => setStockGroupsDialogOpen(false);

  const handleAddStockGroup = async () => {
    const name = newStockGroup.name.trim();
    const rate = Number(newStockGroup.rate);
    if (!name || !newStockGroup.effectiveFrom || Number.isNaN(rate) || rate < 0 || rate > 100) return;
    setStockGroupSaving(true);
    try {
      await dispatch(
        createRestaurantStockGroup({
          name,
          hsn: newStockGroup.hsn.trim(),
          taxType: newStockGroup.taxType,
          rateHistory: [{ rate, effectiveFrom: newStockGroup.effectiveFrom }]
        })
      ).unwrap();
      setNewStockGroup({ name: '', hsn: '', taxType: 'GST', rate: '', effectiveFrom: new Date().toISOString().slice(0, 10) });
      setSnackbar({ open: true, message: `"${name}" stock group added`, severity: 'success' });
    } catch (error) {
      setSnackbar({ open: true, message: error?.message || 'Failed to add stock group', severity: 'error' });
    } finally {
      setStockGroupSaving(false);
    }
  };

  const handleStartEditStockGroup = (group) => {
    setEditingStockGroupId(group.id || group._id);
    // Rate/effectiveFrom start BLANK, not pre-filled with the current rate — leaving them blank
    // and saving only changes name/HSN/type (no new rateHistory entry). Typing a rate here adds a
    // NEW dated entry on save, same as "New Rate" — this is just that same action folded into the
    // same Edit box instead of a separate one, since a freshly loaded-from-category group (no
    // rate yet) needs to set its FIRST rate right here, not via a separate step.
    setEditingStockGroupForm({ name: group.name || '', hsn: group.hsn || '', taxType: group.taxType || 'GST', rate: '', effectiveFrom: new Date().toISOString().slice(0, 10) });
    setNewRateForGroupId(null);
  };
  const handleCancelEditStockGroup = () => setEditingStockGroupId(null);

  const handleSaveEditStockGroup = async (group) => {
    const name = editingStockGroupForm.name.trim();
    if (!name) return;
    const rateTyped = editingStockGroupForm.rate !== '';
    const rate = Number(editingStockGroupForm.rate);
    if (rateTyped && (Number.isNaN(rate) || rate < 0 || rate > 100 || !editingStockGroupForm.effectiveFrom)) return;
    setStockGroupSaving(true);
    try {
      const payload = { name, hsn: editingStockGroupForm.hsn.trim(), taxType: editingStockGroupForm.taxType };
      // Only append a new rateHistory entry when a rate was actually typed — leaving it blank
      // means "just editing name/HSN/type", never silently touches the existing rate history.
      if (rateTyped) {
        payload.rateHistory = [...(group?.rateHistory || []), { rate, effectiveFrom: editingStockGroupForm.effectiveFrom }];
      }
      await dispatch(updateRestaurantStockGroup({ id: editingStockGroupId, payload })).unwrap();
      setEditingStockGroupId(null);
      setSnackbar({ open: true, message: rateTyped ? `Stock group updated, new rate ${rate}% effective ${editingStockGroupForm.effectiveFrom}` : 'Stock group updated', severity: 'success' });
    } catch (error) {
      setSnackbar({ open: true, message: error?.message || 'Failed to update stock group', severity: 'error' });
    } finally {
      setStockGroupSaving(false);
    }
  };

  const handleDeleteStockGroup = async (group) => {
    try {
      await dispatch(deleteRestaurantStockGroup(group.id || group._id)).unwrap();
      setSnackbar({ open: true, message: `"${group.name}" stock group removed`, severity: 'success' });
    } catch (error) {
      setSnackbar({ open: true, message: error?.message || 'Failed to remove stock group', severity: 'error' });
    }
  };

  // Appends a new rate, effective from the given date — never overwrites existing history, so a
  // bill dated before this new date keeps taxing at whatever rate was in force on ITS OWN date
  // (see server/utils/restaurantBillItems.js's resolveStockGroupRate).
  const handleStartNewRate = (group) => {
    setNewRateForGroupId(group.id || group._id);
    setNewRateForGroup({ rate: '', effectiveFrom: new Date().toISOString().slice(0, 10) });
    setEditingStockGroupId(null);
  };
  const handleCancelNewRate = () => setNewRateForGroupId(null);

  const handleSaveNewRate = async (group) => {
    const rate = Number(newRateForGroup.rate);
    if (!newRateForGroup.effectiveFrom || Number.isNaN(rate) || rate < 0 || rate > 100) return;
    setStockGroupSaving(true);
    try {
      const rateHistory = [...(group.rateHistory || []), { rate, effectiveFrom: newRateForGroup.effectiveFrom }];
      await dispatch(updateRestaurantStockGroup({ id: group.id || group._id, payload: { rateHistory } })).unwrap();
      setNewRateForGroupId(null);
      setSnackbar({ open: true, message: `New rate added, effective ${newRateForGroup.effectiveFrom}`, severity: 'success' });
    } catch (error) {
      setSnackbar({ open: true, message: error?.message || 'Failed to add new rate', severity: 'error' });
    } finally {
      setStockGroupSaving(false);
    }
  };

  // ── Load Stock Groups from existing menu categories ────────────────────────
  const availableCategoriesToLoad = useMemo(() => {
    const existingGroupNames = new Set((stockGroups || []).map((g) => String(g.name || '').trim().toLowerCase()));
    const seen = new Map(); // lowercase -> display label (first seen casing)
    (menuItems || []).forEach((item) => {
      const label = String(item.categoryLabel || '').trim();
      if (!label) return;
      const key = label.toLowerCase();
      if (existingGroupNames.has(key)) return;
      if (!seen.has(key)) seen.set(key, label);
    });
    return Array.from(seen.values()).sort((a, b) => a.localeCompare(b));
  }, [menuItems, stockGroups]);

  const handleOpenLoadCategoriesDialog = () => {
    setSelectedCategoriesToLoad([]);
    setLoadCategoriesDialogOpen(true);
  };
  const handleCloseLoadCategoriesDialog = () => setLoadCategoriesDialogOpen(false);

  const handleToggleCategoryToLoad = (label) => {
    setSelectedCategoriesToLoad((prev) => (prev.includes(label) ? prev.filter((l) => l !== label) : [...prev, label]));
  };

  const handleLoadSelectedCategories = async () => {
    if (!selectedCategoriesToLoad.length) return;
    setLoadingCategories(true);
    try {
      for (const label of selectedCategoriesToLoad) {
        // eslint-disable-next-line no-await-in-loop
        await dispatch(createRestaurantStockGroup({ name: label, hsn: '', taxType: 'GST', rateHistory: [] })).unwrap();
      }
      setSnackbar({ open: true, message: `${selectedCategoriesToLoad.length} stock group(s) created — add HSN/rate to each`, severity: 'success' });
      setLoadCategoriesDialogOpen(false);
    } catch (error) {
      setSnackbar({ open: true, message: error?.message || 'Failed to load categories', severity: 'error' });
    } finally {
      setLoadingCategories(false);
    }
  };

  // ── Delete ────────────────────────────────────────────────────────────────
  const handleDeleteMenuItem = async () => {
    if (!deleteTarget?.id) return;
    const itemName = deleteTarget.name;
    setDeleting(true);
    try {
      await dispatch(deleteRestaurantMenuItem(deleteTarget.id)).unwrap();
      setSnackbar({ open: true, message: `"${itemName}" removed from menu`, severity: 'success' });
    } catch (err) {
      setSnackbar({ open: true, message: err?.message || 'Failed to delete menu item', severity: 'error' });
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  };

  // ── Derived data ──────────────────────────────────────────────────────────
  const activeCount = menuItems.filter((item) => item.status !== 'out-of-stock').length;
  const outOfStockCount = menuItems.length - activeCount;

  const categorySummary = useMemo(() => {
    const dynamicCategories = menuItems.reduce((acc, item) => {
      if (!acc[item.category]) acc[item.category] = { id: item.category, label: item.categoryLabel };
      return acc;
    }, {});
    return Object.values(dynamicCategories);
  }, [menuItems]);

  const subCategorySummary = useMemo(() => {
    if (activeCategoryFilter === 'all') return [];
    const seen = new Map();
    menuItems
      .filter((item) => item.category === activeCategoryFilter)
      .forEach((item) => {
        if (item.subCategory && !seen.has(item.subCategory)) seen.set(item.subCategory, item.subCategory);
      });
    return Array.from(seen.keys()).sort();
  }, [activeCategoryFilter, menuItems]);

  const handleCategoryFilterChange = (categoryId) => {
    setActiveCategoryFilter(categoryId);
    setActiveSubCategoryFilter('all');
  };

  const filteredMenuItems = useMemo(
    () =>
      menuItems.filter((item) => {
        const q = searchQuery.trim().toLowerCase();
        const matchesFoodType = activeFilter === 'all' || item.dietaryType === activeFilter;
        const matchesCategory = activeCategoryFilter === 'all' || item.category === activeCategoryFilter;
        const matchesSubCategory = activeSubCategoryFilter === 'all' || item.subCategory === activeSubCategoryFilter;
        // Item Code is an exact-lookup code, not a fuzzy keyword — "1" must match only the item
        // coded "1", not every code that merely contains "1" (e.g. "10", "11", ...,"196").
        const matchesSearch =
          !q ||
          item.name.toLowerCase().includes(q) ||
          (item.categoryLabel || '').toLowerCase().includes(q) ||
          (item.subCategory || '').toLowerCase().includes(q) ||
          (item.itemCode || '').toLowerCase() === q;
        return matchesFoodType && matchesCategory && matchesSubCategory && matchesSearch;
      }),
    [activeCategoryFilter, activeFilter, activeSubCategoryFilter, menuItems, searchQuery]
  );

  const groupedMenu = useMemo(() => groupMenuItems(filteredMenuItems), [filteredMenuItems]);

  // Cards are drawn in batches so a large menu does not mount every card at once. Only a filter
  // change starts again from the first batch; saving or toggling an item keeps the loaded cards.
  const filterKey = JSON.stringify([activeFilter, activeCategoryFilter, activeSubCategoryFilter, searchQuery]);
  const [cardBatch, setCardBatch] = useState({ key: filterKey, limit: CARD_BATCH });
  if (cardBatch.key !== filterKey) setCardBatch({ key: filterKey, limit: CARD_BATCH });
  const cardLimit = cardBatch.key === filterKey ? cardBatch.limit : CARD_BATCH;
  const hasMoreCards = filteredMenuItems.length > cardLimit;
  const showMoreCards = () => setCardBatch((prev) => ({ ...prev, limit: prev.limit + CARD_BATCH }));

  // Observed again after each batch, so a tall screen keeps loading until the marker is off screen.
  const [moreCardsEl, setMoreCardsEl] = useState(null);
  useEffect(() => {
    if (!moreCardsEl || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        setCardBatch((prev) => ({ ...prev, limit: prev.limit + CARD_BATCH }));
      },
      { rootMargin: '400px' }
    );
    observer.observe(moreCardsEl);
    return () => observer.disconnect();
  }, [moreCardsEl, cardLimit]);

  // ── Category quick-select shared UI ──────────────────────────────────────
  const renderCategoryQuickSelect = (currentLabel, onSelect) => {
    if (!categorySummary.length) return null;
    return (
      <Grid size={12}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 0.75 }}>
          <Typography
            variant="caption"
            fontWeight={700}
            sx={{ color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px', fontSize: 10 }}
          >
            Quick Select
          </Typography>
          {currentLabel.trim() && categorySummary.some((c) => c.label.toLowerCase() === currentLabel.trim().toLowerCase()) && (
            <Typography variant="caption" sx={{ color: '#6366f1', fontWeight: 600, fontSize: 11 }}>
              ✓ {currentLabel}
            </Typography>
          )}
        </Stack>
        <Box
          sx={{
            px: 1.25,
            py: 1,
            borderRadius: 2.5,
            bgcolor: 'rgba(148,163,184,0.05)',
            border: '1px solid rgba(148,163,184,0.18)',
            maxHeight: 108,
            overflowY: 'auto',
            '&::-webkit-scrollbar': { width: 4 },
            '&::-webkit-scrollbar-track': { bgcolor: 'transparent' },
            '&::-webkit-scrollbar-thumb': { bgcolor: 'rgba(148,163,184,0.35)', borderRadius: 4 }
          }}
        >
          <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 0.75 }}>
            {categorySummary.map((category) => {
              const isSelected = currentLabel.trim().toLowerCase() === category.label.trim().toLowerCase();
              return (
                <Chip
                  key={category.id}
                  label={category.label}
                  size="small"
                  onClick={() => onSelect(isSelected ? '' : category.label)}
                  sx={{
                    height: 26,
                    fontSize: 12,
                    borderRadius: '8px',
                    fontWeight: isSelected ? 700 : 500,
                    border: `1.5px solid ${isSelected ? '#6366f1' : 'rgba(148,163,184,0.3)'}`,
                    bgcolor: isSelected ? 'rgba(99,102,241,0.1)' : '#fff',
                    color: isSelected ? '#6366f1' : '#475569',
                    cursor: 'pointer',
                    transition: 'all 0.15s',
                    '& .MuiChip-label': { px: 1.25 },
                    '&:hover': { borderColor: '#6366f1', color: '#6366f1', bgcolor: 'rgba(99,102,241,0.07)' }
                  }}
                />
              );
            })}
          </Stack>
        </Box>
      </Grid>
    );
  };

  // ── Stable card handlers ──────────────────────────────────────────────────
  // handleOpenEditDialog is recreated on every render; the ref lets the cards keep one handler.
  const editDialogRef = useRef(handleOpenEditDialog);
  useLayoutEffect(() => {
    editDialogRef.current = handleOpenEditDialog;
  });
  const openEditFromCard = useCallback((item) => editDialogRef.current(item), []);
  const toggleStockFromCard = useCallback((id) => dispatch(toggleRestaurantMenuStock(id)), [dispatch]);

  const isAddValid =
    menuForm.name.trim() &&
    menuForm.categoryLabel.trim() &&
    String(menuForm.price).trim() &&
    Number(menuForm.price) >= 0;
  const isEditValid =
    editForm.name.trim() &&
    editForm.categoryLabel.trim() &&
    String(editForm.price).trim() &&
    Number(editForm.price) >= 0;

  return (
    <Box sx={{ p: { xs: 2, md: 3.5 }, bgcolor: '#F8F9FA', minHeight: '100vh' }}>
      {/* Top Header Card */}
      <Box
        sx={{
          mb: 3,
          p: 2.5,
          borderRadius: '20px',
          border: '1.5px solid #F1ECE8',
          bgcolor: '#FFFFFF',
          boxShadow: '0 2px 10px rgba(0,0,0,0.02)'
        }}
      >
        {/* The title is the first row; the search and the buttons share the row under it. */}
        <Stack spacing={2}>
          {/* Title with Avatar & Badge */}
          <Stack direction="row" spacing={1.5} alignItems="center" sx={{ flexShrink: 0, maxWidth: '100%' }}>
            <Box
              sx={{
                width: { xs: 40, sm: 48 },
                height: { xs: 40, sm: 48 },
                borderRadius: '14px',
                bgcolor: '#DE5A3D',
                color: '#FFFFFF',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0
              }}
            >
              <RestaurantRoundedIcon sx={{ fontSize: { xs: 20, sm: 24 } }} />
            </Box>
            <Box sx={{ minWidth: 0, flex: 1 }}>
              <Stack direction="row" spacing={1} alignItems="center" sx={{ flexWrap: 'wrap', gap: 0.5 }}>
                <Typography
                  variant="h2"
                  sx={{
                    fontWeight: 900,
                    fontSize: { xs: '1.25rem', sm: '1.5rem', md: '1.65rem' },
                    color: '#0F172A',
                    letterSpacing: '-0.02em',
                    lineHeight: 1.1
                  }}
                >
                  Menu Items Catalog
                </Typography>
                <Box
                  sx={{
                    px: 1,
                    py: 0.25,
                    borderRadius: '20px',
                    bgcolor: '#F0FDF4',
                    color: '#16A34A',
                    border: '1px solid #BBF7D0',
                    fontSize: '0.68rem',
                    fontWeight: 800,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 0.5,
                    whiteSpace: 'nowrap'
                  }}
                >
                  <Box sx={{ width: 5, height: 5, borderRadius: '50%', bgcolor: '#16A34A' }} />
                  {activeCount} Active Live
                </Box>
              </Stack>
              <Typography sx={{ fontSize: '0.78rem', color: '#64748B', mt: 0.3, display: { xs: 'none', sm: 'block' } }}>
                {menuItems.length} items configured · Real-time POS menu matrix & station routing
              </Typography>
            </Box>
          </Stack>

          {/* Search bar & Action Buttons */}
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            alignItems={{ xs: 'stretch', sm: 'center' }}
            flexWrap={{ xs: 'nowrap', sm: 'wrap' }}
            useFlexGap
            spacing={1.25}
            // The search sits at the left and the buttons at the right.
            sx={{ width: '100%', minWidth: 0, justifyContent: 'space-between' }}
          >
            {/* Search bar */}
            <TextField
              size="small"
              placeholder="Quick search dish, category..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchRoundedIcon sx={{ fontSize: 18, color: '#94A3B8', ml: 0.5 }} />
                  </InputAdornment>
                ),
                endAdornment: searchQuery ? (
                  <InputAdornment position="end">
                    <IconButton size="small" onClick={() => setSearchQuery('')} edge="end">
                      <CloseRoundedIcon sx={{ fontSize: 16 }} />
                    </IconButton>
                  </InputAdornment>
                ) : null
              }}
              sx={{
                width: { xs: '100%', sm: 260, md: 320 },
                '& .MuiOutlinedInput-root': {
                  borderRadius: '24px',
                  bgcolor: '#F8FAFC',
                  fontSize: '0.825rem',
                  height: 38,
                  border: '1px solid #E2E8F0',
                  '& fieldset': { border: 'none' },
                  '&:hover': { bgcolor: '#F1F5F9' }
                }
              }}
            />

            {/* Action buttons */}
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 1,
                flexWrap: 'wrap',
                justifyContent: { xs: 'flex-start', sm: 'flex-end' },
                // Stays at the right even when it has to wrap under the search.
                ml: { sm: 'auto' },
                width: { xs: '100%', sm: 'auto' }
              }}
            >
              {comboEnabled && (
                <Button
                  variant="outlined"
                  startIcon={<RestaurantRoundedIcon sx={{ fontSize: 16 }} />}
                  onClick={() => setComboDialog({ startWith: null })}
                  sx={{
                    borderRadius: '24px',
                    borderColor: '#FDBA74',
                    color: '#C2410C',
                    fontWeight: 800,
                    fontSize: '0.78rem',
                    textTransform: 'none',
                    height: 38,
                    px: 1.5,
                    bgcolor: '#FFF7ED',
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                    '&:hover': { bgcolor: '#FFEDD5', borderColor: '#FB923C' }
                  }}
                >
                  Combos
                </Button>
              )}

              {rateOptionsEnabled && (
                <Button
                  variant="outlined"
                  startIcon={<PriceChangeRoundedIcon sx={{ fontSize: 16 }} />}
                  onClick={handleOpenRateCategoriesDialog}
                  sx={{
                    borderRadius: '24px',
                    borderColor: '#E2E8F0',
                    color: '#0F172A',
                    fontWeight: 700,
                    fontSize: '0.78rem',
                    textTransform: 'none',
                    height: 38,
                    px: 1.5,
                    bgcolor: '#FFFFFF',
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                    '&:hover': { bgcolor: '#F8FAFC', borderColor: '#CBD5E1' }
                  }}
                >
                  Rates
                </Button>
              )}

              <Button
                variant="outlined"
                startIcon={<PriceChangeRoundedIcon sx={{ fontSize: 16 }} />}
                onClick={handleOpenStockGroupsDialog}
                sx={{
                  borderRadius: '24px',
                  borderColor: '#E2E8F0',
                  color: '#0F172A',
                  fontWeight: 700,
                  fontSize: '0.78rem',
                  textTransform: 'none',
                  height: 38,
                  px: 1.5,
                  bgcolor: '#FFFFFF',
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                  '&:hover': { bgcolor: '#F8FAFC', borderColor: '#CBD5E1' }
                }}
              >
                Stock Groups
              </Button>

              {sectionBillEnabled && (
                <Button
                  variant="outlined"
                  startIcon={<ReceiptLongRoundedIcon sx={{ fontSize: 16 }} />}
                  onClick={() => setBillSectionsOpen(true)}
                  sx={{
                    borderRadius: '24px',
                    borderColor: '#E2E8F0',
                    color: '#0F172A',
                    fontWeight: 700,
                    fontSize: '0.78rem',
                    textTransform: 'none',
                    height: 38,
                    px: 1.5,
                    bgcolor: '#FFFFFF',
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                    '&:hover': { bgcolor: '#F8FAFC', borderColor: '#CBD5E1' }
                  }}
                >
                  Bill Sections
                </Button>
              )}

              {excelImportEnabled && (
                <Button
                  variant="outlined"
                  startIcon={<UploadFileRoundedIcon sx={{ fontSize: 16 }} />}
                  onClick={() => setExcelImportOpen(true)}
                  sx={{
                    borderRadius: '24px',
                    borderColor: '#E2E8F0',
                    color: '#0F172A',
                    fontWeight: 700,
                    fontSize: '0.78rem',
                    textTransform: 'none',
                    height: 38,
                    px: 1.5,
                    bgcolor: '#FFFFFF',
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                    '&:hover': { bgcolor: '#F8FAFC', borderColor: '#CBD5E1' }
                  }}
                >
                  Import Excel
                </Button>
              )}

              <Button
                variant="contained"
                startIcon={<AddRoundedIcon sx={{ fontSize: 16 }} />}
                onClick={handleOpenAddDialog}
                sx={{
                  borderRadius: '24px',
                  bgcolor: '#DE5A3D',
                  color: '#FFFFFF',
                  fontWeight: 800,
                  fontSize: '0.8rem',
                  textTransform: 'none',
                  height: 38,
                  px: 2,
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                  boxShadow: '0 4px 12px rgba(222,90,61,0.25)',
                  '&:hover': { bgcolor: '#C5472B' }
                }}
              >
                New Item
              </Button>
            </Box>
          </Stack>
        </Stack>

        {/* ── Filter Pill Bar (Terracotta / Orange Theme) ── */}
        <Box
          sx={{
            mt: 2,
            p: { xs: 0.75, sm: 1.25 },
            borderRadius: '16px',
            bgcolor: '#FFF7ED',
            border: '1.2px solid #FFEDD5',
            overflowX: 'auto',
            '::-webkit-scrollbar': { display: 'none' }
          }}
        >
          <Stack
            direction="row"
            alignItems="center"
            spacing={2}
            sx={{
              minWidth: 'max-content'
            }}
          >
            {/* Dietary Type Pills (Grouped) */}
            <Stack
              direction="row"
              spacing={0.5}
              sx={{
                p: 0.4,
                borderRadius: '20px',
                bgcolor: '#FFFFFF',
                border: '1px solid #FED7AA',
                flexShrink: 0,
                boxShadow: '0 1px 3px rgba(222,90,61,0.06)'
              }}
            >
              <ButtonBase
                onClick={() => setActiveFilter('all')}
                sx={{
                  px: 1.75,
                  py: 0.6,
                  borderRadius: '16px',
                  fontSize: '0.8rem',
                  fontWeight: 800,
                  bgcolor: activeFilter === 'all' ? '#DE5A3D' : 'transparent',
                  color: activeFilter === 'all' ? '#FFFFFF' : '#475569',
                  boxShadow: activeFilter === 'all' ? '0 2px 8px rgba(222,90,61,0.3)' : 'none',
                  transition: 'all 0.15s'
                }}
              >
                All ({menuItems.length})
              </ButtonBase>

              <ButtonBase
                onClick={() => setActiveFilter('veg')}
                sx={{
                  px: 1.75,
                  py: 0.6,
                  borderRadius: '16px',
                  fontSize: '0.8rem',
                  fontWeight: 800,
                  bgcolor: activeFilter === 'veg' ? '#16A34A' : 'transparent',
                  color: activeFilter === 'veg' ? '#FFFFFF' : '#475569',
                  boxShadow: activeFilter === 'veg' ? '0 2px 8px rgba(22,163,74,0.3)' : 'none',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 0.6,
                  transition: 'all 0.15s'
                }}
              >
                <Box sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: activeFilter === 'veg' ? '#FFFFFF' : '#16A34A' }} />
                Veg ({menuItems.filter((i) => i.dietaryType === 'veg').length})
              </ButtonBase>

              <ButtonBase
                onClick={() => setActiveFilter('non-veg')}
                sx={{
                  px: 1.75,
                  py: 0.6,
                  borderRadius: '16px',
                  fontSize: '0.8rem',
                  fontWeight: 800,
                  bgcolor: activeFilter === 'non-veg' ? '#DC2626' : 'transparent',
                  color: activeFilter === 'non-veg' ? '#FFFFFF' : '#475569',
                  boxShadow: activeFilter === 'non-veg' ? '0 2px 8px rgba(220,38,38,0.3)' : 'none',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 0.6,
                  transition: 'all 0.15s'
                }}
              >
                <Box sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: activeFilter === 'non-veg' ? '#FFFFFF' : '#DC2626' }} />
                Non Veg ({menuItems.filter((i) => i.dietaryType === 'non-veg').length})
              </ButtonBase>
            </Stack>

            <Box sx={{ width: '1px', height: 24, bgcolor: '#FED7AA', flexShrink: 0 }} />

            {/* Category Pills */}
            <Stack direction="row" spacing={1} sx={{ flexShrink: 0 }}>
              <ButtonBase
                onClick={() => handleCategoryFilterChange('all')}
                sx={{
                  px: 2,
                  py: 0.75,
                  borderRadius: '20px',
                  fontSize: '0.825rem',
                  fontWeight: 800,
                  bgcolor: activeCategoryFilter === 'all' ? '#DE5A3D' : '#FFFFFF',
                  color: activeCategoryFilter === 'all' ? '#FFFFFF' : '#334155',
                  border: activeCategoryFilter === 'all' ? 'none' : '1px solid #FED7AA',
                  boxShadow: activeCategoryFilter === 'all' ? '0 2px 8px rgba(222,90,61,0.3)' : '0 1px 3px rgba(0,0,0,0.03)',
                  transition: 'all 0.15s',
                  whiteSpace: 'nowrap',
                  '&:hover': { bgcolor: activeCategoryFilter === 'all' ? '#C5472B' : '#FFF9F7' }
                }}
              >
                All Categories
              </ButtonBase>

              {categorySummary.map((category) => {
                const isSelected = activeCategoryFilter === category.id;
                return (
                  <ButtonBase
                    key={category.id}
                    onClick={() => handleCategoryFilterChange(category.id)}
                    sx={{
                      px: 2,
                      py: 0.75,
                      borderRadius: '20px',
                      fontSize: '0.825rem',
                      fontWeight: 800,
                      bgcolor: isSelected ? '#DE5A3D' : '#FFFFFF',
                      color: isSelected ? '#FFFFFF' : '#334155',
                      border: isSelected ? 'none' : '1px solid #FED7AA',
                      boxShadow: isSelected ? '0 2px 8px rgba(222,90,61,0.3)' : '0 1px 3px rgba(0,0,0,0.03)',
                      transition: 'all 0.15s',
                      whiteSpace: 'nowrap',
                      '&:hover': { bgcolor: isSelected ? '#C5472B' : '#FFF9F7' }
                    }}
                  >
                    {category.label}
                  </ButtonBase>
                );
              })}
            </Stack>
          </Stack>
        </Box>
      </Box>

      {/* ── Cards Grid ── */}
      {loading && !menuItems.length ? (
        <Box sx={{ p: 8, textAlign: 'center' }}>
          <Typography variant="body2" color="text.secondary">
            Loading menu catalog...
          </Typography>
        </Box>
      ) : filteredMenuItems.length === 0 ? (
        <Box
          sx={{
            p: 8,
            textAlign: 'center',
            borderRadius: '20px',
            bgcolor: '#FFFFFF',
            border: '1.5px solid #F1ECE8'
          }}
        >
          <RestaurantRoundedIcon sx={{ fontSize: 48, color: '#CBD5E1', mb: 1.5 }} />
          <Typography variant="h4" sx={{ color: '#64748B', fontWeight: 800 }}>
            No menu items found
          </Typography>
          <Typography variant="body2" sx={{ color: '#94A3B8', mt: 0.75 }}>
            Try selecting a different filter or search term.
          </Typography>
        </Box>
      ) : (
        <>
          <Grid container spacing={1.75}>
            {filteredMenuItems.slice(0, cardLimit).map((item) => (
              <MenuCard
                key={item.id}
                item={item}
                isSidebarOpen={isSidebarOpen}
                comboEnabled={comboEnabled}
                onToggleStock={toggleStockFromCard}
                onView={setViewTarget}
                onEdit={openEditFromCard}
                onDelete={setDeleteTarget}
              />
            ))}
          </Grid>
          {hasMoreCards && (
            <Stack ref={setMoreCardsEl} alignItems="center" spacing={0.75} sx={{ py: 2 }}>
              <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 700 }}>
                Showing {cardLimit} of {filteredMenuItems.length} items
              </Typography>
              <Button variant="outlined" color="secondary" onClick={showMoreCards} sx={{ borderRadius: 2, px: 3 }}>
                Load More
              </Button>
            </Stack>
          )}
        </>
      )}

      {/* ── Add Item Dialog ───────────────────────────────────────────────── */}
      <Dialog
        open={openAddDialog}
        onClose={handleCloseAddDialog}
        disableRestoreFocus
        fullWidth
        maxWidth="md"
        PaperProps={{
          sx: {
            borderRadius: '24px',
            m: { xs: 1.5, sm: 3 },
            border: '1.5px solid #F1ECE8',
            boxShadow: '0 25px 60px -15px rgba(0,0,0,0.18)',
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            maxHeight: 'calc(100dvh - 48px)'
          }
        }}
      >
        {/* Modern Clean Header */}
        <DialogTitle sx={{ px: 3, pt: 3, pb: 2, borderBottom: '1.2px solid #F1ECE8', bgcolor: '#FFFFFF' }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={2}>
            <Stack direction="row" spacing={2} alignItems="center">
              <Box
                sx={{
                  width: 46,
                  height: 46,
                  borderRadius: '14px',
                  bgcolor: '#FFF1EE',
                  border: '1px solid #FCDCD5',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#DE5A3D'
                }}
              >
                <RestaurantRoundedIcon sx={{ fontSize: 24 }} />
              </Box>
              <Box>
                <Stack direction="row" spacing={1.2} alignItems="center">
                  <Typography sx={{ fontWeight: 900, fontSize: '1.25rem', color: '#0F172A', letterSpacing: '-0.02em' }}>
                    Create New Menu Item
                  </Typography>
                  <Box
                    sx={{
                      px: 1.1,
                      py: 0.25,
                      borderRadius: '8px',
                      bgcolor: '#FFF1EE',
                      color: '#DE5A3D',
                      border: '1px solid #FCDCD5',
                      fontSize: '0.68rem',
                      fontWeight: 800,
                      letterSpacing: '0.04em',
                      textTransform: 'uppercase'
                    }}
                  >
                    MASTER POS FEED
                  </Box>
                </Stack>
                <Typography sx={{ fontSize: '0.8rem', color: '#64748B', fontWeight: 500, mt: 0.25 }}>
                  Configure pricing, dietary tags, kitchen routing stations and inventory costing
                </Typography>
              </Box>
            </Stack>
            <IconButton
              onClick={handleCloseAddDialog}
              size="small"
              sx={{
                width: 34,
                height: 34,
                borderRadius: '10px',
                bgcolor: '#F8FAFC',
                border: '1px solid #E2E8F0',
                color: '#64748B',
                '&:hover': { bgcolor: '#F1F5F9', color: '#0F172A' }
              }}
            >
              <CloseRoundedIcon sx={{ fontSize: 18 }} />
            </IconButton>
          </Stack>
        </DialogTitle>

        <DialogContent sx={{ p: 3, bgcolor: '#FAF8F7', overflowY: 'auto', flex: '1 1 auto', minHeight: 0 }}>
          <input ref={imageInputRef} hidden accept="image/*" type="file" onChange={handleImageUpload} />

          {/* Optional Portion Control Card */}
          {portionControlEnabled && (
            <Box sx={{ mb: 2.5 }}>
              <PortionControlSection
                value={menuForm.portionControl}
                onChange={handlePortionControlChange}
                price={menuForm.price}
                ingredientRates={ingredientRates}
              />
            </Box>
          )}

          <Grid container spacing={2.5}>
            {/* Left Column: Item Identification & Category */}
            <Grid size={{ xs: 12, md: 6 }}>
              <Stack spacing={2.5}>
                {/* 1. Item Identification Card */}
                <Box
                  sx={{
                    p: 2.5,
                    borderRadius: '20px',
                    bgcolor: '#FFFFFF',
                    border: '1.2px solid #F1ECE8',
                    boxShadow: '0 2px 6px rgba(0,0,0,0.02)'
                  }}
                >
                  <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 2 }}>
                    <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: '#DE5A3D' }} />
                    <Typography
                      sx={{ fontWeight: 800, fontSize: '0.78rem', color: '#DE5A3D', textTransform: 'uppercase', letterSpacing: '0.05em' }}
                    >
                      Item Identification
                    </Typography>
                  </Stack>

                  <Stack spacing={2}>
                    <Box>
                      <Typography sx={{ fontWeight: 800, fontSize: '0.75rem', color: '#334155', textTransform: 'uppercase', mb: 0.75 }}>
                        Dish / Beverage Full Name *
                      </Typography>
                      <TextField
                        fullWidth
                        size="small"
                        placeholder="e.g. Crispy Corn Salt & Pepper"
                        value={menuForm.name}
                        onChange={handleFormChange('name')}
                        sx={{
                          '& .MuiOutlinedInput-root': {
                            borderRadius: '12px',
                            bgcolor: '#FAF8F7',
                            '& fieldset': { borderColor: '#E2E8F0' },
                            '&:hover fieldset': { borderColor: '#CBD5E1' }
                          }
                        }}
                      />
                    </Box>

                    <Grid container spacing={1.5}>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <Typography sx={{ fontWeight: 800, fontSize: '0.72rem', color: '#334155', textTransform: 'uppercase', mb: 0.75 }}>
                          KOT Short Code <span style={{ color: '#94A3B8', fontWeight: 500 }}>(Optional)</span>
                        </Typography>
                        <TextField
                          fullWidth
                          size="small"
                          placeholder="e.g. CCSP"
                          value={menuForm.shortName}
                          onChange={handleFormChange('shortName')}
                          inputProps={{ maxLength: 20 }}
                          sx={{
                            '& .MuiOutlinedInput-root': {
                              borderRadius: '12px',
                              bgcolor: '#FAF8F7',
                              '& fieldset': { borderColor: '#E2E8F0' }
                            }
                          }}
                        />
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <Typography sx={{ fontWeight: 800, fontSize: '0.72rem', color: '#334155', textTransform: 'uppercase', mb: 0.75 }}>
                          Menu Item SKU / Code
                        </Typography>
                        <TextField
                          fullWidth
                          size="small"
                          placeholder="e.g. 104"
                          value={menuForm.itemCode}
                          onChange={handleFormChange('itemCode')}
                          inputProps={{ maxLength: 20 }}
                          sx={{
                            '& .MuiOutlinedInput-root': {
                              borderRadius: '12px',
                              bgcolor: '#FAF8F7',
                              '& fieldset': { borderColor: '#E2E8F0' }
                            }
                          }}
                        />
                      </Grid>
                    </Grid>

                    <Box>
                      <Typography sx={{ fontWeight: 800, fontSize: '0.72rem', color: '#334155', textTransform: 'uppercase', mb: 0.75 }}>
                        Recipe Description & Allergen Info
                      </Typography>
                      <TextField
                        fullWidth
                        multiline
                        minRows={2.5}
                        maxRows={4}
                        placeholder="Describe spices, taste profile, gluten/nut alerts…"
                        value={menuForm.description}
                        onChange={handleFormChange('description')}
                        sx={{
                          '& .MuiOutlinedInput-root': {
                            borderRadius: '12px',
                            bgcolor: '#FAF8F7',
                            '& fieldset': { borderColor: '#E2E8F0' }
                          }
                        }}
                      />
                    </Box>
                  </Stack>
                </Box>

                {/* 2. Category & Dietary Classification Card */}
                <Box
                  sx={{
                    p: 2.5,
                    borderRadius: '20px',
                    bgcolor: '#FFFFFF',
                    border: '1.2px solid #F1ECE8',
                    boxShadow: '0 2px 6px rgba(0,0,0,0.02)'
                  }}
                >
                  <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 2 }}>
                    <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: '#DE5A3D' }} />
                    <Typography
                      sx={{ fontWeight: 800, fontSize: '0.78rem', color: '#DE5A3D', textTransform: 'uppercase', letterSpacing: '0.05em' }}
                    >
                      Category &amp; Dietary Classification
                    </Typography>
                  </Stack>

                  <Stack spacing={2}>
                    {/* Veg/Non-Veg does not apply to a bar item (2026-11-29, user request, agent.md
                        §8) — hidden entirely while barOn, not just zeroed/disabled. */}
                    {!barOn && (
                      <DietaryToggle value={menuForm.dietaryType} onChange={(v) => setMenuForm((prev) => ({ ...prev, dietaryType: v }))} />
                    )}

                    <Grid container spacing={1.5}>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <Typography sx={{ fontWeight: 800, fontSize: '0.72rem', color: '#334155', textTransform: 'uppercase', mb: 0.75 }}>
                          Main Category *
                        </Typography>
                        <TextField
                          fullWidth
                          size="small"
                          placeholder="Bakery"
                          value={menuForm.categoryLabel}
                          onChange={handleFormChange('categoryLabel')}
                          sx={{
                            '& .MuiOutlinedInput-root': {
                              borderRadius: '12px',
                              bgcolor: '#FAF8F7',
                              '& fieldset': { borderColor: '#E2E8F0' }
                            }
                          }}
                        />
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <Typography sx={{ fontWeight: 800, fontSize: '0.72rem', color: '#334155', textTransform: 'uppercase', mb: 0.75 }}>
                          Subcategory Tag
                        </Typography>
                        <TextField
                          fullWidth
                          size="small"
                          placeholder="Specials"
                          value={menuForm.subCategory}
                          onChange={handleFormChange('subCategory')}
                          sx={{
                            '& .MuiOutlinedInput-root': {
                              borderRadius: '12px',
                              bgcolor: '#FAF8F7',
                              '& fieldset': { borderColor: '#E2E8F0' }
                            }
                          }}
                        />
                      </Grid>
                    </Grid>

                    {/* Quick Preset Categories Chips */}
                    <Box>
                      <Typography
                        sx={{
                          fontWeight: 800,
                          fontSize: '0.68rem',
                          color: '#64748B',
                          textTransform: 'uppercase',
                          letterSpacing: '0.04em',
                          mb: 1
                        }}
                      >
                        Quick Preset Categories:
                      </Typography>
                      <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 0.75 }}>
                        {categorySummary.map((category) => {
                          const isSelected = menuForm.categoryLabel.trim().toLowerCase() === category.label.trim().toLowerCase();
                          return (
                            <Chip
                              key={category.id}
                              label={category.label}
                              size="small"
                              onClick={() => setMenuForm((prev) => ({ ...prev, categoryLabel: isSelected ? '' : category.label }))}
                              sx={{
                                height: 26,
                                fontSize: '0.75rem',
                                borderRadius: '8px',
                                fontWeight: isSelected ? 800 : 600,
                                border: `1.2px solid ${isSelected ? '#DE5A3D' : '#E2E8F0'}`,
                                bgcolor: isSelected ? '#FFF1EE' : '#FFFFFF',
                                color: isSelected ? '#DE5A3D' : '#475569',
                                cursor: 'pointer',
                                transition: 'all 0.15s',
                                '&:hover': { borderColor: '#DE5A3D', color: '#DE5A3D', bgcolor: '#FFF1EE' }
                              }}
                            />
                          );
                        })}
                      </Stack>
                    </Box>
                  </Stack>
                </Box>

                {rateOptionsEnabled && !barOn && (
                  <Box
                    sx={{
                      p: 2.5,
                      borderRadius: '20px',
                      bgcolor: '#FFFFFF',
                      border: '1.2px solid #F1ECE8',
                      boxShadow: '0 2px 6px rgba(0,0,0,0.02)'
                    }}
                  >
                    <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 2 }}>
                      <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: '#DE5A3D' }} />
                      <Typography
                        sx={{ fontWeight: 800, fontSize: '0.78rem', color: '#DE5A3D', textTransform: 'uppercase', letterSpacing: '0.05em' }}
                      >
                        Rate Options (optional — different price for different customer type)
                      </Typography>
                    </Stack>
                    <Stack spacing={1.5}>
                      {menuForm.rateOptions.length === 0 && (
                        <Typography variant="caption" color="text.secondary">
                          No alternate rates — item always bills at the price above.
                        </Typography>
                      )}
                      {menuForm.rateOptions.map((opt, idx) => (
                        <Stack key={idx} spacing={0.75} sx={{ p: barModuleEnabled ? 1.25 : 0, borderRadius: 2, bgcolor: barModuleEnabled ? '#FAFAF9' : 'transparent', border: barModuleEnabled ? '1px solid #F1ECE8' : 'none' }}>
                          <Stack direction="row" spacing={1} alignItems="center">
                            <TextField
                              select
                              size="small"
                              placeholder="Category"
                              value={opt.category}
                              onChange={(e) => {
                                const next = menuForm.rateOptions.map((o, i) => (i === idx ? { ...o, category: e.target.value } : o));
                                setMenuForm((prev) => ({ ...prev, rateOptions: next }));
                              }}
                              sx={{ flex: 1, '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                            >
                              <MenuItem value="">Select category</MenuItem>
                              {(rateCategories || []).map((c) => (
                                <MenuItem key={c.id || c._id} value={c.id || c._id}>
                                  {c.name}
                                </MenuItem>
                              ))}
                            </TextField>
                            <TextField
                              size="small"
                              type="number"
                              placeholder="Price"
                              value={opt.price}
                              InputProps={{ startAdornment: <InputAdornment position="start">₹</InputAdornment> }}
                              onChange={(e) => {
                                const next = menuForm.rateOptions.map((o, i) => (i === idx ? { ...o, price: e.target.value } : o));
                                setMenuForm((prev) => ({ ...prev, rateOptions: next }));
                              }}
                              sx={{ flex: 1, '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                            />
                            <IconButton
                              size="small"
                              color="error"
                              onClick={() => setMenuForm((prev) => ({ ...prev, rateOptions: prev.rateOptions.filter((_, i) => i !== idx) }))}
                            >
                              <CloseRoundedIcon fontSize="small" />
                            </IconButton>
                          </Stack>
                          {/* Stock deduction link (2026-11-23, Bar Module) — optional per tier.
                              Selling this tier auto-deducts consumeQty of stockItem from the ledger. */}
                          {barModuleEnabled && (
                            <Stack direction="row" spacing={1} alignItems="center">
                              <TextField
                                select
                                size="small"
                                placeholder="Stock item (optional)"
                                value={opt.stockItem || ''}
                                onChange={(e) => {
                                  const next = menuForm.rateOptions.map((o, i) => (i === idx ? { ...o, stockItem: e.target.value } : o));
                                  setMenuForm((prev) => ({ ...prev, rateOptions: next }));
                                }}
                                sx={{ flex: 2, '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                              >
                                <MenuItem value="">No stock deduction</MenuItem>
                                {liquorStockItems.map((s) => (
                                  <MenuItem key={s.id || s._id} value={s.id || s._id}>
                                    {s.name} ({s.unit})
                                  </MenuItem>
                                ))}
                              </TextField>
                              <TextField
                                size="small"
                                type="number"
                                placeholder="Qty per sale"
                                value={opt.consumeQty || ''}
                                disabled={!opt.stockItem}
                                onChange={(e) => {
                                  const next = menuForm.rateOptions.map((o, i) => (i === idx ? { ...o, consumeQty: e.target.value } : o));
                                  setMenuForm((prev) => ({ ...prev, rateOptions: next }));
                                }}
                                sx={{ flex: 1, '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                              />
                            </Stack>
                          )}
                        </Stack>
                      ))}
                      <Button
                        size="small"
                        variant="outlined"
                        startIcon={<AddRoundedIcon />}
                        onClick={() => setMenuForm((prev) => ({ ...prev, rateOptions: [...prev.rateOptions, { category: '', price: '', stockItem: '', consumeQty: '' }] }))}
                        sx={{ borderRadius: 2, textTransform: 'none', fontSize: 12 }}
                      >
                        Add rate option
                      </Button>
                      {barModuleEnabled && liquorStockItems.length === 0 && (
                        <Typography variant="caption" color="text.secondary">
                          No Liquor Items in Stock Item Master yet — tag one there to link a rate tier to real stock.
                        </Typography>
                      )}
                      {(rateCategories || []).length === 0 && (
                        <Typography variant="caption" color="text.secondary">
                          No rate categories yet — add one via the "Rate Categories" button above.
                        </Typography>
                      )}
                    </Stack>
                  </Box>
                )}

                {barInventoryAllowed && (
                  <BarStockSection
                    bar={barLink}
                    onToggle={handleBarToggle}
                    onPickItem={fillName(setMenuForm, barLink)}
                    showNormalPriceWarning={rateOptionsEnabled && !printConfig?.hideNormalPriceWithRateOptionsEnabled}
                  />
                )}

                {uomFeatureEnabled && (
                  <Box
                    sx={{
                      p: 2.5,
                      borderRadius: '20px',
                      bgcolor: '#FFFFFF',
                      border: '1.2px solid #F1ECE8',
                      boxShadow: '0 2px 6px rgba(0,0,0,0.02)'
                    }}
                  >
                    <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 2 }}>
                      <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: '#DE5A3D' }} />
                      <Typography
                        sx={{ fontWeight: 800, fontSize: '0.78rem', color: '#DE5A3D', textTransform: 'uppercase', letterSpacing: '0.05em' }}
                      >
                        Unit of Measure (UOM)
                      </Typography>
                    </Stack>
                    <Stack spacing={1.5}>
                      <Stack direction="row" spacing={1.5} alignItems="flex-start">
                        <TextField
                          size="small"
                          label="Base UOM"
                          placeholder="e.g. KG or ML"
                          value={menuForm.uom}
                          onChange={handleFormChange('uom')}
                          sx={{ flex: 1, '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                          helperText="Primary unit (e.g. KG, ML, Pcs, Packet)"
                        />
                        <Stack direction="row" alignItems="center" spacing={0.5} sx={{ pt: 0.5 }}>
                          <Switch
                            size="small"
                            checked={menuForm.allowDecimalQty}
                            onChange={(e) => setMenuForm((prev) => ({ ...prev, allowDecimalQty: e.target.checked }))}
                          />
                          <Typography variant="caption" sx={{ color: '#64748b', whiteSpace: 'nowrap' }}>
                            Decimal qty
                          </Typography>
                        </Stack>
                      </Stack>
                      {menuForm.uom.trim() && (
                        <Box>
                          <Typography variant="caption" fontWeight={600} sx={{ color: '#64748b', display: 'block', mb: 0.75 }}>
                            Alternate UOMs (conversions from base)
                          </Typography>
                          {menuForm.uomConversions.map((conv, idx) => (
                            <Stack key={idx} direction="row" spacing={1} alignItems="center" sx={{ mb: 0.75 }}>
                              <TextField
                                size="small"
                                placeholder="GM"
                                value={conv.label}
                                onChange={(e) => {
                                  const newLabel = e.target.value;
                                  const autoNatural = getAutoFactor(menuForm.uom, newLabel);
                                  const next = menuForm.uomConversions.map((c, i) =>
                                    i === idx
                                      ? { ...c, label: newLabel, ...(autoNatural !== null ? { unitsPerBase: String(autoNatural) } : {}) }
                                      : c
                                  );
                                  setMenuForm((prev) => ({ ...prev, uomConversions: next }));
                                }}
                                sx={{ flex: 1, '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                              />
                              <TextField
                                size="small"
                                type="number"
                                placeholder="e.g. 1000"
                                value={conv.unitsPerBase}
                                onChange={(e) => {
                                  const next = menuForm.uomConversions.map((c, i) =>
                                    i === idx ? { ...c, unitsPerBase: e.target.value } : c
                                  );
                                  setMenuForm((prev) => ({ ...prev, uomConversions: next }));
                                }}
                                InputProps={{ inputProps: { step: 'any', min: 0 } }}
                                sx={{ flex: 1, '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                                helperText={`${conv.label || 'alt'} per 1 ${menuForm.uom || 'base'}`}
                              />
                              <IconButton
                                size="small"
                                color="error"
                                onClick={() =>
                                  setMenuForm((prev) => ({ ...prev, uomConversions: prev.uomConversions.filter((_, i) => i !== idx) }))
                                }
                              >
                                <CloseRoundedIcon fontSize="small" />
                              </IconButton>
                            </Stack>
                          ))}
                          <Button
                            size="small"
                            variant="outlined"
                            startIcon={<AddRoundedIcon />}
                            onClick={() =>
                              setMenuForm((prev) => ({ ...prev, uomConversions: [...prev.uomConversions, { label: '', unitsPerBase: '' }] }))
                            }
                            sx={{ borderRadius: 2, textTransform: 'none', fontSize: 12 }}
                          >
                            Add alternate UOM
                          </Button>
                        </Box>
                      )}
                    </Stack>
                  </Box>
                )}
              </Stack>
            </Grid>

            {/* Right Column: Pricing & Logistics & Upload Photo */}
            <Grid size={{ xs: 12, md: 6 }}>
              <Stack spacing={2.5} sx={{ height: '100%' }}>
                {/* 3. Pricing & Kitchen Logistics Card */}
                <Box
                  sx={{
                    p: 2.5,
                    borderRadius: '20px',
                    bgcolor: '#FFFFFF',
                    border: '1.2px solid #F1ECE8',
                    boxShadow: '0 2px 6px rgba(0,0,0,0.02)'
                  }}
                >
                  <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 2 }}>
                    <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: '#DE5A3D' }} />
                    <Typography
                      sx={{ fontWeight: 800, fontSize: '0.78rem', color: '#DE5A3D', textTransform: 'uppercase', letterSpacing: '0.05em' }}
                    >
                      Pricing &amp; Kitchen Logistics
                    </Typography>
                  </Stack>

                  <Stack spacing={2}>
                    <Grid container spacing={1.5}>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <Typography sx={{ fontWeight: 800, fontSize: '0.72rem', color: '#334155', textTransform: 'uppercase', mb: 0.75 }}>
                          Selling Price (₹) *
                        </Typography>
                        <TextField
                          fullWidth
                          size="small"
                          type="number"
                          placeholder="250"
                          disabled={lockPrice}
                          helperText={lockPrice ? 'Locked: taken from the bar rate' : undefined}
                          value={menuForm.price}
                          onChange={handleFormChange('price')}
                          InputProps={{
                            startAdornment: (
                              <InputAdornment position="start">
                                <Typography sx={{ fontWeight: 800, color: '#0F172A' }}>₹</Typography>
                              </InputAdornment>
                            )
                          }}
                          sx={{
                            ...LOCKED_FIELD_SX,
                            '& .MuiOutlinedInput-root': {
                              borderRadius: '12px',
                              bgcolor: '#FAF8F7',
                              fontWeight: 800,
                              '& fieldset': { borderColor: '#E2E8F0' }
                            }
                          }}
                        />
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <Typography sx={{ fontWeight: 800, fontSize: '0.72rem', color: '#334155', textTransform: 'uppercase', mb: 0.75 }}>
                          Prep Time (Mins)
                        </Typography>
                        <TextField
                          fullWidth
                          size="small"
                          placeholder="15"
                          disabled={lockPrepTime}
                          helperText={lockPrepTime ? 'Locked for a bar item' : undefined}
                          value={menuForm.prepTime}
                          onChange={handleFormChange('prepTime')}
                          InputProps={{
                            startAdornment: (
                              <InputAdornment position="start">
                                <AccessTimeRoundedIcon sx={{ fontSize: 16, color: '#64748B' }} />
                              </InputAdornment>
                            )
                          }}
                          sx={{
                            ...LOCKED_FIELD_SX,
                            '& .MuiOutlinedInput-root': {
                              borderRadius: '12px',
                              bgcolor: '#FAF8F7',
                              fontWeight: 700,
                              '& fieldset': { borderColor: '#E2E8F0' }
                            }
                          }}
                        />
                      </Grid>
                    </Grid>

                    <Box>
                      <Typography sx={{ fontWeight: 800, fontSize: '0.72rem', color: '#334155', textTransform: 'uppercase', mb: 0.75 }}>
                        KOT Kitchen Routing Station
                      </Typography>
                      <TextField
                        select
                        fullWidth
                        size="small"
                        value={menuForm.kotStation}
                        onChange={handleFormChange('kotStation')}
                        sx={{
                          '& .MuiOutlinedInput-root': {
                            borderRadius: '12px',
                            bgcolor: '#FAF8F7',
                            fontWeight: 700,
                            '& fieldset': { borderColor: '#E2E8F0' }
                          }
                        }}
                      >
                        <MenuItem value="">Main Hot Kitchen Station 1</MenuItem>
                        {(printStations || []).map((s) => (
                          <MenuItem key={s.id || s._id} value={s.id || s._id}>
                            {s.name}
                          </MenuItem>
                        ))}
                      </TextField>
                    </Box>

                    <Box>
                      <Typography sx={{ fontWeight: 800, fontSize: '0.72rem', color: '#334155', textTransform: 'uppercase', mb: 0.75 }}>
                        HSN / Tax Category Code
                      </Typography>
                      <TextField
                        fullWidth
                        size="small"
                        placeholder="996331"
                        value={menuForm.hsn}
                        onChange={handleFormChange('hsn')}
                        disabled={!!menuForm.stockGroup}
                        helperText={menuForm.stockGroup ? 'Taken from the Stock Group below' : ''}
                        sx={{
                          '& .MuiOutlinedInput-root': {
                            borderRadius: '12px',
                            bgcolor: '#FAF8F7',
                            fontWeight: 700,
                            '& fieldset': { borderColor: '#E2E8F0' }
                          }
                        }}
                      />
                    </Box>

                    <Box>
                      <Typography sx={{ fontWeight: 800, fontSize: '0.72rem', color: '#334155', textTransform: 'uppercase', mb: 0.75 }}>
                        Stock Group (HSN + GST/VAT %)
                      </Typography>
                      <TextField
                        select
                        fullWidth
                        size="small"
                        value={menuForm.stockGroup}
                        onChange={handleFormChange('stockGroup')}
                        sx={{
                          '& .MuiOutlinedInput-root': {
                            borderRadius: '12px',
                            bgcolor: '#FAF8F7',
                            fontWeight: 700,
                            '& fieldset': { borderColor: '#E2E8F0' }
                          }
                        }}
                      >
                        <MenuItem value="">Not assigned — use manual HSN above</MenuItem>
                        {(stockGroups || []).map((g) => (
                          <MenuItem key={g.id || g._id} value={g.id || g._id}>
                            {g.name}
                          </MenuItem>
                        ))}
                      </TextField>
                    </Box>

                    {/* Liquor Item (2026-11-23, Bar Module) — gated, hidden entirely for a non-bar
                        tenant (agent.md §8). Bar Stock Report/Excise Report read this flag. Bar Item
                        implies Liquor Item (2026-11-29): forced on and locked while barOn, see
                        handleBarToggle above. */}
                    {barModuleEnabled && (
                      <Stack direction="row" justifyContent="space-between" alignItems="center"
                        sx={{ p: 1.5, borderRadius: '14px', bgcolor: '#FFF3EE', border: '1px solid #FFD5C8' }}>
                        <Box>
                          <Typography sx={{ fontSize: '0.84rem', fontWeight: 700, color: '#0F172A' }}>Liquor Item</Typography>
                          <Typography sx={{ fontSize: '0.74rem', color: '#64748B' }}>
                            {barOn ? 'On because Bar Item is on — turn Bar Item off to change this' : 'Counts toward Bar Stock Report & Excise Report'}
                          </Typography>
                        </Box>
                        <Switch checked={menuForm.isLiquor} disabled={barOn} onChange={(e) => setMenuForm((prev) => ({ ...prev, isLiquor: e.target.checked }))} />
                      </Stack>
                    )}
                    <MenuOrderingFields value={menuForm} menuItems={menuItems} onChange={(patch) => setMenuForm((prev) => ({ ...prev, ...patch }))} />
                  </Stack>
                </Box>

                {/* 4. Upload Recipe Photo Card */}
                <Box
                  sx={{
                    p: 2.5,
                    borderRadius: '20px',
                    bgcolor: '#FFFFFF',
                    border: '1.2px solid #F1ECE8',
                    boxShadow: '0 2px 6px rgba(0,0,0,0.02)',
                    flex: 1,
                    display: 'flex',
                    flexDirection: 'column'
                  }}
                >
                  <ImageUploadBox image={menuForm.image} onPickImage={handleOpenImagePicker} onRemoveImage={handleRemoveImage} />
                </Box>
              </Stack>
            </Grid>
          </Grid>
        </DialogContent>

        {/* Footer Actions Bar */}
        <DialogActions
          sx={{
            px: 3,
            py: 2,
            bgcolor: '#FFFFFF',
            borderTop: '1.2px solid #F1ECE8',
            justifyContent: 'space-between'
          }}
        >
          <Stack direction="row" spacing={1} alignItems="center">
            <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: '#10B981' }} />
            <Typography sx={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748B' }}>
              Changes sync across POS terminal &amp; Kitchen displays
            </Typography>
          </Stack>

          <Stack direction="row" spacing={1.5} alignItems="center">
            <Button
              onClick={handleCloseAddDialog}
              sx={{
                borderRadius: '12px',
                textTransform: 'none',
                fontWeight: 700,
                color: '#64748B',
                px: 2.5,
                py: 0.8,
                bgcolor: '#F8FAFC',
                border: '1px solid #E2E8F0',
                '&:hover': { bgcolor: '#F1F5F9', color: '#0F172A' }
              }}
            >
              Cancel
            </Button>
            <Button
              variant="contained"
              onClick={handleAddMenuItem}
              disabled={mutating || !isAddValid}
              startIcon={<CheckRoundedIcon />}
              sx={{
                borderRadius: '12px',
                textTransform: 'none',
                fontWeight: 800,
                px: 3,
                py: 0.8,
                bgcolor: '#DE5A3D',
                boxShadow: '0 4px 14px rgba(222, 90, 61, 0.3)',
                '&:hover': { bgcolor: '#C54A2F' }
              }}
            >
              {mutating ? 'Saving…' : 'Save & Publish Item'}
            </Button>
          </Stack>
        </DialogActions>
      </Dialog>

      {/* ── Edit Item Dialog ──────────────────────────────────────────────── */}
      <Dialog
        open={Boolean(editTarget)}
        onClose={handleCloseEditDialog}
        disableRestoreFocus
        fullWidth
        maxWidth="sm"
        PaperProps={{
          sx: {
            borderRadius: 4,
            m: { xs: 1.5, sm: 3 },
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            maxHeight: 'calc(100dvh - 48px)'
          }
        }}
      >
        {/* Indigo gradient header */}
        <Box
          sx={{ background: 'linear-gradient(135deg, #4f46e5 0%, #6366f1 50%, #818cf8 100%)', px: 3, pt: 3, pb: 2.5, position: 'relative' }}
        >
          <IconButton
            size="small"
            onClick={handleCloseEditDialog}
            sx={{
              position: 'absolute',
              top: 12,
              right: 12,
              color: 'rgba(255,255,255,0.55)',
              bgcolor: 'rgba(255,255,255,0.1)',
              '&:hover': { color: '#fff', bgcolor: 'rgba(255,255,255,0.18)' }
            }}
          >
            <CloseRoundedIcon fontSize="small" />
          </IconButton>
          <Stack direction="row" spacing={1.75} alignItems="center">
            <Box
              sx={{
                width: 52,
                height: 52,
                borderRadius: 2.5,
                overflow: 'hidden',
                flexShrink: 0,
                bgcolor: 'rgba(255,255,255,0.15)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                border: '1.5px solid rgba(255,255,255,0.2)'
              }}
            >
              {editTarget?.image ? (
                <Box
                  component="img"
                  src={editTarget.image}
                  alt={editTarget?.name}
                  sx={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
              ) : (
                <RestaurantRoundedIcon sx={{ color: '#fff', fontSize: 24 }} />
              )}
            </Box>
            <Box sx={{ minWidth: 0 }}>
              <Typography
                variant="overline"
                sx={{ color: 'rgba(255,255,255,0.55)', fontSize: 10, letterSpacing: 1.5, lineHeight: 1.2, display: 'block' }}
              >
                EDIT MENU ITEM
              </Typography>
              <Typography variant="h4" sx={{ color: '#fff', fontWeight: 800, letterSpacing: -0.3 }} noWrap>
                {editTarget?.name || 'Edit Item'}
              </Typography>
              <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.55)' }}>
                {editTarget?.categoryLabel} · ₹{editTarget?.price}
              </Typography>
            </Box>
          </Stack>
        </Box>

        <DialogContent sx={{ pt: 2.5, overflowY: 'auto', flex: '1 1 auto', minHeight: 0 }}>
          <input ref={editImageInputRef} hidden accept="image/*" type="file" onChange={handleEditImageUpload} />
          {portionControlEnabled && (
            <Box sx={{ mb: 2 }}>
              <PortionControlSection
                value={editForm.portionControl}
                onChange={handleEditPortionControlChange}
                price={editForm.price}
                ingredientRates={ingredientRates}
              />
            </Box>
          )}
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, sm: 12 - (kotShortNameEnabled ? 4 : 0) - (itemCodeEnabled ? 3 : 0) }}>
              <Typography
                variant="caption"
                fontWeight={700}
                sx={{ color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px', fontSize: 10, display: 'block', mb: 0.75 }}
              >
                Item Name
              </Typography>
              <TextField
                fullWidth
                placeholder="e.g. Chicken Chippy Burger"
                value={editForm.name}
                onChange={handleEditFormChange('name')}
                sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }}
              />
            </Grid>
            {kotShortNameEnabled && (
              <Grid size={{ xs: 12, sm: 4 }}>
                <Typography
                  variant="caption"
                  fontWeight={700}
                  sx={{ color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px', fontSize: 10, display: 'block', mb: 0.75 }}
                >
                  KOT Short Name{' '}
                  <Typography component="span" variant="caption" sx={{ color: '#94a3b8', textTransform: 'none', fontWeight: 500 }}>
                    (optional)
                  </Typography>
                </Typography>
                <TextField
                  fullWidth
                  placeholder="e.g. CCB"
                  value={editForm.shortName}
                  onChange={handleEditFormChange('shortName')}
                  inputProps={{ maxLength: 20 }}
                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }}
                />
              </Grid>
            )}
            {itemCodeEnabled && (
              <Grid size={{ xs: 12, sm: 3 }}>
                <Typography
                  variant="caption"
                  fontWeight={700}
                  sx={{ color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px', fontSize: 10, display: 'block', mb: 0.75 }}
                >
                  Item Code{' '}
                  <Typography component="span" variant="caption" sx={{ color: '#94a3b8', textTransform: 'none', fontWeight: 500 }}>
                    (optional)
                  </Typography>
                </Typography>
                <TextField
                  fullWidth
                  placeholder="e.g. 101"
                  value={editForm.itemCode}
                  onChange={handleEditFormChange('itemCode')}
                  inputProps={{ maxLength: 20 }}
                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }}
                />
              </Grid>
            )}
            <Grid size={12}>
              <Typography
                variant="caption"
                fontWeight={700}
                sx={{ color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px', fontSize: 10, display: 'block', mb: 0.75 }}
              >
                Description{' '}
                <Typography component="span" variant="caption" sx={{ color: '#94a3b8', textTransform: 'none', fontWeight: 500 }}>
                  (optional)
                </Typography>
              </Typography>
              <TextField
                fullWidth
                multiline
                minRows={2}
                maxRows={4}
                placeholder="Describe the dish — ingredients, taste, allergens…"
                value={editForm.description}
                onChange={handleEditFormChange('description')}
                sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }}
              />
            </Grid>
            {/* Veg/Non-Veg does not apply to a bar item (2026-11-29, user request, agent.md §8) —
                hidden entirely while editBarOn, not just zeroed/disabled. */}
            {!editBarOn && (
              <Grid size={12}>
                <Typography
                  variant="caption"
                  fontWeight={700}
                  sx={{ color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px', fontSize: 10, display: 'block', mb: 0.75 }}
                >
                  Food Type
                </Typography>
                <DietaryToggle value={editForm.dietaryType} onChange={(v) => setEditForm((prev) => ({ ...prev, dietaryType: v }))} />
              </Grid>
            )}
            <Grid size={{ xs: 12, sm: 6 }}>
              <Typography
                variant="caption"
                fontWeight={700}
                sx={{ color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px', fontSize: 10, display: 'block', mb: 0.75 }}
              >
                Main Category
              </Typography>
              <TextField
                fullWidth
                placeholder="e.g. Burger"
                value={editForm.categoryLabel}
                onChange={handleEditFormChange('categoryLabel')}
                sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Typography
                variant="caption"
                fontWeight={700}
                sx={{ color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px', fontSize: 10, display: 'block', mb: 0.75 }}
              >
                Subcategory
              </Typography>
              <TextField
                fullWidth
                placeholder="e.g. Chippy Burger"
                value={editForm.subCategory}
                onChange={handleEditFormChange('subCategory')}
                sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }}
              />
            </Grid>
            {renderCategoryQuickSelect(editForm.categoryLabel, (label) => setEditForm((prev) => ({ ...prev, categoryLabel: label })))}
            <Grid size={{ xs: 12, sm: 6 }}>
              <Typography
                variant="caption"
                fontWeight={700}
                sx={{ color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px', fontSize: 10, display: 'block', mb: 0.75 }}
              >
                Price
              </Typography>
              <TextField
                fullWidth
                type="number"
                placeholder="250"
                disabled={lockEditPrice}
                helperText={lockEditPrice ? 'Locked: taken from the bar rate' : undefined}
                value={editForm.price}
                onChange={handleEditFormChange('price')}
                InputProps={{ startAdornment: <InputAdornment position="start">₹</InputAdornment> }}
                sx={{ ...LOCKED_FIELD_SX, '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Typography
                variant="caption"
                fontWeight={700}
                sx={{ color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px', fontSize: 10, display: 'block', mb: 0.75 }}
              >
                Prep Time
              </Typography>
              <TextField
                fullWidth
                placeholder="12 min"
                disabled={lockEditPrepTime}
                helperText={lockEditPrepTime ? 'Locked for a bar item' : undefined}
                value={editForm.prepTime}
                onChange={handleEditFormChange('prepTime')}
                sx={{ ...LOCKED_FIELD_SX, '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Typography
                variant="caption"
                fontWeight={700}
                sx={{ color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px', fontSize: 10, display: 'block', mb: 0.75 }}
              >
                HSN Code
              </Typography>
              <TextField
                fullWidth
                placeholder="996331"
                value={editForm.hsn}
                onChange={handleEditFormChange('hsn')}
                disabled={!!editForm.stockGroup}
                helperText={editForm.stockGroup ? 'Taken from the Stock Group below' : 'GST Harmonized System of Nomenclature (optional)'}
                sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Typography
                variant="caption"
                fontWeight={700}
                sx={{ color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px', fontSize: 10, display: 'block', mb: 0.75 }}
              >
                Stock Group (HSN + GST/VAT %)
              </Typography>
              <TextField
                select
                fullWidth
                value={editForm.stockGroup}
                onChange={handleEditFormChange('stockGroup')}
                sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }}
              >
                <MenuItem value="">Not assigned — use manual HSN</MenuItem>
                {(stockGroups || []).map((g) => (
                  <MenuItem key={g.id || g._id} value={g.id || g._id}>
                    {g.name}
                  </MenuItem>
                ))}
              </TextField>
            </Grid>
            {/* Liquor Item (2026-11-23, Bar Module) — gated, hidden entirely for a non-bar tenant
                (agent.md §8). Bar Stock Report/Excise Report read this flag. Bar Item implies Liquor
                Item (2026-11-29): forced on and locked while editBarOn, see handleEditBarToggle and
                the sync effect right after it above. */}
            {printConfig?.qrOrderingEnabled && (
              <Grid size={{ xs: 12 }}>
                <MenuOrderingFields
                  value={editForm}
                  menuItems={menuItems}
                  selfId={editTarget?.id || ''}
                  onChange={(patch) => setEditForm((prev) => ({ ...prev, ...patch }))}
                />
              </Grid>
            )}
            {barModuleEnabled && (
              <Grid size={{ xs: 12, sm: 6 }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center"
                  sx={{ p: 1.5, borderRadius: 2.5, bgcolor: '#FFF3EE', border: '1px solid #FFD5C8', height: '100%' }}>
                  <Box>
                    <Typography sx={{ fontSize: '0.84rem', fontWeight: 700, color: '#0F172A' }}>Liquor Item</Typography>
                    <Typography sx={{ fontSize: '0.74rem', color: '#64748B' }}>
                      {editBarOn ? 'On because Bar Item is on — turn Bar Item off to change this' : 'Counts toward Bar Stock Report & Excise Report'}
                    </Typography>
                  </Box>
                  <Switch checked={editForm.isLiquor} disabled={editBarOn} onChange={(e) => setEditForm((prev) => ({ ...prev, isLiquor: e.target.checked }))} />
                </Stack>
              </Grid>
            )}
            <Grid size={{ xs: 12, sm: 6 }}>
              <Typography
                variant="caption"
                fontWeight={700}
                sx={{ color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px', fontSize: 10, display: 'block', mb: 0.75 }}
              >
                KOT Print Station
              </Typography>
              <TextField
                select
                fullWidth
                value={editForm.kotStation}
                onChange={handleEditFormChange('kotStation')}
                helperText="Which kitchen printer this item's KOT prints to (optional)"
                sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }}
              >
                <MenuItem value="">No station</MenuItem>
                {(printStations || []).map((s) => (
                  <MenuItem key={s.id || s._id} value={s.id || s._id}>
                    {s.name}
                  </MenuItem>
                ))}
              </TextField>
            </Grid>
            {rateOptionsEnabled && !editBarOn && (
              <Grid size={12}>
                <Box sx={{ p: 2, borderRadius: 2.5, border: '1px solid rgba(148,163,184,0.25)', bgcolor: 'rgba(248,250,252,0.7)' }}>
                  <Typography
                    variant="caption"
                    fontWeight={700}
                    sx={{ color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px', fontSize: 10, display: 'block', mb: 1.5 }}
                  >
                    Rate Options (optional — different price for different customer type)
                  </Typography>
                  <Stack spacing={1.5}>
                    {editForm.rateOptions.length === 0 && (
                      <Typography variant="caption" color="text.secondary">
                        No alternate rates — item always bills at the price above.
                      </Typography>
                    )}
                    {editForm.rateOptions.map((opt, idx) => (
                      <Stack key={idx} spacing={0.75} sx={{ p: barModuleEnabled ? 1.25 : 0, borderRadius: 2, bgcolor: barModuleEnabled ? '#FAFAF9' : 'transparent', border: barModuleEnabled ? '1px solid #F1ECE8' : 'none' }}>
                        <Stack direction="row" spacing={1} alignItems="center">
                          <TextField
                            select
                            size="small"
                            placeholder="Category"
                            value={opt.category}
                            onChange={(e) => {
                              const next = editForm.rateOptions.map((o, i) => (i === idx ? { ...o, category: e.target.value } : o));
                              setEditForm((prev) => ({ ...prev, rateOptions: next }));
                            }}
                            sx={{ flex: 1, '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                          >
                            <MenuItem value="">Select category</MenuItem>
                            {(rateCategories || []).map((c) => (
                              <MenuItem key={c.id || c._id} value={c.id || c._id}>
                                {c.name}
                              </MenuItem>
                            ))}
                          </TextField>
                          <TextField
                            size="small"
                            type="number"
                            placeholder="Price"
                            value={opt.price}
                            InputProps={{ startAdornment: <InputAdornment position="start">₹</InputAdornment> }}
                            onChange={(e) => {
                              const next = editForm.rateOptions.map((o, i) => (i === idx ? { ...o, price: e.target.value } : o));
                              setEditForm((prev) => ({ ...prev, rateOptions: next }));
                            }}
                            sx={{ flex: 1, '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                          />
                          <IconButton
                            size="small"
                            color="error"
                            onClick={() => setEditForm((prev) => ({ ...prev, rateOptions: prev.rateOptions.filter((_, i) => i !== idx) }))}
                          >
                            <CloseRoundedIcon fontSize="small" />
                          </IconButton>
                        </Stack>
                        {barModuleEnabled && (
                          <Stack direction="row" spacing={1} alignItems="center">
                            <TextField
                              select
                              size="small"
                              placeholder="Stock item (optional)"
                              value={opt.stockItem || ''}
                              onChange={(e) => {
                                const next = editForm.rateOptions.map((o, i) => (i === idx ? { ...o, stockItem: e.target.value } : o));
                                setEditForm((prev) => ({ ...prev, rateOptions: next }));
                              }}
                              sx={{ flex: 2, '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                            >
                              <MenuItem value="">No stock deduction</MenuItem>
                              {liquorStockItems.map((s) => (
                                <MenuItem key={s.id || s._id} value={s.id || s._id}>
                                  {s.name} ({s.unit})
                                </MenuItem>
                              ))}
                            </TextField>
                            <TextField
                              size="small"
                              type="number"
                              placeholder="Qty per sale"
                              value={opt.consumeQty || ''}
                              disabled={!opt.stockItem}
                              onChange={(e) => {
                                const next = editForm.rateOptions.map((o, i) => (i === idx ? { ...o, consumeQty: e.target.value } : o));
                                setEditForm((prev) => ({ ...prev, rateOptions: next }));
                              }}
                              sx={{ flex: 1, '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                            />
                          </Stack>
                        )}
                      </Stack>
                    ))}
                    <Button
                      size="small"
                      variant="outlined"
                      startIcon={<AddRoundedIcon />}
                      onClick={() => setEditForm((prev) => ({ ...prev, rateOptions: [...prev.rateOptions, { category: '', price: '', stockItem: '', consumeQty: '' }] }))}
                      sx={{ borderRadius: 2, textTransform: 'none', fontSize: 12 }}
                    >
                      Add rate option
                    </Button>
                    {(rateCategories || []).length === 0 && (
                      <Typography variant="caption" color="text.secondary">
                        No rate categories yet — add one via the "Rate Categories" button above.
                      </Typography>
                    )}
                  </Stack>
                </Box>
              </Grid>
            )}
            {barInventoryAllowed && (
              <BarStockSection
                bar={editBar}
                onToggle={handleEditBarToggle}
                onPickItem={fillName(setEditForm, editBar)}
                showNormalPriceWarning={rateOptionsEnabled && !printConfig?.hideNormalPriceWithRateOptionsEnabled}
              />
            )}

            {uomFeatureEnabled && (
              <Grid size={12}>
                <Box sx={{ p: 2, borderRadius: 2.5, border: '1px solid rgba(148,163,184,0.25)', bgcolor: 'rgba(248,250,252,0.7)' }}>
                  <Typography
                    variant="caption"
                    fontWeight={700}
                    sx={{ color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px', fontSize: 10, display: 'block', mb: 1.5 }}
                  >
                    Unit of Measure (UOM)
                  </Typography>
                  <Stack spacing={1.5}>
                    <Stack direction="row" spacing={1.5} alignItems="flex-start">
                      <TextField
                        size="small"
                        label="Base UOM"
                        placeholder="e.g. KG or ML"
                        value={editForm.uom}
                        onChange={handleEditFormChange('uom')}
                        sx={{ flex: 1, '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                        helperText="Primary unit (e.g. KG, ML, Pcs, Packet)"
                      />
                      <Stack direction="row" alignItems="center" spacing={0.5} sx={{ pt: 0.5 }}>
                        <Switch
                          size="small"
                          checked={editForm.allowDecimalQty}
                          onChange={(e) => setEditForm((prev) => ({ ...prev, allowDecimalQty: e.target.checked }))}
                        />
                        <Typography variant="caption" sx={{ color: '#64748b', whiteSpace: 'nowrap' }}>
                          Decimal qty
                        </Typography>
                      </Stack>
                    </Stack>
                    {editForm.uom.trim() && (
                      <Box>
                        <Typography variant="caption" fontWeight={600} sx={{ color: '#64748b', display: 'block', mb: 0.75 }}>
                          Alternate UOMs (conversions from base)
                        </Typography>
                        {editForm.uomConversions.map((conv, idx) => (
                          <Stack key={idx} direction="row" spacing={1} alignItems="center" sx={{ mb: 0.75 }}>
                            <TextField
                              size="small"
                              placeholder="GM"
                              value={conv.label}
                              onChange={(e) => {
                                const newLabel = e.target.value;
                                const autoNatural = getAutoFactor(editForm.uom, newLabel);
                                const next = editForm.uomConversions.map((c, i) =>
                                  i === idx
                                    ? { ...c, label: newLabel, ...(autoNatural !== null ? { unitsPerBase: String(autoNatural) } : {}) }
                                    : c
                                );
                                setEditForm((prev) => ({ ...prev, uomConversions: next }));
                              }}
                              sx={{ flex: 1, '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                            />
                            <TextField
                              size="small"
                              type="number"
                              placeholder="e.g. 1000"
                              value={conv.unitsPerBase}
                              onChange={(e) => {
                                const next = editForm.uomConversions.map((c, i) =>
                                  i === idx ? { ...c, unitsPerBase: e.target.value } : c
                                );
                                setEditForm((prev) => ({ ...prev, uomConversions: next }));
                              }}
                              InputProps={{ inputProps: { step: 'any', min: 0 } }}
                              sx={{ flex: 1, '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                              helperText={`${conv.label || 'alt'} per 1 ${editForm.uom || 'base'}`}
                            />
                            <IconButton
                              size="small"
                              color="error"
                              onClick={() =>
                                setEditForm((prev) => ({ ...prev, uomConversions: prev.uomConversions.filter((_, i) => i !== idx) }))
                              }
                            >
                              <CloseRoundedIcon fontSize="small" />
                            </IconButton>
                          </Stack>
                        ))}
                        <Button
                          size="small"
                          variant="outlined"
                          startIcon={<AddRoundedIcon />}
                          onClick={() =>
                            setEditForm((prev) => ({ ...prev, uomConversions: [...prev.uomConversions, { label: '', unitsPerBase: '' }] }))
                          }
                          sx={{ borderRadius: 2, textTransform: 'none', fontSize: 12 }}
                        >
                          Add alternate UOM
                        </Button>
                      </Box>
                    )}
                  </Stack>
                </Box>
              </Grid>
            )}
            <Grid size={12}>
              <ImageUploadBox image={editForm.image} onPickImage={handleOpenEditImagePicker} onRemoveImage={handleRemoveEditImage} />
            </Grid>
          </Grid>
        </DialogContent>

        <DialogActions sx={{ px: 3, pb: 2.5, gap: 1 }}>
          <Button color="secondary" onClick={handleCloseEditDialog} sx={{ borderRadius: 2.5, textTransform: 'none', fontWeight: 600 }}>
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={handleUpdateMenuItem}
            disabled={mutating || !isEditValid}
            sx={{
              borderRadius: 2.5,
              textTransform: 'none',
              fontWeight: 700,
              px: 3,
              background: 'linear-gradient(135deg, #4f46e5 0%, #6366f1 100%)',
              boxShadow: 'none',
              '&:hover': { background: 'linear-gradient(135deg, #4338ca 0%, #4f46e5 100%)', boxShadow: '0 4px 16px rgba(99,102,241,0.4)' },
              '&:disabled': { background: 'rgba(148,163,184,0.2)', color: 'rgba(0,0,0,0.26)' }
            }}
          >
            {mutating ? 'Updating…' : 'Update Item'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── Rate Categories Dialog (named pricing tiers — Student/Staff/etc.) ── */}
      <Dialog
        open={rateCategoriesDialogOpen}
        onClose={handleCloseRateCategoriesDialog}
        fullWidth
        maxWidth="sm"
        fullScreen={isMobile}
        PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}
      >
        <DialogTitle sx={{ p: 0 }}>
          <Box sx={{ background: 'linear-gradient(135deg, #7C3AED 0%, #5B21B6 100%)', px: 3, py: 2.5 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Stack direction="row" spacing={2} alignItems="center">
                <Box
                  sx={{
                    width: 48,
                    height: 48,
                    borderRadius: 2.5,
                    bgcolor: 'rgba(255,255,255,0.15)',
                    display: 'grid',
                    placeItems: 'center'
                  }}
                >
                  <PriceChangeRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
                </Box>
                <Box>
                  <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>Rate Categories</Typography>
                  <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>
                    Named pricing tiers items can offer, e.g. "Student"
                  </Typography>
                </Box>
              </Stack>
              <IconButton
                size="small"
                onClick={handleCloseRateCategoriesDialog}
                sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}
              >
                <CloseRoundedIcon fontSize="small" />
              </IconButton>
            </Stack>
          </Box>
        </DialogTitle>
        <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
          <Stack spacing={1.5} sx={{ mb: 2.5 }}>
            {(rateCategories || []).length === 0 && (
              <Typography variant="body2" color="text.secondary">
                No rate categories yet — add one below (e.g. "Student", "Staff").
              </Typography>
            )}
            {(rateCategories || []).map((category) => {
              const isEditing = editingRateCategoryId === (category.id || category._id);
              return (
                <Box
                  key={category.id || category._id}
                  sx={{ p: 1.5, borderRadius: 2.5, bgcolor: '#fff', border: '1px solid rgba(148,163,184,0.25)' }}
                >
                  {isEditing ? (
                    <Stack spacing={1.25}>
                      <TextField
                        size="small"
                        fullWidth
                        placeholder="Category name (e.g. Student)"
                        value={editingRateCategoryName}
                        onChange={(e) => setEditingRateCategoryName(e.target.value)}
                      />
                      <Stack direction="row" spacing={1} justifyContent="flex-end" flexWrap="wrap">
                        <Button size="small" color="secondary" onClick={handleCancelEditRateCategory}>
                          Cancel
                        </Button>
                        <Button
                          size="small"
                          variant="contained"
                          startIcon={<CheckRoundedIcon />}
                          disabled={rateCategorySaving}
                          onClick={handleSaveEditRateCategory}
                        >
                          Save
                        </Button>
                      </Stack>
                    </Stack>
                  ) : (
                    <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1} flexWrap="wrap">
                      <Typography sx={{ fontWeight: 700, fontSize: 14 }}>{category.name}</Typography>
                      <Stack direction="row" spacing={0.5}>
                        <IconButton size="small" onClick={() => handleStartEditRateCategory(category)}>
                          <EditRoundedIcon fontSize="small" />
                        </IconButton>
                        <IconButton size="small" color="error" onClick={() => handleDeleteRateCategory(category)}>
                          <DeleteOutlineRoundedIcon fontSize="small" />
                        </IconButton>
                      </Stack>
                    </Stack>
                  )}
                </Box>
              );
            })}
          </Stack>

          <Typography
            variant="caption"
            fontWeight={700}
            sx={{ color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px', fontSize: 10, display: 'block', mb: 0.75 }}
          >
            Add New Category
          </Typography>
          <TextField
            size="small"
            fullWidth
            placeholder="Category name (e.g. Student)"
            value={newRateCategoryName}
            onChange={(e) => setNewRateCategoryName(e.target.value)}
            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
          />
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.75 }}>
            Set the actual price per category on each menu item, in that item's "Rate Options" section.
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
          <Button color="secondary" sx={{ borderRadius: 2 }} onClick={handleCloseRateCategoriesDialog}>
            Close
          </Button>
          <Button
            variant="contained"
            sx={{ borderRadius: 2, px: 3, background: 'linear-gradient(135deg, #7C3AED 0%, #5B21B6 100%)' }}
            disabled={rateCategorySaving || !newRateCategoryName.trim()}
            onClick={handleAddRateCategory}
          >
            Add Category
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── Stock Groups Dialog (HSN + effective-dated GST/VAT %, e.g. "Beverage") ── */}
      <Dialog
        open={stockGroupsDialogOpen}
        onClose={handleCloseStockGroupsDialog}
        fullWidth
        maxWidth="sm"
        fullScreen={isMobile}
        PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}
      >
        <DialogTitle sx={{ p: 0 }}>
          <Box sx={{ background: 'linear-gradient(135deg, #0E7490 0%, #164E63 100%)', px: 3, py: 2.5 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Stack direction="row" spacing={2} alignItems="center">
                <Box
                  sx={{
                    width: 48,
                    height: 48,
                    borderRadius: 2.5,
                    bgcolor: 'rgba(255,255,255,0.15)',
                    display: 'grid',
                    placeItems: 'center'
                  }}
                >
                  <PriceChangeRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
                </Box>
                <Box>
                  <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>Stock Groups</Typography>
                  <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>
                    HSN + GST/VAT % shared by every item assigned to the group
                  </Typography>
                </Box>
              </Stack>
              <IconButton
                size="small"
                onClick={handleCloseStockGroupsDialog}
                sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}
              >
                <CloseRoundedIcon fontSize="small" />
              </IconButton>
            </Stack>
          </Box>
        </DialogTitle>
        <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
          {availableCategoriesToLoad.length > 0 && (
            <Button
              fullWidth
              variant="outlined"
              startIcon={<AddRoundedIcon sx={{ fontSize: 16 }} />}
              onClick={handleOpenLoadCategoriesDialog}
              sx={{ mb: 2, borderRadius: 2, textTransform: 'none', fontWeight: 700, borderStyle: 'dashed' }}
            >
              Load from Existing Menu Categories ({availableCategoriesToLoad.length})
            </Button>
          )}
          <Stack spacing={1.5} sx={{ mb: 2.5 }}>
            {(stockGroups || []).length === 0 && (
              <Typography variant="body2" color="text.secondary">
                No stock groups yet — add one below (e.g. "Beverage", "Bar"), or load from your
                existing menu categories above.
              </Typography>
            )}
            {(stockGroups || []).map((group) => {
              const isEditing = editingStockGroupId === (group.id || group._id);
              const isAddingRate = newRateForGroupId === (group.id || group._id);
              const currentRate = group.rateAsOf != null ? group.rateAsOf : [...(group.rateHistory || [])]
                .filter((r) => new Date(r.effectiveFrom).getTime() <= Date.now())
                .sort((a, b) => new Date(b.effectiveFrom) - new Date(a.effectiveFrom))[0]?.rate;
              return (
                <Box
                  key={group.id || group._id}
                  sx={{ p: 1.5, borderRadius: 2.5, bgcolor: '#fff', border: '1px solid rgba(148,163,184,0.25)' }}
                >
                  {isEditing ? (
                    <Stack spacing={1.25}>
                      <TextField
                        size="small"
                        fullWidth
                        placeholder="Group name (e.g. Beverage)"
                        value={editingStockGroupForm.name}
                        onChange={(e) => setEditingStockGroupForm((prev) => ({ ...prev, name: e.target.value }))}
                      />
                      <Stack direction="row" spacing={1}>
                        <TextField
                          size="small"
                          fullWidth
                          placeholder="HSN"
                          value={editingStockGroupForm.hsn}
                          onChange={(e) => setEditingStockGroupForm((prev) => ({ ...prev, hsn: e.target.value }))}
                        />
                        <TextField
                          select
                          size="small"
                          sx={{ minWidth: 110 }}
                          value={editingStockGroupForm.taxType}
                          onChange={(e) => setEditingStockGroupForm((prev) => ({ ...prev, taxType: e.target.value }))}
                        >
                          <MenuItem value="GST">GST</MenuItem>
                          <MenuItem value="VAT">VAT</MenuItem>
                        </TextField>
                      </Stack>
                      <Typography variant="caption" color="text.secondary">
                        {currentRate != null ? `Current rate: ${currentRate}%. ` : 'No rate set yet. '}
                        Leave blank to only change name/HSN/type, or type a new rate below to set one.
                      </Typography>
                      <Stack direction="row" spacing={1}>
                        <TextField
                          size="small"
                          type="number"
                          label="New Rate %"
                          placeholder="e.g. 12"
                          value={editingStockGroupForm.rate}
                          onChange={(e) => setEditingStockGroupForm((prev) => ({ ...prev, rate: e.target.value }))}
                        />
                        <TextField
                          size="small"
                          type="date"
                          label="Effective From"
                          InputLabelProps={{ shrink: true }}
                          value={editingStockGroupForm.effectiveFrom}
                          onChange={(e) => setEditingStockGroupForm((prev) => ({ ...prev, effectiveFrom: e.target.value }))}
                        />
                      </Stack>
                      <Stack direction="row" spacing={1} justifyContent="flex-end" flexWrap="wrap">
                        <Button size="small" color="secondary" onClick={handleCancelEditStockGroup}>
                          Cancel
                        </Button>
                        <Button
                          size="small"
                          variant="contained"
                          startIcon={<CheckRoundedIcon />}
                          disabled={stockGroupSaving}
                          onClick={() => handleSaveEditStockGroup(group)}
                        >
                          Save
                        </Button>
                      </Stack>
                    </Stack>
                  ) : isAddingRate ? (
                    <Stack spacing={1.25}>
                      <Typography variant="caption" fontWeight={700} color="text.secondary">
                        New rate for "{group.name}" — old bills keep their own date's rate
                      </Typography>
                      <Stack direction="row" spacing={1}>
                        <TextField
                          size="small"
                          type="number"
                          label="Rate %"
                          value={newRateForGroup.rate}
                          onChange={(e) => setNewRateForGroup((prev) => ({ ...prev, rate: e.target.value }))}
                        />
                        <TextField
                          size="small"
                          type="date"
                          label="Effective From"
                          InputLabelProps={{ shrink: true }}
                          value={newRateForGroup.effectiveFrom}
                          onChange={(e) => setNewRateForGroup((prev) => ({ ...prev, effectiveFrom: e.target.value }))}
                        />
                      </Stack>
                      <Stack direction="row" spacing={1} justifyContent="flex-end" flexWrap="wrap">
                        <Button size="small" color="secondary" onClick={handleCancelNewRate}>
                          Cancel
                        </Button>
                        <Button
                          size="small"
                          variant="contained"
                          startIcon={<CheckRoundedIcon />}
                          disabled={stockGroupSaving}
                          onClick={() => handleSaveNewRate(group)}
                        >
                          Save Rate
                        </Button>
                      </Stack>
                    </Stack>
                  ) : (
                    <>
                      <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1} flexWrap="wrap">
                        <Box>
                          <Typography sx={{ fontWeight: 700, fontSize: 14 }}>{group.name}</Typography>
                          <Typography variant="caption" color="text.secondary">
                            HSN {group.hsn || '—'} · {group.taxType || 'GST'}
                            {currentRate != null ? ` · ${currentRate}% (current)` : ' · no rate yet'}
                          </Typography>
                        </Box>
                        <Stack direction="row" spacing={0.5}>
                          {(group.rateHistory || []).length > 0 && (
                            <Button
                              size="small"
                              startIcon={<HistoryRoundedIcon sx={{ fontSize: 14 }} />}
                              endIcon={
                                <ExpandMoreRoundedIcon
                                  fontSize="small"
                                  sx={{
                                    transform: expandedRateHistoryId === (group.id || group._id) ? 'rotate(180deg)' : 'none',
                                    transition: 'transform 0.15s',
                                  }}
                                />
                              }
                              onClick={() => setExpandedRateHistoryId((prev) =>
                                prev === (group.id || group._id) ? null : (group.id || group._id)
                              )}
                              sx={{ textTransform: 'none', fontSize: 12 }}
                            >
                              Rate History
                            </Button>
                          )}
                          <Button size="small" onClick={() => handleStartNewRate(group)} sx={{ textTransform: 'none', fontSize: 12 }}>
                            New Rate
                          </Button>
                          <IconButton size="small" onClick={() => handleStartEditStockGroup(group)}>
                            <EditRoundedIcon fontSize="small" />
                          </IconButton>
                          <IconButton size="small" color="error" onClick={() => handleDeleteStockGroup(group)}>
                            <DeleteOutlineRoundedIcon fontSize="small" />
                          </IconButton>
                        </Stack>
                      </Stack>
                      <Collapse in={expandedRateHistoryId === (group.id || group._id)} timeout="auto" unmountOnExit>
                        <Stack spacing={0.5} sx={{ mt: 1.25, pt: 1.25, borderTop: '1px dashed rgba(148,163,184,0.35)' }}>
                          {[...(group.rateHistory || [])]
                            .sort((a, b) => new Date(b.effectiveFrom) - new Date(a.effectiveFrom))
                            .map((entry, idx) => {
                              const isCurrentEntry = new Date(entry.effectiveFrom).getTime()
                                === new Date(
                                  [...(group.rateHistory || [])]
                                    .filter((r) => new Date(r.effectiveFrom).getTime() <= Date.now())
                                    .sort((a, b) => new Date(b.effectiveFrom) - new Date(a.effectiveFrom))[0]?.effectiveFrom || 0
                                ).getTime();
                              return (
                                <Stack
                                  key={`${entry.effectiveFrom}-${idx}`}
                                  direction="row"
                                  alignItems="center"
                                  justifyContent="space-between"
                                  sx={{ px: 1, py: 0.5, borderRadius: 1.5, bgcolor: isCurrentEntry ? 'primary.lighter' : 'transparent' }}
                                >
                                  <Typography variant="caption" sx={{ fontWeight: isCurrentEntry ? 700 : 500 }}>
                                    {entry.rate}%
                                  </Typography>
                                  <Typography variant="caption" color="text.secondary">
                                    Effective from {new Date(entry.effectiveFrom).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                                    {isCurrentEntry ? ' (current)' : ''}
                                    {entry.changedBy?.name ? ` · by ${entry.changedBy.name}` : ''}
                                  </Typography>
                                </Stack>
                              );
                            })}
                        </Stack>
                      </Collapse>
                    </>
                  )}
                </Box>
              );
            })}
          </Stack>

          <Typography
            variant="caption"
            fontWeight={700}
            sx={{ color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px', fontSize: 10, display: 'block', mb: 0.75 }}
          >
            Add New Stock Group
          </Typography>
          <Stack spacing={1.25}>
            <TextField
              size="small"
              fullWidth
              placeholder="Group name (e.g. Beverage)"
              value={newStockGroup.name}
              onChange={(e) => setNewStockGroup((prev) => ({ ...prev, name: e.target.value }))}
              sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
            />
            <Stack direction="row" spacing={1}>
              <TextField
                size="small"
                fullWidth
                placeholder="HSN (e.g. 2202)"
                value={newStockGroup.hsn}
                onChange={(e) => setNewStockGroup((prev) => ({ ...prev, hsn: e.target.value }))}
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
              />
              <TextField
                select
                size="small"
                sx={{ minWidth: 110, '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                value={newStockGroup.taxType}
                onChange={(e) => setNewStockGroup((prev) => ({ ...prev, taxType: e.target.value }))}
              >
                <MenuItem value="GST">GST</MenuItem>
                <MenuItem value="VAT">VAT</MenuItem>
              </TextField>
            </Stack>
            <Stack direction="row" spacing={1}>
              <TextField
                size="small"
                fullWidth
                type="number"
                label="Rate %"
                value={newStockGroup.rate}
                onChange={(e) => setNewStockGroup((prev) => ({ ...prev, rate: e.target.value }))}
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
              />
              <TextField
                size="small"
                fullWidth
                type="date"
                label="Effective From"
                InputLabelProps={{ shrink: true }}
                value={newStockGroup.effectiveFrom}
                onChange={(e) => setNewStockGroup((prev) => ({ ...prev, effectiveFrom: e.target.value }))}
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
              />
            </Stack>
          </Stack>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.75 }}>
            Assign items to a group from the item's Add/Edit dialog — editing a group's rate here only affects bills dated on or after its "Effective From" date.
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
          <Button color="secondary" sx={{ borderRadius: 2 }} onClick={handleCloseStockGroupsDialog}>
            Close
          </Button>
          <Button
            variant="contained"
            sx={{ borderRadius: 2, px: 3, background: 'linear-gradient(135deg, #0E7490 0%, #164E63 100%)' }}
            disabled={stockGroupSaving || !newStockGroup.name.trim() || !newStockGroup.effectiveFrom || newStockGroup.rate === ''}
            onClick={handleAddStockGroup}
          >
            Add Group
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── Load Stock Groups from existing menu categories ─────────────────── */}
      <Dialog
        open={loadCategoriesDialogOpen}
        onClose={handleCloseLoadCategoriesDialog}
        fullWidth
        maxWidth="xs"
        fullScreen={isMobile}
        PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}
      >
        <DialogTitle sx={{ p: 0 }}>
          <Box sx={{ background: 'linear-gradient(135deg, #0E7490 0%, #164E63 100%)', px: 3, py: 2.5 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Box>
                <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>Load from Categories</Typography>
                <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>
                  Creates a Stock Group per selected category — no HSN/rate yet, no items
                  assigned, nothing changes until you fill each one in.
                </Typography>
              </Box>
              <IconButton
                size="small"
                onClick={handleCloseLoadCategoriesDialog}
                sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}
              >
                <CloseRoundedIcon fontSize="small" />
              </IconButton>
            </Stack>
          </Box>
        </DialogTitle>
        <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
          <Stack spacing={1}>
            {availableCategoriesToLoad.map((label) => (
              <Stack
                key={label}
                direction="row"
                alignItems="center"
                spacing={1.5}
                onClick={() => handleToggleCategoryToLoad(label)}
                sx={{
                  p: 1.25,
                  borderRadius: 2,
                  bgcolor: '#fff',
                  border: '1px solid',
                  borderColor: selectedCategoriesToLoad.includes(label) ? '#0E7490' : 'rgba(148,163,184,0.25)',
                  cursor: 'pointer'
                }}
              >
                <Checkbox
                  size="small"
                  checked={selectedCategoriesToLoad.includes(label)}
                  onChange={() => handleToggleCategoryToLoad(label)}
                  onClick={(e) => e.stopPropagation()}
                />
                <Typography sx={{ fontWeight: 700, fontSize: 14 }}>{label}</Typography>
              </Stack>
            ))}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
          <Button color="secondary" sx={{ borderRadius: 2 }} onClick={handleCloseLoadCategoriesDialog}>
            Cancel
          </Button>
          <Button
            variant="contained"
            sx={{ borderRadius: 2, px: 3, background: 'linear-gradient(135deg, #0E7490 0%, #164E63 100%)' }}
            disabled={loadingCategories || !selectedCategoriesToLoad.length}
            onClick={handleLoadSelectedCategories}
          >
            {loadingCategories ? 'Creating…' : `Create ${selectedCategoriesToLoad.length || ''} Group(s)`}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── Delete confirmation dialog ────────────────────────────────────── */}
      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        maxWidth="xs"
        fullWidth
        PaperProps={{ sx: { borderRadius: 3.5, overflow: 'hidden' } }}
      >
        <Box sx={{ background: 'linear-gradient(135deg, #dc2626 0%, #ef4444 100%)', px: 3, py: 2.5 }}>
          <Stack direction="row" spacing={1.5} alignItems="center">
            <Box
              sx={{
                width: 36,
                height: 36,
                borderRadius: 2,
                bgcolor: 'rgba(255,255,255,0.18)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <DeleteOutlineRoundedIcon sx={{ color: '#fff', fontSize: 20 }} />
            </Box>
            <Box>
              <Typography variant="h6" fontWeight={800} sx={{ color: '#fff', lineHeight: 1.2 }}>
                Remove Menu Item
              </Typography>
              <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.75)' }}>
                This action cannot be undone
              </Typography>
            </Box>
          </Stack>
        </Box>
        <DialogContent sx={{ pt: 2.5, pb: 1 }}>
          <Box sx={{ p: 1.75, borderRadius: 2.5, bgcolor: 'rgba(239,68,68,0.05)', border: '1px solid rgba(239,68,68,0.15)', mb: 1.5 }}>
            <Stack direction="row" spacing={1.5} alignItems="center">
              <Box
                sx={{
                  width: 40,
                  height: 40,
                  borderRadius: 2,
                  bgcolor: 'rgba(249,115,22,0.1)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  overflow: 'hidden'
                }}
              >
                {deleteTarget?.image ? (
                  <Box component="img" src={deleteTarget.image} sx={{ width: 40, height: 40, objectFit: 'cover' }} />
                ) : (
                  <RestaurantRoundedIcon sx={{ color: '#F97316', fontSize: 20 }} />
                )}
              </Box>
              <Box sx={{ minWidth: 0 }}>
                <Typography variant="subtitle2" fontWeight={700} noWrap>
                  {deleteTarget?.name}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {deleteTarget?.categoryLabel} · ₹{deleteTarget?.price}
                </Typography>
              </Box>
            </Stack>
          </Box>
          <Typography variant="body2" color="text.secondary">
            Are you sure you want to permanently remove this item from the menu?
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 2.5, pb: 2.5, gap: 1 }}>
          <Button
            variant="outlined"
            color="inherit"
            disabled={deleting}
            onClick={() => setDeleteTarget(null)}
            sx={{
              borderRadius: 2.5,
              textTransform: 'none',
              fontWeight: 600,
              flex: 1,
              borderColor: 'rgba(148,163,184,0.35)',
              color: '#475569'
            }}
          >
            Cancel
          </Button>
          <Button
            variant="contained"
            color="error"
            disabled={deleting}
            onClick={handleDeleteMenuItem}
            startIcon={deleting ? null : <DeleteOutlineRoundedIcon sx={{ fontSize: 16 }} />}
            sx={{ borderRadius: 2.5, textTransform: 'none', fontWeight: 700, flex: 1, boxShadow: 'none', '&:hover': { boxShadow: 'none' } }}
          >
            {deleting ? 'Removing…' : 'Remove Item'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── Description View Dialog ──────────────────────────────────────── */}
      <Dialog
        open={Boolean(viewTarget)}
        onClose={() => setViewTarget(null)}
        maxWidth="xs"
        fullWidth
        PaperProps={{ sx: { borderRadius: 3.5, overflow: 'hidden' } }}
      >
        <Box sx={{ background: 'linear-gradient(135deg, #0ea5e9 0%, #38bdf8 100%)', px: 3, py: 2.5 }}>
          <Stack direction="row" spacing={1.5} alignItems="center">
            <Box
              sx={{
                width: 36,
                height: 36,
                borderRadius: 2,
                bgcolor: 'rgba(255,255,255,0.18)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <VisibilityRoundedIcon sx={{ color: '#fff', fontSize: 20 }} />
            </Box>
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="h6" fontWeight={800} sx={{ color: '#fff', lineHeight: 1.2 }} noWrap>
                {viewTarget?.name}
              </Typography>
              <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.75)' }}>
                {viewTarget?.categoryLabel} · ₹{viewTarget?.price}
              </Typography>
            </Box>
          </Stack>
        </Box>
        <DialogContent sx={{ pt: 2.5, pb: 2 }}>
          <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.7, whiteSpace: 'pre-wrap' }}>
            {viewTarget?.description || '—'}
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 2.5, pb: 2 }}>
          <Button
            variant="contained"
            onClick={() => setViewTarget(null)}
            sx={{ borderRadius: 2.5, textTransform: 'none', fontWeight: 700, bgcolor: '#0ea5e9', '&:hover': { bgcolor: '#0284c7' } }}
          >
            Close
          </Button>
        </DialogActions>
      </Dialog>

      {sectionBillEnabled && (
        <BillSectionsDialog open={billSectionsOpen} onClose={() => setBillSectionsOpen(false)} menuItems={menuItems || []} />
      )}

      {excelImportEnabled && (
        <MenuExcelImportDialog
          open={excelImportOpen}
          onClose={() => setExcelImportOpen(false)}
          onImported={() => dispatch(fetchRestaurantData())}
          barAllowed={barInventoryAllowed && rateOptionsEnabled}
        />
      )}

      {comboDialog && (
        <MenuCombosDialog
          startWith={comboDialog.startWith}
          menuItems={menuItems}
          printStations={printStations || []}
          stockGroups={stockGroups || []}
          showShortName={kotShortNameEnabled}
          showItemCode={itemCodeEnabled}
          onClose={() => setComboDialog(null)}
          onDelete={setDeleteTarget}
          onNotify={(message) => setSnackbar({ open: true, message, severity: 'success' })}
        />
      )}

      {/* ── Snackbar ──────────────────────────────────────────────────────── */}
      <Snackbar
        open={snackbar.open}
        autoHideDuration={3000}
        onClose={() => setSnackbar((prev) => ({ ...prev, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      >
        <MuiAlert
          onClose={() => setSnackbar((prev) => ({ ...prev, open: false }))}
          severity={snackbar.severity}
          variant="filled"
          sx={{ borderRadius: 2.5, fontWeight: 600 }}
        >
          {snackbar.message}
        </MuiAlert>
      </Snackbar>
    </Box>
  );
}
