import { useEffect, useState } from 'react';
import PropTypes from 'prop-types';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormHelperText from '@mui/material/FormHelperText';
import Switch from '@mui/material/Switch';
import Grid from '@mui/material/Grid';
import IconButton from '@mui/material/IconButton';
import InputLabel from '@mui/material/InputLabel';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import Alert from '@mui/material/Alert';
import Stack from '@mui/material/Stack';

import { IconX } from '@tabler/icons-react';

import axios from '../../utils/axios';

const PLANS = [
  { value: 'restaurant', label: 'Restaurant', modules: ['restaurant', 'pos', 'staff', 'reports'] },
  { value: 'takeaway', label: 'Take Away', modules: ['takeaway', 'pos', 'reports'] },
  { value: 'restaurant-takeaway', label: 'Restaurant + Take Away', modules: ['restaurant', 'takeaway', 'pos', 'staff', 'reports'] },
  { value: 'hotel-restaurant', label: 'Hotel + Restaurant', modules: ['hotel', 'restaurant', 'pos', 'staff', 'reports'] },
  { value: 'hotel-restaurant-banquet', label: 'Hotel + Restaurant + Banquet', modules: ['hotel', 'restaurant', 'banquet', 'pos', 'staff', 'reports'] },
  { value: 'hotel-banquet', label: 'Hotel + Banquet', modules: ['hotel', 'restaurant', 'banquet', 'pos', 'staff', 'reports'] },
  { value: 'full', label: 'Full (All Modules)', modules: ['hotel', 'restaurant', 'takeaway', 'banquet', 'pos', 'staff', 'reports'] },
  { value: 'sweet-shop', label: 'Sweet Shop', modules: ['sweet-shop', 'takeaway', 'pos', 'reports'] },
  { value: 'bar-shop', label: 'Bar Shop', modules: ['bar-shop', 'takeaway', 'pos', 'reports'] },
  { value: 'restaurant-bar-shop', label: 'Restaurant + Bar Shop', modules: ['restaurant', 'bar-shop', 'takeaway', 'pos', 'staff', 'reports'] }
];

const INITIAL = {
  name: '',
  tenantId: '',
  domain: '',
  plan: 'restaurant',
  contactEmail: '',
  contactPhone: '',
  contactAddress: '',
  adminName: '',
  adminEmail: '',
  adminPhone: '',
  adminPassword: '',
  printName: '',
  printAddress: '',
  printCity: '',
  printTel: '',
  printGstin: '',
  gstRegistered: false,
  vatRegistered: false,
  // Tally sync (2026-08-18) — off by default, same as the other opt-in Tally-related toggles.
  advanceGstAdjustEnabled: false,
  // Item UOM (2026-08-19) — off by default, same opt-in pattern as every other toggle here.
  itemUomEnabled: false,
  // Restaurant Inventory — Store/Allotment/Consumption (2026-08-27) — independent per-tenant
  // switch, separate from the 'restaurant' plan module. Off by default like every other toggle.
  restaurantInventoryEnabled: false,
  barInventoryEnabled: false,
  kitchenInventoryEnabled: false,
  puffInventoryEnabled: false,
  inventoryTransferEnabled: false,
  // Menu Item Portion Control + Master data (Company/Stock Item/Location masters), 2026-08-29 —
  // independent per-tenant switch, off by default like every other toggle here.
  portionControlEnabled: false,
  // Restaurant Inventory REAL ledger (2026-08-29) — separate from restaurantInventoryEnabled;
  // narrower switch deciding whether the Store/Allotment/Consumption/Reports tabs run on real
  // persisted data or their original dummy sample rows. Off by default.
  restaurantInventoryLedgerEnabled: false,
  whiteBillEnabled: false,
  eventEnabled: false,
  onAccountEnabled: false,
  additionalGuestNamesOnBillEnabled: false,
  ncEnabled: false,
  kotShortNameEnabled: false,
  hideHsnOnBillEnabled: false,
  wbtdclBillFormatEnabled: false,
  paymentQrEnabled: false,
  paymentUpiId: '',
  reviewQrEnabled: false,
  reviewQrLinkEnabled: false,
  reviewQrLink: '',
  staffDiscountEnabled: false,
  staffDiscountPercent: '',
  modifiedBillsReportEnabled: false,
  billRemarkPopupEnabled: false,
  discountReportEnabled: false,
  comboEnabled: false,
  printAgentEnabled: false,
  billDiscountEditEnabled: false,
  barItemsHiddenFromKdsEnabled: false,
  sectionBillEnabled: false,
  billCopyMarkEnabled: false,
  barSubCategoryEnabled: false,
  menuExcelImportEnabled: false,
  compactBillHeaderEnabled: false,
  allItemSalesReportEnabled: false,
  compactKotEnabled: false,
  compactKotDaySerialEnabled: false,
  botEnabled: false,
  qrOrderingEnabled: false,
  billVerifyEnabled: false,
  separateBarBillEnabled: false,
plainBarBillEnabled: false,
  birthdayOfferEnabled: false,
  onlineOrdersEnabled: false,
  happyHourEnabled: false,
  happyHourGraceEnabled: false,
  happyHourGraceMinutes: 10,
  happyHourRuleOrderTimeEnabled: true,
  happyHourRuleOpenTableEnabled: true,
  happyHourRuleBillTimeEnabled: true,
  modifiedKotReportEnabled: false,
  kotRemarkPopupEnabled: false,
  discountReasonMandatory: false,
  enforceCompanyMaster: false,
  cardUpiDetailsMandatory: false,
  paxMandatoryOnKotEnabled: false,
  // Defaults to true (not false like the other feature toggles) — Copy KOT was universal
  // behavior before this flag existed, so "on" is the expected default for a new company too;
  // super admin can consciously switch it off per-client.
  copyKotEnabled: true,
  // Bar-category items stay hidden from Dine-in tables by default — same "off unless the
  // client asks" default as the other new opt-in toggles (not Copy KOT, which was universal).
  dineInBarMenuEnabled: false,
  // Defaults to true (not false) — Bar has always shown Dining items unconditionally, so "on"
  // is the expected default for a new company too, same reasoning as Copy KOT.
  barDineInMenuEnabled: true,
  // Take Away/Delivery hide Bar-category items by default, same "off unless the client asks"
  // default as dineInBarMenuEnabled above.
  takeawayBarMenuEnabled: false,
  // Defaults to true — the Guest Declaration paragraph is expected on every Registration
  // Card by default, same reasoning as barDineInMenuEnabled/serviceChargeEnabled above.
  guestDeclarationEnabled: true,
  guestDeclarationText: '',
  // Reservation Confirmation Slip's Terms & Conditions (2026-08-17) — same reasoning as
  // guestDeclarationEnabled above: expected on by default, printed text left blank so the
  // server's DEFAULT_RESERVATION_TERMS_TEXT fallback applies until edited.
  reservationTermsEnabled: true,
  reservationTermsText: '',
  // Company header (name/address/GSTIN block) alignment on hotel & banquet printed
  // documents — 'center' matches the hardcoded look every tenant had before this field
  // existed.
  headerAlignment: 'center',
  // Print Logo (2026-08-12) — brand-new capability, defaults false like dineInBarMenuEnabled
  // above (opt-in), not the already-existing-feature true-default pattern.
  printLogoEnabled: false,
  logoSize: 'medium',
  // A4 PDF logo has its own independent on/off switch (2026-08-20) — a tenant can want the logo
  // on the formal A4 letterhead but not the thermal receipt, or vice versa.
  a4LogoEnabled: false,
  // Where the logo sits on full-page A4 bills/invoices once a4LogoEnabled is on — default
  // 'left', standard letterhead corner placement, independent of headerAlignment above (which
  // only moves the text block).
  a4LogoPosition: 'left',
  itemCodeEnabled: false,
  // Defaults to true — Service Charge is a feature every existing tenant already has
  // unconditionally, same reasoning as barDineInMenuEnabled above.
  serviceChargeEnabled: true,
  serviceChargePercent: 0,
  // Document numbering prefixes (brain.md §28) — defaults match every existing tenant's
  // hardcoded bill-number format, so leaving these untouched produces the same numbers a brand
  // new company would have gotten before this feature existed.
  restaurantBillPrefix: 'SO',
  hotelBillPrefix: 'HTL',
  otherServicesPrefix: 'SVC',
  bookingPrefix: 'BK',
  banquetPrefix: 'BQT',
  // "full" ("26-27") or "short" ("26") — one shared setting for all document types (brain.md §28.6).
  fyFormat: 'full',
  // Separate Bar Bill sequence (2026-08-01, brain.md §28.12) — opt-in, off by default.
  separateBarBillSequence: false,
  barBillPrefix: 'BAR',
  printFssai: '',
  printTagline: '',
  printStateName: '',
  printStateCode: '',
  printEmail: '',
  groupId: ''
};

function slugify(str) {
  return str
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '');
}

function Field({ label, name, value, onChange, error, required, type = 'text', placeholder, multiline, rows, disabled }) {
  return (
    <TextField
      fullWidth
      size="small"
      label={label}
      name={name}
      value={value}
      onChange={onChange}
      error={Boolean(error)}
      helperText={error}
      required={required}
      type={type}
      placeholder={placeholder}
      multiline={multiline}
      rows={rows}
      disabled={disabled}
    />
  );
}

export default function CreateCompanyDialog({ open, onClose, onCreated }) {
  const [form, setForm] = useState(INITIAL);
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState('');
  const [groups, setGroups] = useState([]);

  const selectedPlan = PLANS.find((p) => p.value === form.plan) || PLANS[0];

  useEffect(() => {
    if (!open) return;
    axios.get('/api/v1/super-admin/groups').then((res) => setGroups(res.data.data || [])).catch(() => setGroups([]));
  }, [open]);

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    const newValue = type === 'checkbox' ? checked : value;
    setForm((f) => {
      const next = { ...f, [name]: newValue };
      // Kitchen/Puff Inventory are filled only by transfers: turning Transfer off turns them off,
      // turning either of them on turns Transfer on.
      if (name === 'inventoryTransferEnabled' && !newValue) { next.kitchenInventoryEnabled = false; next.puffInventoryEnabled = false; }
      if ((name === 'kitchenInventoryEnabled' || name === 'puffInventoryEnabled') && newValue) next.inventoryTransferEnabled = true;
      // Auto-derive tenantId from name
      if (name === 'name' && !f.tenantId) {
        next.tenantId = slugify(value);
      }
      return next;
    });
    setErrors((er) => ({ ...er, [name]: '' }));
    setApiError('');
  };

  const validate = () => {
    const e = {};
    if (!form.name.trim()) e.name = 'Company name is required';
    if (!form.tenantId.trim()) e.tenantId = 'Tenant ID is required';
    if (!/^[a-z0-9-]+$/.test(form.tenantId)) e.tenantId = 'Only lowercase letters, numbers, hyphens';
    if (!form.adminPassword || form.adminPassword.length < 6) e.adminPassword = 'Minimum 6 characters';
    if (!form.adminName.trim()) e.adminName = 'Admin name is required';
    if (!form.adminEmail && !form.adminPhone) {
      e.adminEmail = 'Email or phone is required';
      e.adminPhone = 'Email or phone is required';
    }
    return e;
  };

  const handleSubmit = async () => {
    const e = validate();
    if (Object.keys(e).length) {
      setErrors(e);
      return;
    }

    setLoading(true);
    setApiError('');
    try {
      await axios.post('/api/v1/super-admin/companies', {
        name: form.name.trim(),
        tenantId: form.tenantId.trim(),
        domain: form.domain.trim() || `${form.tenantId}.restrohub.tallyaddons.in`,
        plan: form.plan,
        contact: {
          email: form.contactEmail || undefined,
          phone: form.contactPhone || undefined,
          address: form.contactAddress || undefined
        },
        gstRegistered: form.gstRegistered,
        vatRegistered: form.vatRegistered,
        advanceGstAdjustEnabled: form.advanceGstAdjustEnabled,
        itemUomEnabled: form.itemUomEnabled,
        restaurantInventoryEnabled: form.restaurantInventoryEnabled,
        barInventoryEnabled: form.barInventoryEnabled,
        kitchenInventoryEnabled: form.kitchenInventoryEnabled,
        puffInventoryEnabled: form.puffInventoryEnabled,
        inventoryTransferEnabled: form.inventoryTransferEnabled,
        portionControlEnabled: form.portionControlEnabled,
        restaurantInventoryLedgerEnabled: form.restaurantInventoryLedgerEnabled,
        whiteBillEnabled: form.whiteBillEnabled,
        eventEnabled: form.eventEnabled,
        onAccountEnabled: form.onAccountEnabled,
        additionalGuestNamesOnBillEnabled: form.additionalGuestNamesOnBillEnabled,
        ncEnabled: form.ncEnabled,
        kotShortNameEnabled: form.kotShortNameEnabled,
        hideHsnOnBillEnabled: form.hideHsnOnBillEnabled,
        wbtdclBillFormatEnabled: form.wbtdclBillFormatEnabled,
        paymentQrEnabled: form.paymentQrEnabled,
        paymentUpiId: form.paymentUpiId,
        reviewQrEnabled: form.reviewQrEnabled,
        reviewQrLinkEnabled: form.reviewQrLinkEnabled,
        reviewQrLink: form.reviewQrLink,
        staffDiscountEnabled: form.staffDiscountEnabled,
        staffDiscountPercent: form.staffDiscountPercent !== '' ? Number(form.staffDiscountPercent) : 0,
        modifiedBillsReportEnabled: form.modifiedBillsReportEnabled,
        billRemarkPopupEnabled: form.billRemarkPopupEnabled,
        discountReportEnabled: form.discountReportEnabled,
        comboEnabled: form.comboEnabled,
        printAgentEnabled: form.printAgentEnabled,
        billDiscountEditEnabled: form.billDiscountEditEnabled,
        barItemsHiddenFromKdsEnabled: form.barItemsHiddenFromKdsEnabled,
        sectionBillEnabled: form.sectionBillEnabled,
        billCopyMarkEnabled: form.billCopyMarkEnabled,
        barSubCategoryEnabled: form.barSubCategoryEnabled,
        menuExcelImportEnabled: form.menuExcelImportEnabled,
        compactBillHeaderEnabled: form.compactBillHeaderEnabled,
        allItemSalesReportEnabled: form.allItemSalesReportEnabled,
        compactKotEnabled: form.compactKotEnabled,
        compactKotDaySerialEnabled: form.compactKotDaySerialEnabled,
        botEnabled: form.botEnabled,
        qrOrderingEnabled: form.qrOrderingEnabled,
        billVerifyEnabled: form.billVerifyEnabled,
        separateBarBillEnabled: form.separateBarBillEnabled,
        plainBarBillEnabled: form.plainBarBillEnabled,
        birthdayOfferEnabled: form.birthdayOfferEnabled,
        onlineOrdersEnabled: form.onlineOrdersEnabled,
        happyHourEnabled: form.happyHourEnabled,
        happyHourGraceEnabled: form.happyHourGraceEnabled,
        happyHourRuleOrderTimeEnabled: form.happyHourRuleOrderTimeEnabled,
        happyHourRuleOpenTableEnabled: form.happyHourRuleOpenTableEnabled,
        happyHourRuleBillTimeEnabled: form.happyHourRuleBillTimeEnabled,
        happyHourGraceMinutes: Number(form.happyHourGraceMinutes) || 10,
        modifiedKotReportEnabled: form.modifiedKotReportEnabled,
        kotRemarkPopupEnabled: form.kotRemarkPopupEnabled,
        discountReasonMandatory: form.discountReasonMandatory,
        enforceCompanyMaster: form.enforceCompanyMaster,
        cardUpiDetailsMandatory: form.cardUpiDetailsMandatory,
        paxMandatoryOnKotEnabled: form.paxMandatoryOnKotEnabled,
        copyKotEnabled: form.copyKotEnabled,
        dineInBarMenuEnabled: form.dineInBarMenuEnabled,
        barDineInMenuEnabled: form.barDineInMenuEnabled,
        takeawayBarMenuEnabled: form.takeawayBarMenuEnabled,
        guestDeclarationEnabled: form.guestDeclarationEnabled,
        itemCodeEnabled: form.itemCodeEnabled,
        serviceChargeEnabled: form.serviceChargeEnabled,
        serviceChargePercent: form.serviceChargePercent !== '' ? Number(form.serviceChargePercent) : 0,
        numberingConfig: {
          restaurantBillPrefix: form.restaurantBillPrefix.trim() || 'SO',
          hotelBillPrefix: form.hotelBillPrefix.trim() || 'HTL',
          otherServicesPrefix: form.otherServicesPrefix.trim() || 'SVC',
          bookingPrefix: form.bookingPrefix.trim() || 'BK',
          banquetPrefix: form.banquetPrefix.trim() || 'BQT',
          fyFormat: form.fyFormat === 'short' ? 'short' : form.fyFormat === 'none' ? 'none' : 'full',
          separateBarBillSequence: form.separateBarBillSequence,
          barBillPrefix: form.barBillPrefix.trim() || 'BAR',
        },
        groupId: form.groupId || undefined,
        printConfig: {
          name: form.printName || form.name,
          address: form.printAddress || form.contactAddress || '',
          city: form.printCity || '',
          tel: form.printTel || form.contactPhone || '',
          gstin: form.printGstin || '',
          fssai: form.printFssai || '',
          tagline: form.printTagline || '',
          stateName: form.printStateName || '',
          stateCode: form.printStateCode || '',
          email: form.printEmail || form.contactEmail || '',
          headerAlignment: form.headerAlignment || 'center',
          printLogoEnabled: form.printLogoEnabled === true,
          logoSize: form.logoSize || 'medium',
          a4LogoEnabled: form.a4LogoEnabled === true,
          a4LogoPosition: form.a4LogoPosition || 'left',
          // Omitted (not sent as '') when blank so the Tenant schema's own default text
          // fills in — matches the wording pre-filled in EditCompanyDialog for existing
          // tenants (server/utils/printConfigDefaults.js).
          guestDeclarationText: form.guestDeclarationText.trim() || undefined,
          reservationTermsEnabled: form.reservationTermsEnabled,
          reservationTermsText: form.reservationTermsText.trim() || undefined
        },
        defaultUser: {
          name: form.adminName.trim(),
          email: form.adminEmail || undefined,
          phone: form.adminPhone || undefined,
          password: form.adminPassword,
          role: 'super-admin'
        }
      });

      setForm(INITIAL);
      setErrors({});
      onCreated();
      onClose();
    } catch (err) {
      setApiError(err?.message || 'Failed to create company. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleClose = () => {
    if (loading) return;
    setForm(INITIAL);
    setErrors({});
    setApiError('');
    onClose();
  };

  return (
    <Dialog open={open} onClose={handleClose} maxWidth="md" fullWidth PaperProps={{ sx: { borderRadius: 3 } }}>
      <DialogTitle sx={{ pb: 1 }}>
        <Stack direction="row" alignItems="center" justifyContent="space-between">
          <Box>
            <Typography variant="h4" fontWeight={700}>
              New Company
            </Typography>
            <Typography variant="body2" color="text.secondary" mt={0.25}>
              Provision a new client with their admin account
            </Typography>
          </Box>
          <IconButton onClick={handleClose} size="small" disabled={loading}>
            <IconX size={18} />
          </IconButton>
        </Stack>
      </DialogTitle>

      <Divider />

      <DialogContent sx={{ pt: 3 }}>
        {apiError && (
          <Alert severity="error" sx={{ mb: 2, borderRadius: 2 }}>
            {apiError}
          </Alert>
        )}

        {/* Company info */}
        <Typography
          variant="subtitle2"
          fontWeight={700}
          color="text.secondary"
          mb={1.5}
          textTransform="uppercase"
          letterSpacing={0.8}
          fontSize={11}
        >
          Company Info
        </Typography>
        <Grid container spacing={2} mb={3}>
          <Grid size={{ xs: 12, sm: 6 }}>
            <Field label="Company Name" name="name" value={form.name} onChange={handleChange} error={errors.name} required />
          </Grid>
          <Grid size={{ xs: 12, sm: 6 }}>
            <Field
              label="Tenant ID"
              name="tenantId"
              value={form.tenantId}
              onChange={handleChange}
              error={errors.tenantId}
              required
              placeholder="e.g. aman-tea-group"
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 6 }}>
            <Field
              label="Domain (optional)"
              name="domain"
              value={form.domain}
              onChange={handleChange}
              placeholder={`${form.tenantId || 'tenant'}.restrohub.tallyaddons.in`}
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 6 }}>
            <FormControl fullWidth size="small">
              <InputLabel>Plan</InputLabel>
              <Select name="plan" value={form.plan} label="Plan" onChange={handleChange}>
                {PLANS.map((p) => (
                  <MenuItem key={p.value} value={p.value}>
                    <Stack direction="row" alignItems="center" justifyContent="space-between" width="100%">
                      <span>{p.label}</span>
                    </Stack>
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <FormHelperText sx={{ mt: 0.5, ml: 1 }}>Modules: {selectedPlan.modules.join(', ')}</FormHelperText>
          </Grid>
          <Grid size={{ xs: 12, sm: 6 }}>
            <FormControl fullWidth size="small">
              <InputLabel>Group (optional)</InputLabel>
              <Select name="groupId" value={form.groupId} label="Group (optional)" onChange={handleChange}>
                <MenuItem value=""><em>No Group</em></MenuItem>
                {groups.map((g) => (
                  <MenuItem key={g.groupId} value={g.groupId}>{g.groupName}</MenuItem>
                ))}
              </Select>
            </FormControl>
            <FormHelperText sx={{ mt: 0.5, ml: 1 }}>
              Links this property to a chain/owner dashboard — leave as No Group otherwise
            </FormHelperText>
          </Grid>
        </Grid>

        <Divider sx={{ mb: 2 }} />

        {/* Contact info */}
        <Typography
          variant="subtitle2"
          fontWeight={700}
          color="text.secondary"
          mb={1.5}
          textTransform="uppercase"
          letterSpacing={0.8}
          fontSize={11}
        >
          Contact Info
        </Typography>
        <Grid container spacing={2} mb={3}>
          <Grid item xs={12} sm={6}>
            <Field label="Contact Email" name="contactEmail" value={form.contactEmail} onChange={handleChange} type="email" />
          </Grid>
          <Grid item xs={12} sm={6}>
            <Field label="Contact Phone" name="contactPhone" value={form.contactPhone} onChange={handleChange} />
          </Grid>
          <Grid item xs={12}>
            <Field label="Address" name="contactAddress" value={form.contactAddress} onChange={handleChange} />
          </Grid>
        </Grid>

        <Divider sx={{ mb: 2 }} />

        {/* Admin account */}
        <Typography
          variant="subtitle2"
          fontWeight={700}
          color="text.secondary"
          mb={0.5}
          textTransform="uppercase"
          letterSpacing={0.8}
          fontSize={11}
        >
          Admin Account
        </Typography>
        <Typography variant="caption" color="text.secondary" display="block" mb={1.5}>
          This user will be the default admin for this company.
        </Typography>
        <Grid container spacing={2} mb={3}>
          <Grid item xs={12} sm={6}>
            <Field label="Admin Name" name="adminName" value={form.adminName} onChange={handleChange} error={errors.adminName} required />
          </Grid>

          <Grid item xs={12} sm={6}>
            <Field
              label="Admin Email"
              name="adminEmail"
              value={form.adminEmail}
              onChange={handleChange}
              error={errors.adminEmail}
              type="email"
            />
          </Grid>
          <Grid item xs={12} sm={6}>
            <Field label="Admin Phone" name="adminPhone" value={form.adminPhone} onChange={handleChange} error={errors.adminPhone} />
          </Grid>
          <Grid item xs={12} sm={6}>
            <Field
              label="Password"
              name="adminPassword"
              value={form.adminPassword}
              onChange={handleChange}
              error={errors.adminPassword}
              required
              type="password"
            />
          </Grid>
        </Grid>

        <Divider sx={{ mb: 2 }} />

        {/* Feature Config — per-tenant feature toggles, kept separate from Print Config (which
            is about receipt appearance, not behavior) so this reads as one clean control panel. */}
        <Box sx={{ bgcolor: 'grey.50', borderRadius: 2, p: 2, border: '1px solid', borderColor: 'divider', mb: 2 }}>
          <Typography variant="subtitle2" fontWeight={700} color="text.primary" mb={1.5}>
            Feature Config
          </Typography>
          <Grid container spacing={1.5}>
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="gstRegistered" checked={form.gstRegistered} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>GST Registered</Typography>}
                labelPlacement="end"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="vatRegistered" checked={form.vatRegistered} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>VAT Registered (10%)</Typography>}
                labelPlacement="end"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="whiteBillEnabled" checked={form.whiteBillEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>White Bill & Complimentary Room (price-less verification bill)</Typography>}
                labelPlacement="end"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="eventEnabled" checked={form.eventEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>Event Billing (flag a restaurant bill as catering an event)</Typography>}
                labelPlacement="end"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="onAccountEnabled" checked={form.onAccountEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>On Account (guest/company wallet — overpayment becomes credit for future bills)</Typography>}
                labelPlacement="end"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="additionalGuestNamesOnBillEnabled" checked={form.additionalGuestNamesOnBillEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>Show Additional Guest Names on Final Bill (double/multi-occupancy rooms)</Typography>}
                labelPlacement="end"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="advanceGstAdjustEnabled" checked={form.advanceGstAdjustEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>Advance GST Adjustment (Tally sync — treat hotel advance as GST-inclusive)</Typography>}
                labelPlacement="end"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="itemUomEnabled" checked={form.itemUomEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>Item UOM (sell menu items by unit — e.g. ML pegs for bar, GM/KG for sweets)</Typography>}
                labelPlacement="end"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="restaurantInventoryEnabled" checked={form.restaurantInventoryEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>Restaurant Inventory (Store / Allotment / Consumption) — independent of Plan, per-company switch</Typography>}
                labelPlacement="end"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="barInventoryEnabled" checked={form.barInventoryEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>Bar Inventory (separate bar stock workspace) — independent of Plan, per-company switch</Typography>}
                labelPlacement="end"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="kitchenInventoryEnabled" checked={form.kitchenInventoryEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>Kitchen Inventory (stock from Main Inventory transfers) — needs Inventory Transfer</Typography>}
                labelPlacement="end"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="puffInventoryEnabled" checked={form.puffInventoryEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>Puff Inventory (stock from Main Inventory transfers) — needs Inventory Transfer</Typography>}
                labelPlacement="end"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="inventoryTransferEnabled" checked={form.inventoryTransferEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>Inventory Transfer (Bar/Kitchen/Puff request stock, Main allocates; closes Bar Receipt Note)</Typography>}
                labelPlacement="end"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="portionControlEnabled" checked={form.portionControlEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>Portion Control (Menu Item recipe costing + Company/Stock Item/Location masters) — independent of Plan, per-company switch</Typography>}
                labelPlacement="end"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="restaurantInventoryLedgerEnabled" checked={form.restaurantInventoryLedgerEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>Restaurant Inventory — REAL ledger (Store/Allotment/Consumption/Reports run on real data, not dummy samples) — independent per-company switch</Typography>}
                labelPlacement="end"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="ncEnabled" checked={form.ncEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>NC (Non-Chargeable checkout)</Typography>}
                labelPlacement="end"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="kotShortNameEnabled" checked={form.kotShortNameEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>KOT Short Name (abbreviated names on kitchen tickets)</Typography>}
                labelPlacement="end"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="hideHsnOnBillEnabled" checked={form.hideHsnOnBillEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>Hide HSN Code on Bill Print</Typography>}
                labelPlacement="end"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="wbtdclBillFormatEnabled" checked={form.wbtdclBillFormatEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>WBTDCL Bill Format (govt. ledger-style hotel bill)</Typography>}
                labelPlacement="end"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="paymentQrEnabled" checked={form.paymentQrEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>Payment QR on Bill</Typography>}
                labelPlacement="end"
              />
            </Grid>
            {form.paymentQrEnabled && (
              <Grid item xs={12} sm={6}>
                <Field
                  label="UPI ID (for Payment QR)"
                  name="paymentUpiId"
                  value={form.paymentUpiId}
                  onChange={handleChange}
                  placeholder="e.g. restaurant@okhdfcbank"
                />
              </Grid>
            )}
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="reviewQrEnabled" checked={form.reviewQrEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>Review QR on Bill (Image Upload)</Typography>}
                labelPlacement="end"
              />
            </Grid>
            {form.reviewQrEnabled && (
              <Grid item xs={12} sm={6}>
                <Typography variant="caption" color="text.secondary">
                  Upload the Review QR image after creating, from Edit Company.
                </Typography>
              </Grid>
            )}
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="reviewQrLinkEnabled" checked={form.reviewQrLinkEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>Review QR on Bill (Link)</Typography>}
                labelPlacement="end"
              />
            </Grid>
            {form.reviewQrLinkEnabled && (
              <Grid item xs={12} sm={6}>
                <Field
                  label="Review Link (QR auto-generated)"
                  name="reviewQrLink"
                  value={form.reviewQrLink}
                  onChange={handleChange}
                  placeholder="e.g. https://g.page/r/your-place/review"
                />
              </Grid>
            )}
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="copyKotEnabled" checked={form.copyKotEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>Copy KOT (duplicate a previous KOT's items into the order)</Typography>}
                labelPlacement="end"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="staffDiscountEnabled" checked={form.staffDiscountEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>Staff Discount</Typography>}
                labelPlacement="end"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="modifiedBillsReportEnabled" checked={form.modifiedBillsReportEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>Modified Bills Report (Show the Modified Bills Report under Restaurant Report)</Typography>}
                labelPlacement="end"
              />
            </Grid>
            {form.modifiedBillsReportEnabled && (
              <Grid item xs={12} sm={6}>
                <FormControlLabel
                  sx={{ pl: 3 }}
                  control={<Switch name="billRemarkPopupEnabled" checked={form.billRemarkPopupEnabled} onChange={handleChange} size="small" />}
                  label={<Typography variant="caption" fontWeight={600}>Remark Popup (ask a remark on every bill edit and settlement)</Typography>}
                  labelPlacement="end"
                />
              </Grid>
            )}
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="billDiscountEditEnabled" checked={form.billDiscountEditEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>Bill Discount Edit (change the discount of a saved bill in the Billing Register)</Typography>}
                labelPlacement="end"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="botEnabled" checked={form.botEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>BOT (drinks get their own numbered Bar Order Ticket and register)</Typography>}
                labelPlacement="end"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="qrOrderingEnabled" checked={form.qrOrderingEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>QR &amp; NFC Ordering (customers order from their table on their own phone)</Typography>}
                labelPlacement="end"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="separateBarBillEnabled" checked={form.separateBarBillEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>Separate Bar Bill (food and liquor on one table are billed separately)</Typography>}
                labelPlacement="end"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="plainBarBillEnabled" checked={form.plainBarBillEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>Plain Bar Bill (a bar-only bill prints its Bill No in place of the company heading)</Typography>}
                labelPlacement="end"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="billVerifyEnabled" checked={form.billVerifyEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>Verify Bill (company admin can clear a bill from the Billing Register)</Typography>}
                labelPlacement="end"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="barItemsHiddenFromKdsEnabled" checked={form.barItemsHiddenFromKdsEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>No Bar Items on KDS (the Kitchen screen leaves out bar-category items)</Typography>}
                labelPlacement="end"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="sectionBillEnabled" checked={form.sectionBillEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>Section-wise Bill (restaurant bill grouped by Bill Sections, e.g. Drinks and Food)</Typography>}
                labelPlacement="end"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="barSubCategoryEnabled" checked={form.barSubCategoryEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>Bar Sub Category (sub categories under Bar on the KOT screen; a Bar Item locks Selling Price and Prep Time)</Typography>}
                labelPlacement="end"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="menuExcelImportEnabled" checked={form.menuExcelImportEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>Excel Import (add menu items, stock items and companies from an Excel sheet: Menu Item page, Stock Item Master, both Company Masters)</Typography>}
                labelPlacement="end"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="compactBillHeaderEnabled" checked={form.compactBillHeaderEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>Error Compact Bill Header (short company header on the restaurant bill, FSSAI at the end)</Typography>}
                labelPlacement="end"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="allItemSalesReportEnabled" checked={form.allItemSalesReportEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>All Item Sales Report (restaurant report of every item sold)</Typography>}
                labelPlacement="end"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="compactKotEnabled" checked={form.compactKotEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>Error Compact KOT Format (print the KOT in the compact kitchen layout instead of the default one)</Typography>}
                labelPlacement="end"
              />
            </Grid>
            {form.compactKotEnabled && (
              <Grid item xs={12} sm={6}>
                <FormControlLabel
                  control={<Switch name="compactKotDaySerialEnabled" checked={form.compactKotDaySerialEnabled} onChange={handleChange} size="small" />}
                  label={<Typography variant="caption" fontWeight={600}>Day-wise KOT number (1, 2, 3 for the day, all tables; 1 again next day). Off: the order number is printed</Typography>}
                  labelPlacement="end"
                />
              </Grid>
            )}
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="billCopyMarkEnabled" checked={form.billCopyMarkEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>Original/Duplicate Bill Watermark (first print stamped ORIGINAL, every reprint stamped DUPLICATE)</Typography>}
                labelPlacement="end"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="birthdayOfferEnabled" checked={form.birthdayOfferEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>Birthday & Anniversary Offers (Special Customers page and offers on the bill)</Typography>}
                labelPlacement="end"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="comboEnabled" checked={form.comboEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>Combo Items (sell several menu items together at one price)</Typography>}
                labelPlacement="end"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="printAgentEnabled" checked={form.printAgentEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>Print Agent (bills and KOTs go straight to printers, set up in Restaurant Management → Print Stations)</Typography>}
                labelPlacement="end"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="onlineOrdersEnabled" checked={form.onlineOrdersEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>Online Orders (Zomato / Swiggy through Dyno, ringing alert, Online Orders page)</Typography>}
                labelPlacement="end"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="happyHourEnabled" checked={form.happyHourEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>Happy Hour (Show the Happy Hour menu under Restaurant Management)</Typography>}
                labelPlacement="end"
              />
            </Grid>
            {form.happyHourEnabled && (
              <Grid item xs={12} sm={6}>
                <Typography variant="caption" fontWeight={800} display="block">
                  Happy Hour Time Rules an offer can use
                </Typography>
                <FormControlLabel
                  sx={{ display: 'flex' }}
                  control={<Switch name="happyHourRuleOrderTimeEnabled" checked={form.happyHourRuleOrderTimeEnabled} onChange={handleChange} size="small" />}
                  label={<Typography variant="caption" fontWeight={600}>By order time</Typography>}
                />
                <FormControlLabel
                  sx={{ display: 'flex' }}
                  control={<Switch name="happyHourRuleOpenTableEnabled" checked={form.happyHourRuleOpenTableEnabled} onChange={handleChange} size="small" />}
                  label={<Typography variant="caption" fontWeight={600}>Open table keeps the offer</Typography>}
                />
                <FormControlLabel
                  sx={{ display: 'flex' }}
                  control={<Switch name="happyHourRuleBillTimeEnabled" checked={form.happyHourRuleBillTimeEnabled} onChange={handleChange} size="small" />}
                  label={<Typography variant="caption" fontWeight={600}>Decide by bill time</Typography>}
                />
              </Grid>
            )}
            {form.happyHourEnabled && (
              <Grid item xs={12} sm={6}>
                <FormControlLabel
                  control={<Switch name="happyHourGraceEnabled" checked={form.happyHourGraceEnabled} onChange={handleChange} size="small" />}
                  label={<Typography variant="caption" fontWeight={600}>Happy Hour Grace Time (offer still applies for a few minutes after it ends)</Typography>}
                  labelPlacement="end"
                />
                {form.happyHourGraceEnabled && (
                  <TextField
                    fullWidth
                    size="small"
                    type="number"
                    name="happyHourGraceMinutes"
                    value={form.happyHourGraceMinutes}
                    onChange={handleChange}
                    helperText="Minutes after the offer ends, 1 to 30"
                    inputProps={{ min: 1, max: 30, step: 1, 'aria-label': 'Grace minutes' }}
                  />
                )}
              </Grid>
            )}
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="discountReportEnabled" checked={form.discountReportEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>Discount Report (Show the Discount Report under Restaurant Report)</Typography>}
                labelPlacement="end"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="modifiedKotReportEnabled" checked={form.modifiedKotReportEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>Modified Orders Report (Show the Modified Orders Report under Restaurant Report)</Typography>}
                labelPlacement="end"
              />
            </Grid>
            {form.modifiedKotReportEnabled && (
              <Grid item xs={12} sm={6}>
                <FormControlLabel
                  sx={{ pl: 3 }}
                  control={<Switch name="kotRemarkPopupEnabled" checked={form.kotRemarkPopupEnabled} onChange={handleChange} size="small" />}
                  label={<Typography variant="caption" fontWeight={600}>KOT Remark Popup (ask a remark when a sent KOT is edited)</Typography>}
                  labelPlacement="end"
                />
              </Grid>
            )}
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="discountReasonMandatory" checked={form.discountReasonMandatory} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>Discount Reason Mandatory (require Guest Name, Phone &amp; Reason on any discounted bill)</Typography>}
                labelPlacement="end"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="enforceCompanyMaster" checked={form.enforceCompanyMaster} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>Enforce Company Master (lock Company Name to search-and-select, no free typing)</Typography>}
                labelPlacement="end"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="cardUpiDetailsMandatory" checked={form.cardUpiDetailsMandatory} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>Card/UPI Details Mandatory (require Card No. / UPI Transaction ID at checkout and resettlement)</Typography>}
                labelPlacement="end"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="paxMandatoryOnKotEnabled" checked={form.paxMandatoryOnKotEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>Pax Mandatory on KOT (require staff to enter dine-in Pax before Send KOT)</Typography>}
                labelPlacement="end"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="itemCodeEnabled" checked={form.itemCodeEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>Item Code (search menu items by a short code, e.g. "101")</Typography>}
                labelPlacement="end"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="serviceChargeEnabled" checked={form.serviceChargeEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>Service Charge (restaurant bills)</Typography>}
                labelPlacement="end"
              />
            </Grid>
            {form.staffDiscountEnabled && (
              <Grid item xs={12} sm={6}>
                <Field
                  label="Staff Discount %"
                  name="staffDiscountPercent"
                  type="number"
                  value={form.staffDiscountPercent}
                  onChange={handleChange}
                  placeholder="e.g. 10"
                />
              </Grid>
            )}
            {form.serviceChargeEnabled && (
              <Grid item xs={12} sm={6}>
                <Field
                  label="Service Charge Default %"
                  name="serviceChargePercent"
                  type="number"
                  value={form.serviceChargePercent}
                  onChange={handleChange}
                  placeholder="e.g. 5"
                />
              </Grid>
            )}
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="dineInBarMenuEnabled" checked={form.dineInBarMenuEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>Bar Menu in Dine-in (show Bar-category items on regular Dine-in tables too)</Typography>}
                labelPlacement="end"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="barDineInMenuEnabled" checked={form.barDineInMenuEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>Dine-in Menu in Bar (show Dining-category items on Bar tables too)</Typography>}
                labelPlacement="end"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="takeawayBarMenuEnabled" checked={form.takeawayBarMenuEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>Bar Menu in Take Away/Delivery (show Bar-category items on the takeaway counter too)</Typography>}
                labelPlacement="end"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="guestDeclarationEnabled" checked={form.guestDeclarationEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>Guest Declaration (Registration Card)</Typography>}
                labelPlacement="end"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={<Switch name="reservationTermsEnabled" checked={form.reservationTermsEnabled} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>Terms & Conditions (Reservation Confirmation Slip)</Typography>}
                labelPlacement="end"
              />
            </Grid>
          </Grid>
        </Box>

        {/* Document Numbering — per-tenant bill/booking number prefixes (brain.md §28) */}
        <Box sx={{ bgcolor: 'grey.50', borderRadius: 2, p: 2, border: '1px solid', borderColor: 'divider', mt: 2.5, mb: 2.5 }}>
          <Stack direction="row" alignItems="center" spacing={1} mb={2} flexWrap="wrap">
            <Typography variant="subtitle2" fontWeight={700} color="text.primary">
              Document Numbering
            </Typography>
            <Typography variant="caption" sx={{ bgcolor: 'rgba(0,0,0,0.06)', borderRadius: 1, px: 0.75, py: 0.25, color: 'text.secondary', fontWeight: 600 }}>
              e.g. "SO" + "Full" → SO/26-27/028 · "SO" + "Short" → SO/26/028
            </Typography>
          </Stack>
          <Grid container spacing={2}>
            <Grid item xs={12} sm={6}>
              <Field label="Restaurant Bill Prefix" name="restaurantBillPrefix" value={form.restaurantBillPrefix} onChange={handleChange} />
            </Grid>
            <Grid item xs={12} sm={6}>
              <Field label="Hotel Bill Prefix" name="hotelBillPrefix" value={form.hotelBillPrefix} onChange={handleChange} />
            </Grid>
            <Grid item xs={12} sm={6}>
              <Field label="Other Services Bill Prefix" name="otherServicesPrefix" value={form.otherServicesPrefix} onChange={handleChange} />
            </Grid>
            <Grid item xs={12} sm={6}>
              <Field label="Booking No. Prefix" name="bookingPrefix" value={form.bookingPrefix} onChange={handleChange} />
            </Grid>
            <Grid item xs={12} sm={6}>
              <Field label="Banquet Prefix" name="banquetPrefix" value={form.banquetPrefix} onChange={handleChange} />
            </Grid>
            <Grid item xs={12} sm={6}>
              <Stack spacing={0.5}>
                <Typography variant="caption" fontWeight={700} color="text.secondary">Financial Year Format (all document types)</Typography>
                {/* Normalized inline, matching EditCompanyDialog.jsx's defensive fix — see
                    brain.md §28.13 — so this can never render a blank Select regardless of
                    render timing. */}
                <Select fullWidth size="small" name="fyFormat" value={form.fyFormat === 'short' ? 'short' : form.fyFormat === 'none' ? 'none' : 'full'} onChange={handleChange}>
                  <MenuItem value="full">Full — 26-27</MenuItem>
                  <MenuItem value="short">Short — 26</MenuItem>
                  <MenuItem value="none">None</MenuItem>
                </Select>
              </Stack>
            </Grid>
            <Grid item xs={12}>
              <FormControlLabel
                control={<Switch name="separateBarBillSequence" checked={form.separateBarBillSequence} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>Separate Bar Bill Sequence (Bar tables get their own running number, not mixed with Restaurant Bill)</Typography>}
                labelPlacement="end"
              />
            </Grid>
            {form.separateBarBillSequence && (
              <Grid item xs={12} sm={6}>
                <Field label="Bar Bill Prefix" name="barBillPrefix" value={form.barBillPrefix} onChange={handleChange} />
              </Grid>
            )}
          </Grid>
        </Box>

        {/* Print config */}
        <Typography
          variant="subtitle2"
          fontWeight={700}
          color="text.secondary"
          mb={0.5}
          textTransform="uppercase"
          letterSpacing={0.8}
          fontSize={11}
        >
          Print Config (optional)
        </Typography>
        <Typography variant="caption" color="text.secondary" display="block" mb={1.5}>
          These details appear on printed bills and KOT receipts.
        </Typography>
        <Grid container spacing={2}>
          <Grid item xs={12} sm={6}>
            <Field
              label="Business Name on Bills"
              name="printName"
              value={form.printName}
              onChange={handleChange}
              placeholder={form.name || 'Same as company name'}
            />
          </Grid>
          <Grid item xs={12} sm={6}>
            <Field label="GSTIN" name="printGstin" value={form.printGstin} onChange={handleChange} placeholder="e.g. 27AAPFU0939F1ZV" />
          </Grid>
          <Grid item xs={12} sm={6}>
            <Field
              label="FSSAI License No."
              name="printFssai"
              value={form.printFssai}
              onChange={handleChange}
              placeholder="e.g. 10012345000123"
            />
          </Grid>
          <Grid item xs={12} sm={6}>
            <Field label="Phone / Tel" name="printTel" value={form.printTel} onChange={handleChange} placeholder="e.g. +91 98765 43210" />
          </Grid>
          <Grid item xs={12} sm={8}>
            <Field label="Print Address" name="printAddress" value={form.printAddress} onChange={handleChange} />
          </Grid>
          <Grid item xs={12} sm={4}>
            <Field label="City" name="printCity" value={form.printCity} onChange={handleChange} placeholder="e.g. Mumbai" />
          </Grid>
          <Grid item xs={12} sm={5}>
            <Field label="State Name" name="printStateName" value={form.printStateName} onChange={handleChange} placeholder="e.g. West Bengal" />
          </Grid>
          <Grid item xs={12} sm={3}>
            <Field label="State Code" name="printStateCode" value={form.printStateCode} onChange={handleChange} placeholder="e.g. 19" />
          </Grid>
          <Grid item xs={12} sm={4}>
            <Field label="E-Mail on Bills" name="printEmail" value={form.printEmail} onChange={handleChange} type="email" placeholder={form.contactEmail || ''} />
          </Grid>
          <Grid item xs={12}>
            <Field
              label="Tagline / Slogan"
              name="printTagline"
              value={form.printTagline}
              onChange={handleChange}
              placeholder="e.g. Thank you for dining with us!"
            />
          </Grid>
          <Grid item xs={12} sm={4}>
            <FormControl fullWidth size="small">
              <InputLabel>Header Alignment</InputLabel>
              <Select name="headerAlignment" value={form.headerAlignment} label="Header Alignment" onChange={handleChange}>
                <MenuItem value="left">Left</MenuItem>
                <MenuItem value="center">Center (default)</MenuItem>
                <MenuItem value="right">Right</MenuItem>
              </Select>
            </FormControl>
            <Typography variant="caption" color="text.secondary" sx={{ mt: 0.5, display: 'block' }}>
              Applies to every hotel &amp; banquet bill, invoice, and registration card header.
            </Typography>
          </Grid>
          <Grid item xs={12}>
            <FormControlLabel
              control={<Switch name="printLogoEnabled" checked={form.printLogoEnabled} onChange={handleChange} size="small" />}
              label={<Typography variant="caption" fontWeight={600}>Print Company Logo on KOT &amp; Bill</Typography>}
              labelPlacement="end"
            />
            <Typography variant="caption" color="text.secondary" sx={{ mt: 0.5, display: 'block' }}>
              No logo can be uploaded until the company is created — upload it from Edit Company
              afterwards. This toggle is safe to turn on now; nothing prints until a logo exists.
            </Typography>
          </Grid>
          <Grid item xs={12} sm={4}>
            <FormControl fullWidth size="small" disabled={!form.printLogoEnabled}>
              <InputLabel>Logo Size on KOT &amp; Bill</InputLabel>
              <Select name="logoSize" value={form.logoSize || 'medium'} label="Logo Size on KOT &amp; Bill" onChange={handleChange}>
                <MenuItem value="small">Small</MenuItem>
                <MenuItem value="medium">Medium (default)</MenuItem>
                <MenuItem value="large">Large</MenuItem>
              </Select>
            </FormControl>
          </Grid>
          <Grid item xs={12}>
            <FormControlLabel
              control={<Switch name="a4LogoEnabled" checked={form.a4LogoEnabled} onChange={handleChange} size="small" />}
              label={<Typography variant="caption" fontWeight={600}>Show Logo on A4 PDF Bills &amp; Invoices</Typography>}
              labelPlacement="end"
            />
            <Typography variant="caption" color="text.secondary" sx={{ mt: 0.5, display: 'block' }}>
              Independent of the KOT/thermal-receipt toggle above — a tenant can show the logo on
              one print format and not the other.
            </Typography>
          </Grid>
          <Grid item xs={12} sm={4}>
            <FormControl fullWidth size="small" disabled={!form.a4LogoEnabled}>
              <InputLabel>A4 PDF Logo Position</InputLabel>
              <Select name="a4LogoPosition" value={form.a4LogoPosition} label="A4 PDF Logo Position" onChange={handleChange}>
                <MenuItem value="left">Left (default)</MenuItem>
                <MenuItem value="center">Center</MenuItem>
                <MenuItem value="right">Right</MenuItem>
              </Select>
            </FormControl>
            <Typography variant="caption" color="text.secondary" sx={{ mt: 0.5, display: 'block' }}>
              Where the logo sits on full-page A4 bills/invoices. Only takes effect when
              &quot;Show Logo on A4 PDF&quot; above is on.
            </Typography>
          </Grid>
          <Grid item xs={12}>
            <Field
              label="Guest Declaration Text (Registration Card)"
              name="guestDeclarationText"
              value={form.guestDeclarationText}
              onChange={handleChange}
              multiline
              rows={3}
              disabled={!form.guestDeclarationEnabled}
              placeholder="Leave blank to use the standard declaration wording"
            />
          </Grid>
          <Grid item xs={12}>
            <Field
              label="Reservation Confirmation Slip — Terms & Conditions (one line per point)"
              name="reservationTermsText"
              value={form.reservationTermsText}
              onChange={handleChange}
              multiline
              rows={4}
              disabled={!form.reservationTermsEnabled}
              placeholder="Leave blank to use the standard terms. One point per line."
            />
          </Grid>
        </Grid>
      </DialogContent>

      <Divider />

      <DialogActions sx={{ px: 3, py: 2, gap: 1 }}>
        <Button onClick={handleClose} disabled={loading} variant="outlined" sx={{ borderRadius: 2, textTransform: 'none' }}>
          Cancel
        </Button>
        <Button
          onClick={handleSubmit}
          disabled={loading}
          variant="contained"
          sx={{ borderRadius: 2, textTransform: 'none', minWidth: 140 }}
          startIcon={loading ? <CircularProgress size={16} color="inherit" /> : null}
        >
          {loading ? 'Creating...' : 'Create Company'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

CreateCompanyDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onCreated: PropTypes.func.isRequired
};
