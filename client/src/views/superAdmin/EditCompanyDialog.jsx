import { useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';

import Alert from '@mui/material/Alert';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogContent from '@mui/material/DialogContent';
import Divider from '@mui/material/Divider';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import Switch from '@mui/material/Switch';
import Grid from '@mui/material/Grid';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import InputLabel from '@mui/material/InputLabel';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { alpha, useTheme } from '@mui/material/styles';

import {
  IconX, IconEye, IconEyeOff, IconSettings, IconBuildingStore, IconShieldCheck,
  IconChefHat, IconReceipt, IconList, IconWorld, IconFileInvoice, IconRefresh,
  IconKey, IconCreditCard, IconToggleRight, IconRuler, IconBox, IconDiscount,
  IconCash, IconQrcode, IconPlus, IconTrash,
} from '@tabler/icons-react';

// Same wording as the schema default (server/utils/printConfigDefaults.js) — kept as a plain
// string here rather than shared across the client/server boundary, since this is only used to
// pre-fill the edit form for tenants that predate this field (server/admin/tenantModel.js's
// schema default doesn't retroactively apply to already-existing docs read via .lean()).
const DEFAULT_GUEST_DECLARATION_TEXT =
  'I hereby declare that the particulars furnished above are true and correct to the best of my knowledge. I agree to abide by the rules and regulations of the hotel. I am aware that the hotel has the right to take any action deemed necessary in case of any misbehaviour or violation of hotel policies. In case of foreign guests — The above particulars are correct as per the travel documents produced.';

// Same reasoning as DEFAULT_GUEST_DECLARATION_TEXT above — matches
// server/utils/printConfigDefaults.js's DEFAULT_RESERVATION_TERMS_TEXT.
const DEFAULT_RESERVATION_TERMS_TEXT = [
  'Hotel reserves the right of admission.',
  'Standard check-in and check-out times apply as per hotel policy. Early check-in / late check-out is subject to availability and may be chargeable.',
  'The room rate shown above is inclusive of applicable GST — this is the amount payable by the guest.',
  'This reservation is confirmed subject to guarantee, either by advance payment or credit arrangement as agreed with the hotel.',
  "Any cancellation or no-show may attract charges as per the hotel's cancellation policy.",
  "This confirmation is subject to the hotel's standard terms and conditions.",
].join('\n');

function ReceiptPreview({ form, logoUrl }) {
  const name    = form.printName    || form.name    || '';
  const address = form.printAddress || form.contactAddress || '';
  const city    = form.printCity    || '';
  const pin     = form.printPin     || '';
  const tel     = form.printTel     || form.contactPhone || '';
  const email   = form.printEmail   || form.contactEmail || '';
  const gstin   = form.gstin        || '';
  const fssai   = form.fssai        || '';
  const tagline = form.printTagline || '';
  const headerAlignment = form.headerAlignment || 'center';
  const a4LogoPosition = form.a4LogoPosition || 'left';
  const logoMargin = a4LogoPosition === 'left' ? '0 auto 0.75rem 0' : a4LogoPosition === 'right' ? '0 0 0.75rem auto' : '0 auto 0.75rem';

  const cityPin = [city, pin].filter(Boolean).join(' · ');

  return (
    <Box
      sx={{
        bgcolor: '#fff',
        border: '1px dashed rgba(0,0,0,0.15)',
        borderRadius: 2,
        p: 2,
        mt: 2,
        fontFamily: 'monospace',
        fontSize: 11.5,
        textAlign: headerAlignment,
        color: '#111',
        lineHeight: 1.65,
      }}
    >
      <Typography variant="caption" sx={{ display: 'block', color: 'text.disabled', mb: 1, fontFamily: 'inherit', letterSpacing: 0.5 }}>
        — RECEIPT HEADER PREVIEW —
      </Typography>

      {logoUrl ? (
        <Box
          component="img"
          src={logoUrl}
          alt="logo"
          sx={{ width: 56, height: 56, objectFit: 'contain', borderRadius: 1, display: 'block', margin: logoMargin }}
        />
      ) : (
        <Avatar
          sx={{
            width: 48, height: 48, margin: logoMargin,
            bgcolor: 'primary.light', color: 'primary.dark',
            fontSize: 20, fontWeight: 700, fontFamily: 'monospace',
          }}
        >
          {name ? name[0].toUpperCase() : '?'}
        </Avatar>
      )}

      {name && (
        <Typography sx={{ fontFamily: 'monospace', fontSize: 13, fontWeight: 700, letterSpacing: 2, textTransform: 'uppercase' }}>
          {name}
        </Typography>
      )}
      {address && address.split('\n').map((line, i) => (
        <Typography key={i} sx={{ fontFamily: 'monospace', fontSize: 11.5 }}>{line}</Typography>
      ))}
      {cityPin && (
        <Typography sx={{ fontFamily: 'monospace', fontSize: 11.5 }}>
          {'• '}{cityPin}
        </Typography>
      )}
      {tel   && <Typography sx={{ fontFamily: 'monospace', fontSize: 11.5 }}>Tel: {tel}</Typography>}
      {email && <Typography sx={{ fontFamily: 'monospace', fontSize: 11.5 }}>Email: {email}</Typography>}
      {gstin && <Typography sx={{ fontFamily: 'monospace', fontSize: 11.5 }}>{gstin}</Typography>}
      {fssai && <Typography sx={{ fontFamily: 'monospace', fontSize: 11.5 }}>FSSAI: {fssai}</Typography>}
      {tagline && (
        <>
          <Divider sx={{ my: 0.75, borderStyle: 'dashed' }} />
          <Typography sx={{ fontFamily: 'monospace', fontSize: 11, fontStyle: 'italic', color: 'text.secondary' }}>{tagline}</Typography>
        </>
      )}
    </Box>
  );
}

import axios from '../../utils/axios';

const PLANS = [
  { value: 'restaurant', label: 'Restaurant' },
  { value: 'takeaway', label: 'Take Away' },
  { value: 'restaurant-takeaway', label: 'Restaurant + Take Away' },
  { value: 'hotel-restaurant', label: 'Hotel + Restaurant' },
  { value: 'hotel-restaurant-banquet', label: 'Hotel + Restaurant + Banquet' },
  { value: 'hotel-banquet', label: 'Hotel + Banquet' },
  { value: 'full', label: 'Full (All Modules)' },
  { value: 'sweet-shop', label: 'Sweet Shop' },
  { value: 'bar-shop', label: 'Bar Shop' },
  { value: 'restaurant-bar-shop', label: 'Restaurant + Bar Shop' },
];

// Eye-icon reveal toggle for every password-type Field in this dialog (2026-09-07, user request —
// originally asked for the e-invoice Password/Client Secret fields specifically, applied to the
// shared Field component itself instead since every other password field here — admin password,
// GST Auto-Lookup API Secret, etc. — uses the exact same component; a one-off just for e-invoice
// would have left those visibly inconsistent for no reason).
function Field({ label, name, value, onChange, type = 'text', disabled, helperText, shrinkLabel, multiline, rows, placeholder }) {
  const [reveal, setReveal] = useState(false);
  const isPassword = type === 'password';
  return (
    <TextField
      fullWidth
      size="small"
      label={label}
      name={name}
      value={value}
      onChange={onChange}
      type={isPassword && reveal ? 'text' : type}
      disabled={disabled}
      helperText={helperText}
      multiline={multiline}
      rows={rows}
      placeholder={placeholder}
      InputLabelProps={shrinkLabel ? { shrink: true } : undefined}
      InputProps={isPassword ? {
        endAdornment: (
          <InputAdornment position="end">
            <IconButton size="small" edge="end" tabIndex={-1} onClick={() => setReveal((v) => !v)} disabled={disabled}>
              {reveal ? <IconEyeOff size={18} /> : <IconEye size={18} />}
            </IconButton>
          </InputAdornment>
        ),
      } : undefined}
      sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
    />
  );
}

// Feature-toggle row — visual-only wrapper (2026-09-23, UI reorganization, no logic change) around
// the exact same FormControlLabel+Switch every toggle in this dialog already used: same `name`,
// `checked`, `onChange={handleChange}` passed straight through. Only adds an icon + a description
// line under the title, matching the card-row look every other toggle in this file now shares.
function ToggleRow({ icon: Icon = IconToggleRight, iconColor = '#6366f1', title, description, name, checked, onChange }) {
  return (
    <Stack direction="row" spacing={1.25} alignItems="flex-start" sx={{ py: 1 }}>
      <Box
        sx={{
          width: 30, height: 30, borderRadius: 1.5, flexShrink: 0, mt: 0.25,
          bgcolor: `${iconColor}1a`, color: iconColor,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}
      >
        <Icon size={16} stroke={1.75} />
      </Box>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography variant="body2" fontWeight={700} sx={{ lineHeight: 1.3 }}>{title}</Typography>
        {description && (
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', lineHeight: 1.4 }}>
            {description}
          </Typography>
        )}
      </Box>
      <Switch name={name} checked={checked} onChange={onChange} size="small" sx={{ flexShrink: 0 }} />
    </Stack>
  );
}

// A titled card container — every section of this dialog (Company Details, GST E-Invoice,
// Numbering, etc.) now renders inside one of these, matching the icon+title header row + white
// card look of the redesigned Edit Company screen (2026-09-23 UI reorganization).
function SectionCard({ icon: Icon = IconSettings, iconColor = '#6366f1', title, subtitle, children, sx }) {
  return (
    <Box
      sx={{
        bgcolor: '#fff', borderRadius: 3, border: '1px solid', borderColor: 'divider',
        p: { xs: 2, sm: 2.5 }, ...sx,
      }}
    >
      <Stack direction="row" spacing={1.25} alignItems="center" sx={{ mb: 2 }} flexWrap="wrap">
        <Box
          sx={{
            width: 34, height: 34, borderRadius: 2, flexShrink: 0,
            bgcolor: `${iconColor}1a`, color: iconColor,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}
        >
          <Icon size={18} stroke={1.75} />
        </Box>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="subtitle1" fontWeight={800}>{title}</Typography>
          {subtitle && (
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>{subtitle}</Typography>
          )}
        </Box>
      </Stack>
      {children}
    </Box>
  );
}

// ── Feature Configuration panel (redesigned 2026-09-23) ──────────────────────────
// Replaces the old flat SectionCard toggle list with a 2-column card grid, live
// per-category counts, a segmented progress bar, and collapsible category sections.

const FEAT_CATS = [
  {
    id: 'restaurant',
    label: 'Restaurant Operations',
    shortLabel: 'Restaurant',
    icon: IconChefHat,
    color: '#F97316',
    desc: 'KOT, menu, ordering workflow',
    features: [
      { name: 'whiteBillEnabled',         icon: '🧾', title: 'White Bill & Comp. Room',       desc: 'Price-less verification bill',                                          default: false },
      { name: 'ncEnabled',                icon: '🚫', title: 'NC (Non-Chargeable checkout)',    desc: 'Mark bills as non-chargeable',                                          default: false },
      { name: 'kitchenEnabled',           icon: '📺', title: 'Kitchen / Order Screens',         desc: 'Turn OFF to hide for tenants with no kitchen-prep workflow (on by default)', default: true },
      { name: 'kotShortNameEnabled',      icon: '✂️', title: 'KOT Short Name',                 desc: 'Abbreviated names on kitchen tickets',                                  default: false },
      { name: 'eventEnabled',             icon: '🎉', title: 'Event Billing',                  desc: 'Flag a restaurant bill as catering an event',                           default: false },
      { name: 'onAccountEnabled',         icon: '👛', title: 'On Account',                     desc: 'Guest/company wallet — overpayment becomes credit for future bills',   default: false },
      { name: 'copyKotEnabled',           icon: '📑', title: 'Copy KOT',                        desc: "Duplicate a previous KOT's items into the order",                      default: false },
      { name: 'cancelKotPrintEnabled',    icon: '🖨️', title: 'Print Cancel KOT Notice',        desc: 'Print a kitchen notice when a KOT or KOT item is cancelled',           default: true },
      { name: 'paxMandatoryOnKotEnabled', icon: '👥', title: 'Pax Mandatory on KOT',            desc: 'Require staff to enter dine-in Pax before Send KOT',                   default: false },
      { name: 'dineInBarMenuEnabled',     icon: '🍺', title: 'Bar Menu in Dine-in',             desc: 'Show Bar-category items on regular Dine-in tables too',                 default: false },
      { name: 'barItemsHiddenFromKdsEnabled', icon: '🚱', title: 'No Bar Items on KDS', desc: 'The Kitchen screen leaves out bar-category items. KOT printing is not changed', default: false },
      { name: 'botEnabled', icon: '🍹', title: 'BOT (Bar Order Ticket)', desc: 'Drinks get their own numbered ticket and register, separate from the KOT', default: false },
      { name: 'qrOrderingEnabled', icon: '📱', title: 'QR & NFC Ordering', desc: 'Customers order from their table on their own phone; set up in Restaurant Management → Table QR & NFC', default: false },
      { name: 'billVerifyEnabled', icon: '✅', title: 'Verify Bill', desc: 'Adds a Verify button to the Billing Register that clears a bill (company admin only)', default: false },
      { name: 'separateBarBillEnabled', icon: '🧾', title: 'Separate Bar Bill', desc: 'A table with food and liquor gets two bills: a food bill and a bar bill', default: false },
      { name: 'plainBarBillEnabled', icon: '🧾', title: 'Plain Bar Bill', desc: 'A bar-only bill prints its Bill No in place of the company heading, with no software name.' },
      { name: 'barDineInMenuEnabled',     icon: '🍽️', title: 'Dine-in Menu in Bar',            desc: 'Show Dining-category items on Bar tables too',                          default: true  },
      { name: 'takeawayBarMenuEnabled',   icon: '🍺', title: 'Bar Menu in Take Away/Delivery',  desc: 'Show Bar-category items on the Take Away/Delivery counter too',         default: false },
      { name: 'itemUomEnabled',           icon: '⚖️', title: 'Item UOM',                        desc: 'Sell menu items by unit — e.g. ML pegs for bar, GM/KG for sweets',    default: false },
      { name: 'comboEnabled', icon: '🍱', title: 'Combo Items', desc: 'Sell several menu items together at one price', default: false },
      { name: 'printAgentEnabled', icon: '🖨️', title: 'Print Agent', desc: 'Bills and KOTs go straight to the printers of a connected computer; set up in Restaurant Management → Print Stations', default: false },
      { name: 'rateOptionsEnabled',       icon: '💲', title: 'Rate Options',                    desc: 'Different price per customer type, e.g. Student',                      default: false },
      { name: 'hideNormalPriceWithRateOptionsEnabled', icon: '🚫', title: 'Hide Normal Price (Rate Options)', desc: 'Hide the base price from the order-time picker for any item with Rate Options — e.g. RUM shows only 30 ML/60 ML, no plain ₹100', default: false },
      { name: 'itemCodeEnabled',          icon: '#️⃣', title: 'Item Code',                      desc: 'Search menu items by a short code, e.g. "101"',                        default: false },
    ],
  },
  {
    id: 'inventory',
    label: 'Inventory',
    shortLabel: 'Inventory',
    icon: IconBox,
    color: '#7C3AED',
    desc: 'Stock, allotment, portion control',
    features: [
      { name: 'restaurantInventoryEnabled',       icon: '🏪', title: 'Restaurant Inventory',          desc: 'Store / Allotment / Consumption — independent of Plan',              default: false },
      { name: 'restaurantInventoryLedgerEnabled', icon: '📊', title: 'Inventory REAL Ledger',          desc: 'Runs on real data, not dummy samples',                               default: false },
      { name: 'barModuleEnabled',                 icon: '🍸', title: 'Bar Module',                     desc: 'Bar-specific reports (Bar Stock Report, Excise Report) — needs Inventory REAL Ledger on too for live data', default: false },
      { name: 'barInventoryEnabled', icon: '🥃', title: 'Bar Inventory', desc: 'Separate Bar Inventory menu for companies that run a bar', default: false },
      { name: 'kitchenInventoryEnabled', icon: '🍳', title: 'Kitchen Inventory', desc: 'Kitchen stock filled by transfers from Main Inventory — turns Inventory Transfer on', default: false },
      { name: 'puffInventoryEnabled', icon: '🥐', title: 'Puff Inventory', desc: 'Puff stock filled by transfers from Main Inventory — turns Inventory Transfer on', default: false },
      { name: 'inventoryTransferEnabled', icon: '🔁', title: 'Inventory Transfer', desc: 'Bar/Kitchen/Puff request stock and Main allocates it. Closes the Bar Receipt Note. Off = nothing changes', default: false },
      { name: 'compactBillHeaderEnabled', icon: '🏷️', title: 'Error Compact Bill Header', desc: 'Short company header on the restaurant bill: address with state, phone with email, then GSTIN; FSSAI at the end', default: false },
      { name: 'compactKotEnabled', icon: '🧾', title: 'Error Compact KOT Format', desc: 'Print the KOT in the compact kitchen layout instead of the default one', default: false, hasExtra: true },
      { name: 'allItemSalesReportEnabled', icon: '📊', title: 'All Item Sales Report', desc: 'Show the All Item Sales report under the restaurant reports', default: false },
      { name: 'menuExcelImportEnabled', icon: '📥', title: 'Excel Import', desc: 'Add menu items, stock items and companies (Menu Item page, Stock Item Master, both Company Masters) from an Excel sheet', default: false },
      { name: 'barSubCategoryEnabled', icon: '🍹', title: 'Bar Sub Category', desc: 'Sub categories under Bar on the KOT screen; a Bar Item locks Selling Price and Prep Time', default: false },
      { name: 'portionControlEnabled',            icon: '🥄', title: 'Portion Control',                desc: 'Menu Item recipe costing + Company/Stock Item/Location masters',    default: false },
      { name: 'dataBackupEnabled',                icon: '💾', title: 'Data Backup',                     desc: 'Self-serve "Data Backup" panel for this company to download its own data as a ZIP', default: false },
      { name: 'dataRestoreEnabled',               icon: '♻️', title: 'Data Restore',                    desc: 'SEPARATE from Data Backup — only turn on during an actual recovery, then turn back off. Restores a backup ZIP for its own date range.', default: false },
    ],
  },
  {
    id: 'discounts',
    label: 'Discounts & Charges',
    shortLabel: 'Discounts',
    icon: IconDiscount,
    color: '#16A34A',
    desc: 'Staff discount, service charge, adjustments',
    features: [
      { name: 'staffDiscountEnabled',       icon: '👔', title: 'Staff Discount',                desc: 'Locked % auto-applied when staff toggles Staff Discount',               default: false, hasExtra: true },
      { name: 'birthdayOfferEnabled', icon: '🎂', title: 'Birthday & Anniversary Offers', desc: 'Special Customers page, and their offer on the bill', default: false },
      { name: 'modifiedBillsReportEnabled', icon: '🧾', title: 'Modified Bills Report', desc: 'Show the Modified Bills Report under Restaurant Report', default: false, hasExtra: true },
      { name: 'onlineOrdersEnabled', icon: '🛵', title: 'Online Orders', desc: 'Ringing alert, Online Orders page and report; Zomato / Swiggy through Dyno APIs', default: false },
      { name: 'happyHourEnabled', icon: '🍹', title: 'Happy Hour', desc: 'Show the Happy Hour menu under Restaurant Management', default: false, hasExtra: true },
      { name: 'discountReportEnabled', icon: '🏷️', title: 'Discount Report', desc: 'Show the Discount Report under Restaurant Report', default: false },
      { name: 'modifiedKotReportEnabled', icon: '📝', title: 'Modified Orders Report', desc: 'Show the Modified Orders Report under Restaurant Report', default: false, hasExtra: true },
      { name: 'discountReasonMandatory',    icon: '📝', title: 'Discount Reason Mandatory',     desc: 'Require Guest Name, Phone & Reason on any discounted bill',             default: false },
      { name: 'billDiscountEditEnabled', icon: '🏷️', title: 'Bill Discount Edit', desc: 'Change the discount of a saved bill from the Billing Register', default: false },
      { name: 'enforceCompanyMaster',       icon: '🏢', title: 'Enforce Company Master',        desc: 'Lock Company Name to search-and-select from Company Master — no free typing',  default: false },
      { name: 'cardUpiDetailsMandatory',    icon: '💳', title: 'Card/UPI Details Mandatory',    desc: 'Require Card No. (Card) / Transaction ID (UPI) at every checkout and resettlement — mirrors Bank Transfer', default: false },
      { name: 'serviceChargeEnabled',       icon: '💵', title: 'Service Charge (restaurant)',    desc: "Pre-fills the bill's Service Charge field — cashier can still edit",   default: true,  hasExtra: true },
      { name: 'lockPaymentDate',             icon: '🔒', title: 'Lock Payment Date',              desc: 'Make Payment Date read-only at checkout — staff cannot change it',      default: false },
      { name: 'advanceGstAdjustEnabled',    icon: '🔄', title: 'Advance GST Adjustment',        desc: 'Tally sync — treat hotel advance as GST-inclusive',                     default: false },
      { name: 'whatsappReportEnabled',      icon: '💬', title: 'WhatsApp Daily Sales Report',   desc: 'Show the WhatsApp send button on the Daily Sales Report page',          default: false },
      { name: 'emailReportEnabled',         icon: '📧', title: 'Email Daily Sales Report',       desc: 'Show the Email send option on the Daily Sales Report page',             default: false },
      { name: 'whatsappBillEnabled',         icon: '🧾', title: 'Guest Bill WhatsApp',            desc: 'Auto-send final bill PDF to guest WhatsApp when phone is entered at checkout', default: false },
      { name: 'emailInventoryReportEnabled', icon: '📦', title: 'Email Inventory Reports',         desc: 'Auto-email Daily Entry, Opening Stock, Closing Stock reports at EOD alongside the daily sales report', default: false },
    ],
  },
  {
    id: 'billprint',
    label: 'Bill Print',
    shortLabel: 'Bill Print',
    icon: IconReceipt,
    color: '#E11D48',
    desc: 'What appears on printed & digital bills',
    features: [
      { name: 'hideHsnOnBillEnabled',                icon: '🔕', title: 'Hide HSN Code on Bill',          desc: 'Remove HSN codes from all printed bills',                              default: false },
      { name: 'wbtdclBillFormatEnabled',             icon: '🏛️', title: 'WBTDCL Bill Format',              desc: 'Government ledger-style hotel bill (Date/SAC/Debit/Credit/Balance) instead of the standard Tax Invoice', default: false },
      { name: 'sectionBillEnabled',                  icon: '🧾', title: 'Section-wise Bill',               desc: 'Restaurant bill prints items grouped by Bill Sections (e.g. Drinks, Food), each with its own discount, tax and total. Sections are set up on the Menu Item page', default: false },
      { name: 'billCopyMarkEnabled',                 icon: '🖨️', title: 'Original/Duplicate Bill Watermark', desc: 'The first time a restaurant bill is printed it is stamped ORIGINAL; every reprint of the same bill (any format: thermal, A4, Split Bill) is stamped DUPLICATE', default: false },
      { name: 'additionalGuestNamesOnBillEnabled',   icon: '👤', title: 'Additional Guest Names',          desc: 'Show multi-occupancy guest names on final bill',                       default: false },
      { name: 'guestDeclarationEnabled',             icon: '📋', title: 'Guest Declaration',               desc: 'Registration Card declaration section',                                default: true  },
      { name: 'reservationTermsEnabled',             icon: '📄', title: 'Terms & Conditions',              desc: 'Reservation Confirmation Slip terms',                                  default: true  },
    ],
  },
  {
    id: 'qr',
    label: 'QR Codes on Bill',
    shortLabel: 'QR Codes',
    icon: IconQrcode,
    color: '#9333EA',
    desc: 'Payment & review QR printed on bills',
    features: [
      { name: 'paymentQrEnabled',    icon: '💳', title: 'Payment QR on Bill',           desc: 'UPI QR code for quick payment at table',          default: false, hasExtra: true },
      { name: 'reviewQrEnabled',     icon: '⭐', title: 'Review QR (Image Upload)',      desc: 'Upload a review QR image to print on bill',       default: false, hasExtra: true },
      { name: 'reviewQrLinkEnabled', icon: '🔗', title: 'Review QR (Link)',              desc: 'Auto-generate QR from a review link URL',          default: false, hasExtra: true },
    ],
  },
];

// The switches listed under the "Error & Pub" filter.
const ERROR_FEATURES = [
  'botEnabled',
  'qrOrderingEnabled',
  'billVerifyEnabled',
  'separateBarBillEnabled',
  'plainBarBillEnabled',
  'barItemsHiddenFromKdsEnabled',
  'comboEnabled',
  'printAgentEnabled',
  'hideNormalPriceWithRateOptionsEnabled',
  'barInventoryEnabled',
  'kitchenInventoryEnabled',
  'puffInventoryEnabled',
  'inventoryTransferEnabled',
  'compactBillHeaderEnabled',
  'compactKotEnabled',
  'allItemSalesReportEnabled',
  'menuExcelImportEnabled',
  'barSubCategoryEnabled',
  'birthdayOfferEnabled',
  'modifiedBillsReportEnabled',
  'onlineOrdersEnabled',
  'happyHourEnabled',
  'discountReportEnabled',
  'modifiedKotReportEnabled',
  'sectionBillEnabled'
];

const FEAT_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'error', label: 'Error & Pub' }
];

function FeatureConfigPanel({
  form, handleChange,
  reviewQrUrl, reviewQrUploading, reviewQrInputRef, handleReviewQrChange, setReviewQrUrl,
}) {
  const [collapsed, setCollapsed] = useState({});
  // Only what is shown changes; no setting does.
  const [featFilter, setFeatFilter] = useState('all');
  const cats = featFilter === 'all'
    ? FEAT_CATS
    : FEAT_CATS.map((c) => ({ ...c, features: c.features.filter((f) => ERROR_FEATURES.includes(f.name)) })).filter((c) => c.features.length);

  const countOn  = (cat) => cat.features.filter((f) => form[f.name] ?? f.default).length;
  const totalOn  = cats.reduce((s, c) => s + countOn(c), 0);
  const totalAll = cats.reduce((s, c) => s + c.features.length, 0);

  // Sub-content for features that expand when toggled on
  const buildExtra = (feat) => {
    const on = form[feat.name] ?? feat.default;
    if (!on) return null;
    if (feat.name === 'staffDiscountEnabled')
      return <Box sx={{ pt: 1.5 }}><Field label="Staff Discount %" name="staffDiscountPercent" type="number" value={form.staffDiscountPercent ?? 0} onChange={handleChange} helperText="Locked % auto-applied when staff toggles Staff Discount" /></Box>;
    if (feat.name === 'happyHourEnabled')
      return (
        <Box sx={{ pt: 1.5 }}>
          <Typography variant="caption" fontWeight={800} display="block">
            Time Rules an offer can use
          </Typography>
          {[
            ['happyHourRuleOrderTimeEnabled', 'By order time'],
            ['happyHourRuleOpenTableEnabled', 'Open table keeps the offer'],
            ['happyHourRuleBillTimeEnabled', 'Decide by bill time']
          ].map(([name, label]) => (
            <FormControlLabel
              key={name}
              sx={{ display: 'flex' }}
              control={<Switch name={name} checked={form[name] !== false} onChange={handleChange} size="small" />}
              label={<Typography variant="caption" fontWeight={600}>{label}</Typography>}
            />
          ))}
          {form.happyHourRuleOrderTimeEnabled === false && form.happyHourRuleOpenTableEnabled === false && form.happyHourRuleBillTimeEnabled === false && (
            <Typography variant="caption" color="warning.main" display="block" sx={{ mb: 1 }}>
              All three are off, so &quot;By order time&quot; will be used.
            </Typography>
          )}
          <FormControlLabel
            control={<Switch name="happyHourGraceEnabled" checked={!!form.happyHourGraceEnabled} onChange={handleChange} size="small" />}
            label={<Typography variant="caption" fontWeight={600}>Grace time — the offer still applies for a few minutes after it ends</Typography>}
          />
          {form.happyHourGraceEnabled && (
            <Box sx={{ pt: 1 }}>
              <Field label="Grace Minutes" name="happyHourGraceMinutes" type="number" value={form.happyHourGraceMinutes ?? 10} onChange={handleChange} helperText="1 to 30. For orders delayed by a network or device problem." />
            </Box>
          )}
        </Box>
      );
    if (feat.name === 'modifiedBillsReportEnabled')
      return (
        <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1.5}
          sx={{ mt: 1.5, ml: { xs: 0, sm: 6 }, px: 1.5, py: 1, borderRadius: 1.5, bgcolor: '#fff', border: '1px solid', borderColor: 'divider' }}>
          <Box sx={{ minWidth: 0 }}>
            <Typography fontWeight={600} fontSize={13}>Remark Popup</Typography>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', lineHeight: 1.4 }}>
              Ask a remark on every bill edit and settlement
            </Typography>
          </Box>
          <Switch name="billRemarkPopupEnabled" checked={!!form.billRemarkPopupEnabled} onChange={handleChange} size="small" />
        </Stack>
      );
    if (feat.name === 'compactKotEnabled')
      return on ? (
        <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1.5}
          sx={{ mt: 1.5, ml: { xs: 0, sm: 6 }, px: 1.5, py: 1, borderRadius: 1.5, bgcolor: '#fff', border: '1px solid', borderColor: 'divider' }}>
          <Box sx={{ minWidth: 0 }}>
            <Typography fontWeight={600} fontSize={13}>Day-wise KOT Number</Typography>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', lineHeight: 1.4 }}>
              On: KOT 1, 2, 3 for the day, all tables; 1 again next day. Off: the order number is printed
            </Typography>
          </Box>
          <Switch name="compactKotDaySerialEnabled" checked={!!form.compactKotDaySerialEnabled} onChange={handleChange} size="small" />
        </Stack>
      ) : null;
    if (feat.name === 'modifiedKotReportEnabled')
      return (
        <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1.5}
          sx={{ mt: 1.5, ml: { xs: 0, sm: 6 }, px: 1.5, py: 1, borderRadius: 1.5, bgcolor: '#fff', border: '1px solid', borderColor: 'divider' }}>
          <Box sx={{ minWidth: 0 }}>
            <Typography fontWeight={600} fontSize={13}>Remark Popup</Typography>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', lineHeight: 1.4 }}>
              Ask a remark when an already-sent KOT is edited
            </Typography>
          </Box>
          <Switch name="kotRemarkPopupEnabled" checked={!!form.kotRemarkPopupEnabled} onChange={handleChange} size="small" />
        </Stack>
      );
    if (feat.name === 'serviceChargeEnabled')
      return <Box sx={{ pt: 1.5 }}><Field label="Service Charge Default %" name="serviceChargePercent" type="number" value={form.serviceChargePercent ?? 0} onChange={handleChange} helperText="Pre-fills the bill's Service Charge field — cashier can still edit it" /></Box>;
    if (feat.name === 'paymentQrEnabled')
      return <Box sx={{ pt: 1.5 }}><Field label="UPI ID (for Payment QR)" name="paymentUpiId" value={form.paymentUpiId ?? ''} onChange={handleChange} placeholder="e.g. restaurant@okhdfcbank" /></Box>;
    if (feat.name === 'reviewQrEnabled')
      return (
        <Box sx={{ pt: 1.5 }}>
          <Stack direction="row" alignItems="center" spacing={2}>
            <Box sx={{ width: 56, height: 56, borderRadius: 2, border: '1.5px dashed rgba(0,0,0,0.18)', bgcolor: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', flexShrink: 0 }}>
              {reviewQrUrl
                ? <Box component="img" src={reviewQrUrl} alt="review qr" sx={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                : <Typography variant="caption" color="text.disabled" align="center" sx={{ px: 1, fontSize: 9 }}>No QR</Typography>}
            </Box>
            <Stack spacing={0.5}>
              <input ref={reviewQrInputRef} type="file" accept="image/jpeg,image/png,image/webp,image/svg+xml" style={{ display: 'none' }} onChange={handleReviewQrChange} />
              <Stack direction="row" spacing={1}>
                <Button size="small" variant="outlined" disabled={reviewQrUploading} onClick={() => reviewQrInputRef.current?.click()} sx={{ borderRadius: 2, textTransform: 'none', minWidth: 120 }}>
                  {reviewQrUploading ? <CircularProgress size={14} sx={{ mr: 1 }} /> : null}
                  {reviewQrUploading ? 'Uploading…' : reviewQrUrl ? 'Change' : 'Upload'}
                </Button>
                {reviewQrUrl && <Button size="small" color="error" sx={{ borderRadius: 2, textTransform: 'none' }} onClick={() => setReviewQrUrl('')}>Remove</Button>}
              </Stack>
              <Typography variant="caption" color="text.secondary">PNG, JPG, SVG · max 2 MB</Typography>
            </Stack>
          </Stack>
        </Box>
      );
    if (feat.name === 'reviewQrLinkEnabled')
      return <Box sx={{ pt: 1.5 }}><Field label="Review Link (QR auto-generated)" name="reviewQrLink" value={form.reviewQrLink ?? ''} onChange={handleChange} placeholder="e.g. https://g.page/r/your-place/review" /></Box>;
    return null;
  };

  return (
    <Stack spacing={2}>

      {/* ── Overall header: title + segmented progress bar ── */}
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1.5,
        p: 2, bgcolor: '#fff', borderRadius: 2.5, border: '1px solid', borderColor: 'divider' }}>
        <Stack direction="row" spacing={1.5} alignItems="center">
          <Box sx={{ width: 40, height: 40, borderRadius: 2, bgcolor: alpha('#6366F1', 0.1), display: 'grid', placeItems: 'center', color: '#6366F1', flexShrink: 0 }}>
            <IconSettings size={20} stroke={1.75} />
          </Box>
          <Box>
            <Typography fontWeight={800} fontSize={15} lineHeight={1.2}>Feature Configuration</Typography>
            <Typography variant="caption" color="text.secondary">Per-tenant switches — off changes nothing until turned on</Typography>
          </Box>
        </Stack>
        <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap">
          <Box>
            <Typography component="span" fontWeight={800} fontSize={20} sx={{ fontVariantNumeric: 'tabular-nums' }}>{totalOn}</Typography>
            <Typography component="span" variant="caption" color="text.secondary"> / {totalAll} active</Typography>
          </Box>
          <Box sx={{ width: 160, height: 6, bgcolor: 'divider', borderRadius: 999, overflow: 'hidden', display: 'flex', flexShrink: 0 }}>
            {cats.map((cat) => {
              const n = countOn(cat);
              if (n === 0) return null;
              return <Box key={cat.id} sx={{ height: '100%', bgcolor: cat.color, width: `${(n / totalAll) * 100}%`, transition: 'width 0.3s ease' }} />;
            })}
          </Box>
        </Stack>
      </Box>

      {/* ── All / Error filter ── */}
      <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
        {FEAT_FILTERS.map((entry) => (
          <Button key={entry.key} size="small"
            variant={featFilter === entry.key ? 'contained' : 'outlined'}
            aria-pressed={featFilter === entry.key}
            onClick={() => setFeatFilter(entry.key)}
            sx={{ borderRadius: 999, px: 2.5, textTransform: 'none', fontWeight: 700 }}>
            {entry.label}
          </Button>
        ))}
      </Stack>

      {/* ── Category chip strip ── */}
      <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
        {cats.map((cat) => {
          const n = countOn(cat);
          return (
            <Box key={cat.id}
              onClick={() => document.getElementById(`feat-section-${cat.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })}
              sx={{ display: 'flex', alignItems: 'center', gap: 0.75, px: 1.5, py: 0.75, borderRadius: 999,
                bgcolor: '#fff', border: '1.5px solid', borderColor: n > 0 ? alpha(cat.color, 0.3) : 'divider',
                cursor: 'pointer', transition: 'box-shadow 0.15s', '&:hover': { boxShadow: 1 } }}>
              <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: cat.color, flexShrink: 0 }} />
              <Typography variant="caption" fontWeight={600} color="text.secondary" noWrap>{cat.shortLabel}</Typography>
              <Typography variant="caption" fontWeight={700} noWrap
                sx={{ px: 0.75, py: 0.25, borderRadius: 999, fontVariantNumeric: 'tabular-nums',
                  bgcolor: n > 0 ? alpha(cat.color, 0.1) : 'grey.100',
                  color: n > 0 ? cat.color : 'text.disabled',
                  border: '1px solid', borderColor: n > 0 ? alpha(cat.color, 0.25) : 'divider',
                  minWidth: 34, textAlign: 'center' }}>
                {n}/{cat.features.length}
              </Typography>
            </Box>
          );
        })}
      </Stack>

      {/* ── Category sections ── */}
      {cats.map((cat) => {
        const Icon = cat.icon;
        const isCollapsed = !!collapsed[cat.id];
        const n = countOn(cat);

        return (
          <Box key={cat.id} id={`feat-section-${cat.id}`}
            sx={{ bgcolor: '#fff', borderRadius: 2.5, border: '1px solid', borderColor: 'divider', overflow: 'hidden' }}>

            {/* Section header */}
            <Box onClick={() => setCollapsed((prev) => ({ ...prev, [cat.id]: !prev[cat.id] }))}
              sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                px: 2.5, py: 1.5, bgcolor: 'grey.50', borderBottom: isCollapsed ? 'none' : '1px solid',
                borderColor: 'divider', cursor: 'pointer', userSelect: 'none', gap: 1.5 }}>
              <Stack direction="row" spacing={1.5} alignItems="center">
                <Box sx={{ width: 3, height: 32, borderRadius: 999, bgcolor: cat.color, flexShrink: 0 }} />
                <Box sx={{ width: 34, height: 34, borderRadius: 1.75, display: 'grid', placeItems: 'center',
                  bgcolor: alpha(cat.color, 0.1), color: cat.color, flexShrink: 0 }}>
                  <Icon size={18} stroke={1.75} />
                </Box>
                <Box>
                  <Typography fontWeight={700} fontSize={13.5} lineHeight={1.25}>{cat.label}</Typography>
                  <Typography variant="caption" color="text.secondary">{cat.desc}</Typography>
                </Box>
              </Stack>
              <Stack direction="row" spacing={1} alignItems="center">
                <Typography variant="caption" fontWeight={700}
                  sx={{ px: 1.25, py: 0.5, borderRadius: 999, fontVariantNumeric: 'tabular-nums',
                    bgcolor: n > 0 ? alpha(cat.color, 0.1) : 'grey.100',
                    color: n > 0 ? cat.color : 'text.disabled',
                    border: '1px solid', borderColor: n > 0 ? alpha(cat.color, 0.2) : 'divider' }}>
                  {n} of {cat.features.length} on
                </Typography>
                <Box sx={{ color: 'text.disabled', transform: isCollapsed ? 'rotate(-90deg)' : 'none', transition: 'transform 0.2s' }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                    <polyline points="6 9 12 15 18 9" />
                  </svg>
                </Box>
              </Stack>
            </Box>

            {/* Feature grid */}
            {!isCollapsed && (
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: '1px', bgcolor: 'divider' }}>
                {cat.features.map((feat) => {
                  const isOn = form[feat.name] ?? feat.default;
                  const extra = feat.hasExtra ? buildExtra(feat) : null;
                  return (
                    <Box key={feat.name}
                      sx={{ gridColumn: extra ? '1 / -1' : 'auto',
                        // Glass / liquid active state — inspired by iOS frosted-glass cards
                        background: isOn
                          ? `linear-gradient(135deg, ${alpha(cat.color, 0.13)} 0%, ${alpha(cat.color, 0.05)} 55%, rgba(255,255,255,0.55) 100%)`
                          : '#fff',
                        boxShadow: isOn
                          ? `inset 0 1px 0 rgba(255,255,255,0.88), inset 0 0 0 1px ${alpha(cat.color, 0.18)}, 0 3px 10px ${alpha(cat.color, 0.1)}`
                          : 'none',
                        p: '14px 16px', display: 'flex', flexDirection: 'column', gap: 0,
                        position: 'relative', overflow: 'hidden',
                        transition: 'background 0.25s, box-shadow 0.25s',
                        // Left accent bar
                        '&::before': { content: '""', position: 'absolute', left: 0, top: 8, bottom: 8,
                          width: 3, borderRadius: '0 2px 2px 0',
                          bgcolor: isOn ? cat.color : 'transparent', transition: 'background 0.25s',
                          zIndex: 1 },
                        // Glass sheen — top-to-centre highlight (the "water" effect)
                        '&::after': isOn ? { content: '""', position: 'absolute', top: 0, left: 0, right: 0,
                          height: '50%', pointerEvents: 'none', zIndex: 0,
                          background: 'linear-gradient(180deg, rgba(255,255,255,0.5) 0%, rgba(255,255,255,0) 100%)' } : {},
                      }}>
                      {/* Toggle row — sits above pseudo-elements */}
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, position: 'relative', zIndex: 1 }}>
                        <Box sx={{ width: 36, height: 36, borderRadius: 1.5, display: 'grid', placeItems: 'center',
                          // Icon box: glass gradient when active
                          background: isOn
                            ? `linear-gradient(145deg, ${alpha(cat.color, 0.28)} 0%, ${alpha(cat.color, 0.1)} 100%)`
                            : undefined,
                          bgcolor: isOn ? undefined : 'grey.100',
                          border: '1px solid', borderColor: isOn ? alpha(cat.color, 0.28) : 'divider',
                          boxShadow: isOn ? `inset 0 1px 0 rgba(255,255,255,0.7)` : 'none',
                          fontSize: 17, flexShrink: 0, lineHeight: 1, transition: 'all 0.25s' }}>
                          {feat.icon}
                        </Box>
                        <Box sx={{ flex: 1, minWidth: 0 }}>
                          <Typography fontWeight={600} fontSize={13} noWrap title={feat.title}>{feat.title}</Typography>
                          {feat.desc && (
                            <Typography variant="caption" color="text.secondary"
                              sx={{ display: 'block', lineHeight: 1.4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {feat.desc}
                            </Typography>
                          )}
                        </Box>
                        <Switch name={feat.name} checked={isOn} onChange={handleChange} size="small" sx={{
                          flexShrink: 0,
                          '& .MuiSwitch-switchBase.Mui-checked': { color: cat.color },
                          '& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track': { bgcolor: cat.color },
                        }} />
                      </Box>
                      {/* Inline sub-field — zIndex keeps it above glass sheen pseudo-element */}
                      {extra && <Box sx={{ position: 'relative', zIndex: 1 }}>{extra}</Box>}
                    </Box>
                  );
                })}
              </Box>
            )}
          </Box>
        );
      })}
    </Stack>
  );
}

// Document Numbering "Set Next Number" — one-time override (brain.md §28.5), separate from the
// per-tenant prefix fields above it. Its own small self-contained row so applying one type never
// touches the others or the main Save Changes button.
const NEXT_NUMBER_TYPES = [
  { docType: 'restaurantBill', label: 'Restaurant Bill' },
  { docType: 'hotelBill', label: 'Hotel Bill' },
  { docType: 'otherServicesBill', label: 'Other Services Bill' },
  { docType: 'booking', label: 'Hotel Booking No.' },
  { docType: 'banquet', label: 'Banquet Reservation' },
  // Added 2026-09-09 — the actual banquet invoice number (assigned at bill time), separate from
  // "Banquet Reservation" above (assigned at reservation creation).
  { docType: 'banquetBill', label: 'Banquet Bill' },
  // Only meaningful once "Separate Bar Bill Sequence" below is switched on, but harmless to
  // always list — shows "Next up: #1" for a tenant that's never used it (brain.md §28.12).
  { docType: 'barBill', label: 'Bar Bill' },
];

function SetNextNumberRow({ tenantId, docType, label, currentNext, onApplied }) {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null); // { type: 'success' | 'error', text }

  const apply = async () => {
    const n = Number(value);
    if (!Number.isFinite(n) || n < 1) { setMsg({ type: 'error', text: 'Enter a positive number' }); return; }
    setBusy(true);
    setMsg(null);
    try {
      const res = await axios.patch(`/api/v1/super-admin/companies/${tenantId}/numbering/set-next`, {
        docType,
        nextNumber: n,
      });
      setMsg({ type: 'success', text: res.data.message || 'Applied' });
      setValue('');
      onApplied();
    } catch (err) {
      setMsg({ type: 'error', text: err?.message || 'Failed to apply' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Grid item xs={12}>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems={{ xs: 'stretch', sm: 'center' }}>
        <Box sx={{ minWidth: { sm: 170 } }}>
          <Typography variant="caption" fontWeight={700}>{label}</Typography>
          <Typography variant="caption" display="block" color="text.secondary">
            {currentNext != null ? `Next up: #${currentNext}` : 'Loading…'}
          </Typography>
        </Box>
        <TextField
          size="small"
          type="number"
          placeholder="e.g. 151"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          sx={{ width: { xs: '100%', sm: 130 } }}
        />
        <Button
          size="small"
          variant="outlined"
          disabled={busy || !value}
          onClick={apply}
          sx={{ borderRadius: 2, textTransform: 'none', minWidth: 90 }}
        >
          {busy ? <CircularProgress size={14} /> : 'Apply'}
        </Button>
        {msg && (
          <Typography variant="caption" color={msg.type === 'error' ? 'error.main' : 'success.main'}>
            {msg.text}
          </Typography>
        )}
      </Stack>
    </Grid>
  );
}

export default function EditCompanyDialog({ company, open, onClose, onSaved }) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const [form, setForm] = useState({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [logoUploading, setLogoUploading] = useState(false);
  const [reviewQrUrl, setReviewQrUrl] = useState('');
  const [reviewQrUploading, setReviewQrUploading] = useState(false);
  const [groups, setGroups] = useState([]);
  const [nextNumberPreview, setNextNumberPreview] = useState({});
  const [wbtdclStatus, setWbtdclStatus] = useState(null);
  const [wbtdclSyncBusy, setWbtdclSyncBusy] = useState(false);
  const [wbtdclSyncMsg, setWbtdclSyncMsg] = useState(null);
  // Pine Labs multi-terminal (2026-11-19) — kept as its own array state (not flattened into `form`
  // like other fields) since the dialog needs to add/remove entries, not just edit fixed keys.
  // Each entry carries its own individual securityToken (masked on load, same convention as
  // gstLookupConfig.apiSecret) plus `_id` when it's an existing terminal so superAdminController's
  // mask-preserving merge can match it back up.
  const [pinelabsTerminals, setPinelabsTerminals] = useState([]);
  const logoInputRef = useRef(null);
  const reviewQrInputRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    axios.get('/api/v1/super-admin/groups').then((res) => setGroups(res.data.data || [])).catch(() => setGroups([]));
  }, [open]);

  const refreshNextNumberPreview = () => {
    if (!company?.tenantId) return;
    axios.get(`/api/v1/super-admin/companies/${company.tenantId}/numbering/next`)
      .then((res) => setNextNumberPreview(res.data.data || {}))
      .catch(() => setNextNumberPreview({}));
  };

  useEffect(() => {
    if (!open || !company?.tenantId) return;
    refreshNextNumberPreview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, company?.tenantId]);

  // Booking Channel Sync (WBTDCL) — cursor/last-run status, so the Super Admin can see whether a
  // configured feed is actually working without leaving this dialog.
  const refreshWbtdclStatus = () => {
    if (!company?.tenantId) return;
    axios.get(`/api/v1/super-admin/booking-channel-sync/${company.tenantId}/wbtdcl`)
      .then((res) => setWbtdclStatus(res.data.data || null))
      .catch(() => setWbtdclStatus(null));
  };

  useEffect(() => {
    if (!open || !company?.tenantId) return;
    setWbtdclSyncMsg(null);
    refreshWbtdclStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, company?.tenantId]);

  const handleWbtdclSyncNow = async () => {
    setWbtdclSyncBusy(true);
    setWbtdclSyncMsg(null);
    try {
      const res = await axios.post(`/api/v1/super-admin/booking-channel-sync/${company.tenantId}/wbtdcl/run`);
      const d = res.data.data || {};
      setWbtdclSyncMsg({ type: 'success', text: `Created ${d.created || 0}, updated ${d.updated || 0}, skipped ${d.skipped || 0} (${d.pages || 0} page(s) walked)` });
      refreshWbtdclStatus();
    } catch (err) {
      setWbtdclSyncMsg({ type: 'error', text: err?.message || 'Sync failed' });
    } finally {
      setWbtdclSyncBusy(false);
    }
  };

  useEffect(() => {
    if (!company) return;
    setLogoUrl(company.branding?.logo || '');
    setReviewQrUrl(company.reviewQrImage || '');
    const wbtdclChannel = (company.bookingChannels || []).find((c) => c.channel === 'wbtdcl') || {};
    setPinelabsTerminals(
      (company.pinelabsTerminals || []).map((t) => ({
        _id: t._id,
        name: t.name || '',
        enabled: t.enabled ?? false,
        environment: t.environment || 'uat',
        merchantId: t.merchantId || '',
        securityToken: t.securityToken || '',
        storeId: t.storeId || '',
        clientId: t.clientId || '',
      }))
    );
    setForm({
      name: company.name || '',
      contactPerson: company.contact?.person || '',
      contactEmail: company.contact?.email || '',
      contactPhone: company.contact?.phone || '',
      contactWebsite: company.contact?.website || '',
      contactAddress: company.contact?.address || '',
      adminEmail: company.defaultUser?.email || '',
      adminName: company.defaultUser?.name || '',
      adminPhone: company.defaultUser?.phone || '',
      adminPassword: '',
      printName: company.printConfig?.name || '',
      printAddress: company.printConfig?.address || '',
      printCity: company.printConfig?.city || '',
      printPin: company.printConfig?.pin || '',
      printTel: company.printConfig?.tel || '',
      gstin: company.printConfig?.gstin || '',
      gstRegistered: company.gstRegistered ?? false,
      vatRegistered: company.vatRegistered ?? false,
      // Tally sync (2026-08-18) — off by default, same as the other opt-in Tally-related toggles.
      advanceGstAdjustEnabled: company.advanceGstAdjustEnabled ?? false,
      // Item UOM (2026-08-19) — off by default, same opt-in pattern as every other toggle here.
      itemUomEnabled: company.itemUomEnabled ?? false,
      // Restaurant Inventory — Store/Allotment/Consumption (2026-08-27) — independent per-tenant
      // switch, separate from the 'restaurant' plan module.
      restaurantInventoryEnabled: company.restaurantInventoryEnabled ?? false,
      // Menu Item Portion Control + Master data (2026-08-29) — independent per-tenant switch.
      portionControlEnabled: company.portionControlEnabled ?? false,
      // Restaurant Inventory REAL ledger (2026-08-29) — independent per-tenant switch.
      restaurantInventoryLedgerEnabled: company.restaurantInventoryLedgerEnabled ?? false,
      barModuleEnabled: company.barModuleEnabled ?? false,
      barInventoryEnabled: company.barInventoryEnabled ?? false,
      kitchenInventoryEnabled: company.kitchenInventoryEnabled ?? false,
      puffInventoryEnabled: company.puffInventoryEnabled ?? false,
      inventoryTransferEnabled: company.inventoryTransferEnabled ?? false,
      barSubCategoryEnabled: company.barSubCategoryEnabled ?? false,
      menuExcelImportEnabled: company.menuExcelImportEnabled ?? false,
      compactBillHeaderEnabled: company.compactBillHeaderEnabled ?? false,
      allItemSalesReportEnabled: company.allItemSalesReportEnabled ?? false,
      compactKotEnabled: company.compactKotEnabled ?? false,
      compactKotDaySerialEnabled: company.compactKotDaySerialEnabled ?? false,
      botEnabled: company.botEnabled ?? false,
      qrOrderingEnabled: company.qrOrderingEnabled ?? false,
      billVerifyEnabled: company.billVerifyEnabled ?? false,
      separateBarBillEnabled: company.separateBarBillEnabled ?? false,
      plainBarBillEnabled: company.plainBarBillEnabled ?? false,
      // Data Backup self-serve download (2026-11-13) — independent per-tenant switch.
      dataBackupEnabled: company.dataBackupEnabled ?? false,
      // Data Restore (2026-11-13) — separate switch, off by default, see tenantModel.js comment.
      dataRestoreEnabled: company.dataRestoreEnabled ?? false,
      // Kitchen/Order disable switch (2026-09-10) — INVERTED polarity from every other toggle
      // here: defaults ON (true), a Super Admin explicitly turns it OFF to hide Kitchen/Order.
      kitchenEnabled: company.kitchenEnabled ?? true,
      whiteBillEnabled: company.whiteBillEnabled ?? false,
      eventEnabled: company.eventEnabled ?? false,
      onAccountEnabled: company.onAccountEnabled ?? false,
      // Additional Guest Names on Final Bill (2026-09-01) — independent per-tenant switch.
      additionalGuestNamesOnBillEnabled: company.additionalGuestNamesOnBillEnabled ?? false,
      ncEnabled: company.ncEnabled ?? false,
      kotShortNameEnabled: company.kotShortNameEnabled ?? false,
      hideHsnOnBillEnabled: company.hideHsnOnBillEnabled ?? false,
      wbtdclBillFormatEnabled: company.wbtdclBillFormatEnabled ?? false,
      paymentQrEnabled: company.paymentQrEnabled ?? false,
      paymentUpiId: company.paymentUpiId ?? '',
      reviewQrEnabled: company.reviewQrEnabled ?? false,
      reviewQrLinkEnabled: company.reviewQrLinkEnabled ?? false,
      reviewQrLink: company.reviewQrLink ?? '',
      staffDiscountEnabled: company.staffDiscountEnabled ?? false,
      staffDiscountPercent: company.staffDiscountPercent ?? 0,
      modifiedBillsReportEnabled: company.modifiedBillsReportEnabled ?? false,
      billRemarkPopupEnabled: company.billRemarkPopupEnabled ?? false,
      discountReportEnabled: company.discountReportEnabled ?? false,
      comboEnabled: company.comboEnabled ?? false,
      printAgentEnabled: company.printAgentEnabled ?? false,
      billDiscountEditEnabled: company.billDiscountEditEnabled ?? false,
      barItemsHiddenFromKdsEnabled: company.barItemsHiddenFromKdsEnabled ?? false,
      sectionBillEnabled: company.sectionBillEnabled ?? false,
      billCopyMarkEnabled: company.billCopyMarkEnabled ?? false,
      birthdayOfferEnabled: company.birthdayOfferEnabled ?? false,
      onlineOrdersEnabled: company.onlineOrdersEnabled ?? false,
      happyHourEnabled: company.happyHourEnabled ?? false,
      happyHourGraceEnabled: company.happyHourGraceEnabled ?? false,
      happyHourGraceMinutes: company.happyHourGraceMinutes ?? 10,
      happyHourRuleOrderTimeEnabled: company.happyHourRuleOrderTimeEnabled ?? true,
      happyHourRuleOpenTableEnabled: company.happyHourRuleOpenTableEnabled ?? true,
      happyHourRuleBillTimeEnabled: company.happyHourRuleBillTimeEnabled ?? true,
      modifiedKotReportEnabled: company.modifiedKotReportEnabled ?? false,
      kotRemarkPopupEnabled: company.kotRemarkPopupEnabled ?? false,
      discountReasonMandatory: company.discountReasonMandatory ?? false,
      enforceCompanyMaster: company.enforceCompanyMaster ?? false,
      cardUpiDetailsMandatory: company.cardUpiDetailsMandatory ?? false,
      paxMandatoryOnKotEnabled: company.paxMandatoryOnKotEnabled ?? false,
      // Defaults to true (not false like the other toggles) — pre-existing tenants that predate
      // this field must show it as still-enabled here, matching authController.js's runtime
      // fallback, otherwise an unrelated Save on this dialog would silently persist `false` and
      // disable a feature the tenant already had.
      copyKotEnabled: company.copyKotEnabled ?? true,
      // Cancel KOT Notice Print (2026-10-30) — defaults to true, same reasoning as copyKotEnabled
      // above: a single-item cancel already printed this notice unconditionally before this field
      // existed, matching authController.js's runtime fallback.
      cancelKotPrintEnabled: company.cancelKotPrintEnabled ?? true,
      dineInBarMenuEnabled: company.dineInBarMenuEnabled ?? false,
      // Defaults to true (not false) — pre-existing tenants that predate this field must show
      // it as still-enabled here, matching authController.js's runtime fallback, otherwise an
      // unrelated Save on this dialog would silently persist `false` and disable a feature the
      // tenant already had (same reasoning as copyKotEnabled above).
      barDineInMenuEnabled: company.barDineInMenuEnabled ?? true,
      takeawayBarMenuEnabled: company.takeawayBarMenuEnabled ?? false,
      // Defaults to true (not false) — the Guest Declaration paragraph already printed
      // unconditionally on every Registration Card before this field existed, matching
      // authController.js's runtime fallback (same reasoning as copyKotEnabled above).
      guestDeclarationEnabled: company.guestDeclarationEnabled ?? true,
      guestDeclarationText: company.printConfig?.guestDeclarationText || DEFAULT_GUEST_DECLARATION_TEXT,
      // Reservation Confirmation Slip Terms & Conditions (2026-08-17) — kept nested under
      // printConfig for BOTH fields (unlike guestDeclarationEnabled above, which is read
      // top-level despite living in the schema's printConfig subdocument — a pre-existing
      // mismatch not repeated here).
      reservationTermsEnabled: company.printConfig?.reservationTermsEnabled ?? true,
      reservationTermsText: company.printConfig?.reservationTermsText || DEFAULT_RESERVATION_TERMS_TEXT,
      headerAlignment: company.printConfig?.headerAlignment || 'center',
      // Print Logo (2026-08-12) — brand-new capability, defaults false like whiteBillEnabled/
      // ncEnabled above (not the already-existing-feature true-default pattern), since no tenant
      // had a printed logo before this existed.
      printLogoEnabled: company.printConfig?.printLogoEnabled ?? false,
      logoSize: company.printConfig?.logoSize || 'medium',
      a4LogoEnabled: company.printConfig?.a4LogoEnabled ?? false,
      a4LogoPosition: company.printConfig?.a4LogoPosition || 'left',
      rateOptionsEnabled: company.rateOptionsEnabled ?? false,
      hideNormalPriceWithRateOptionsEnabled: company.hideNormalPriceWithRateOptionsEnabled ?? false,
      itemCodeEnabled: company.itemCodeEnabled ?? false,
      // Defaults to true (not false) — Service Charge already existed unconditionally on every
      // restaurant bill before this flag existed, matching authController.js's runtime fallback
      // (same reasoning as copyKotEnabled/barDineInMenuEnabled above), otherwise an unrelated
      // Save on this dialog would silently disable a feature the tenant already had.
      serviceChargeEnabled: company.serviceChargeEnabled ?? true,
      serviceChargePercent: company.serviceChargePercent ?? 0,
      // Document numbering prefixes (brain.md §28) — defaults match the hardcoded values every
      // bill number used before this feature existed, so a pre-existing tenant with no
      // numberingConfig on file still shows exactly what it's actually getting today.
      restaurantBillPrefix: company.numberingConfig?.restaurantBillPrefix || 'SO',
      hotelBillPrefix: company.numberingConfig?.hotelBillPrefix || 'HTL',
      otherServicesPrefix: company.numberingConfig?.otherServicesPrefix || 'SVC',
      bookingPrefix: company.numberingConfig?.bookingPrefix || 'BK',
      banquetPrefix: company.numberingConfig?.banquetPrefix || 'BQT',
      // "full" ("26-27") or "short" ("26") — one shared setting for all 5 document types
      // (brain.md §28.6).
      fyFormat: company.numberingConfig?.fyFormat === 'short' ? 'short' : company.numberingConfig?.fyFormat === 'none' ? 'none' : 'full',
      // Separate Bar Bill sequence (2026-08-01, brain.md §28.12) — opt-in, off for every tenant
      // that hasn't explicitly turned it on (matches the schema default).
      separateBarBillSequence: company.numberingConfig?.separateBarBillSequence === true,
      barBillPrefix: company.numberingConfig?.barBillPrefix || 'BAR',
      // GST auto-lookup (2026-07-30) — per-tenant, this client's own provider account/credentials,
      // never a platform-shared key. apiSecret comes back masked from the server (superAdminController.js's
      // maskGstSecret) — leaving it untouched on Save keeps the real stored secret (server-side logic
      // recognizes the mask sentinel and does not overwrite with it).
      gstLookupEnabled: company.gstLookupConfig?.enabled ?? false,
      gstLookupProvider: company.gstLookupConfig?.provider || 'none',
      gstLookupApiKey: company.gstLookupConfig?.apiKey || '',
      gstLookupApiSecret: company.gstLookupConfig?.apiSecret || '',
      gstLookupWhitelistedIpNote: company.gstLookupConfig?.whitelistedIpNote || '',
      // E-Invoice / IRN (2026-08-23) — per-tenant GSP (Whitebooks) account, same masked-secret
      // convention as GST Auto-Lookup above: password/clientSecret come back masked from the
      // server, and are left untouched on Save unless the Super Admin types a new value.
      // Sandbox and Production are two fully INDEPENDENT credential sets (2026-09-07) — Whitebooks
      // issues a completely separate Client ID/Secret/GSTIN per environment, so this form carries
      // both at once rather than one flat set that gets overwritten when Environment is switched.
      einvoiceEnabled: company.einvoiceConfig?.enabled ?? false,
      einvoiceEnvironment: company.einvoiceConfig?.environment || 'sandbox',
      einvoiceProvider: company.einvoiceConfig?.provider || 'none',
      einvoiceSandboxGstin: company.einvoiceConfig?.sandbox?.gstin || '',
      einvoiceSandboxUsername: company.einvoiceConfig?.sandbox?.username || '',
      einvoiceSandboxPassword: company.einvoiceConfig?.sandbox?.password || '',
      einvoiceSandboxClientId: company.einvoiceConfig?.sandbox?.clientId || '',
      einvoiceSandboxClientSecret: company.einvoiceConfig?.sandbox?.clientSecret || '',
      einvoiceSandboxEmail: company.einvoiceConfig?.sandbox?.email || '',
      einvoiceSandboxIpAddress: company.einvoiceConfig?.sandbox?.ipAddress || '',
      einvoiceProductionGstin: company.einvoiceConfig?.production?.gstin || '',
      einvoiceProductionUsername: company.einvoiceConfig?.production?.username || '',
      einvoiceProductionPassword: company.einvoiceConfig?.production?.password || '',
      einvoiceProductionClientId: company.einvoiceConfig?.production?.clientId || '',
      einvoiceProductionClientSecret: company.einvoiceConfig?.production?.clientSecret || '',
      einvoiceProductionEmail: company.einvoiceConfig?.production?.email || '',
      einvoiceProductionIpAddress: company.einvoiceConfig?.production?.ipAddress || '',
      // Booking Channel Sync — WBTDCL (2026-09-20) — per-tenant government booking feed config.
      // apiKey comes back masked from the server (superAdminController.js's maskGstSecret, same
      // convention as gstLookupApiSecret/einvoice passwords above) — left untouched on Save keeps
      // the real stored key.
      wbtdclEnabled: wbtdclChannel.enabled ?? false,
      wbtdclPropertyId: wbtdclChannel.propertyId || '',
      wbtdclBaseUrl: wbtdclChannel.baseUrl || '',
      wbtdclApiKey: wbtdclChannel.apiKey || '',
      // Banquet SAC code (2026-08-23) — no default; Banquet e-invoice generation refuses to
      // proceed until this is filled in (the client's accountant should confirm the correct code).
      // Shared across both environments — a classification of what's billed, not a GSP credential.
      einvoiceBanquetSacCode: company.einvoiceConfig?.banquetSacCode || '',
      // Open Item HSN code (2026-09-21, agent.md, client request) — same reasoning as the Banquet
      // SAC code above: a restaurant Open Item has no MenuItem catalog entry, so no HSN anywhere,
      // and e-invoice generation refused the WHOLE bill if even one Open Item was on it. Blank
      // by default, never guessed — confirm the correct code with the client's accountant.
      einvoiceOpenItemHsnCode: company.einvoiceConfig?.openItemHsnCode || '',
      // GST-registered legal name (2026-08-23) — distinct from the trade/brand name below, used
      // for e-invoice SellerDtls.LglNm. Optional — falls back to the trade name if left blank.
      printLegalName: company.printConfig?.legalName || '',
      fssai: company.printConfig?.fssai || '',
      cin: company.printConfig?.cin || '',
      printTagline: company.printConfig?.tagline || '',
      stateName: company.printConfig?.stateName || '',
      stateCode: company.printConfig?.stateCode || '',
      printEmail: company.printConfig?.email || '',
      plan: company.plan || 'restaurant',
      groupId: company.groupId || '',
      billingStatus: company.billing?.status || 'active',
      maxUsers: company.billing?.maxUsers ?? '',
      expiresAt: company.billing?.expiresAt
        ? new Date(company.billing.expiresAt).toISOString().split('T')[0]
        : '',
    });
    setError('');
  }, [company, open]);

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setForm((f) => {
      const newValue = type === 'checkbox' ? checked : value;
      const next = { ...f, [name]: newValue };
      // Kitchen/Puff Inventory are filled only by transfers: Transfer off turns them off, either on turns Transfer on.
      if (name === 'inventoryTransferEnabled' && !newValue) { next.kitchenInventoryEnabled = false; next.puffInventoryEnabled = false; }
      if ((name === 'kitchenInventoryEnabled' || name === 'puffInventoryEnabled') && newValue) next.inventoryTransferEnabled = true;
      return next;
    });
    setError('');
  };

  const handleClose = () => {
    if (!loading) onClose();
  };

  // Pine Labs multi-terminal (2026-11-19) — row-level helpers for the repeatable terminal list,
  // same add/remove/update-by-index shape as any other repeatable card list in this dialog.
  const handlePinelabsTerminalChange = (index, field) => (e) => {
    const val = field === 'enabled' ? e.target.checked : e.target.value;
    setPinelabsTerminals((rows) => rows.map((r, i) => (i === index ? { ...r, [field]: val } : r)));
  };
  const addPinelabsTerminal = () => {
    setPinelabsTerminals((rows) => [
      ...rows,
      { name: `Terminal ${rows.length + 1}`, enabled: true, environment: 'uat', merchantId: '', securityToken: '', storeId: '', clientId: '' },
    ]);
  };
  const removePinelabsTerminal = (index) => {
    setPinelabsTerminals((rows) => rows.filter((_, i) => i !== index));
  };

  const handleLogoChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const formData = new FormData();
    formData.append('logo', file);
    setLogoUploading(true);
    try {
      const res = await axios.post(`/api/v1/super-admin/companies/${company.tenantId}/logo`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setLogoUrl(res.data.logoUrl);
    } catch (err) {
      setError(err?.message || 'Logo upload failed');
    } finally {
      setLogoUploading(false);
      e.target.value = '';
    }
  };

  const handleReviewQrChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const formData = new FormData();
    formData.append('reviewQr', file);
    setReviewQrUploading(true);
    try {
      const res = await axios.post(`/api/v1/super-admin/companies/${company.tenantId}/review-qr`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setReviewQrUrl(res.data.reviewQrImage);
    } catch (err) {
      setError(err?.message || 'Review QR upload failed');
    } finally {
      setReviewQrUploading(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async () => {
    if (!form.name?.trim()) { setError('Company name is required'); return; }
    setLoading(true);
    try {
      // Update credentials first if any credential field was changed
      if (form.adminEmail.trim() || form.adminPhone.trim() || form.adminPassword) {
        await axios.patch(`/api/v1/super-admin/companies/${company.tenantId}/credentials`, {
          email:    form.adminEmail.trim()    || undefined,
          name:     form.adminName.trim()     || undefined,
          phone:    form.adminPhone.trim()    || undefined,
          password: form.adminPassword        || undefined,
        });
      }

      await axios.patch(`/api/v1/super-admin/companies/${company.tenantId}`, {
        name: form.name.trim(),
        plan: form.plan,
        groupId: form.groupId || null,
        gstRegistered: form.gstRegistered,
        vatRegistered: form.vatRegistered,
        advanceGstAdjustEnabled: form.advanceGstAdjustEnabled,
        itemUomEnabled: form.itemUomEnabled,
        restaurantInventoryEnabled: form.restaurantInventoryEnabled,
        portionControlEnabled: form.portionControlEnabled,
        restaurantInventoryLedgerEnabled: form.restaurantInventoryLedgerEnabled,
        barModuleEnabled: form.barModuleEnabled,
        barInventoryEnabled: form.barInventoryEnabled,
        kitchenInventoryEnabled: form.kitchenInventoryEnabled,
        puffInventoryEnabled: form.puffInventoryEnabled,
        inventoryTransferEnabled: form.inventoryTransferEnabled,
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
        dataBackupEnabled: form.dataBackupEnabled,
        dataRestoreEnabled: form.dataRestoreEnabled,
        kitchenEnabled: form.kitchenEnabled,
        whiteBillEnabled: form.whiteBillEnabled,
        eventEnabled: form.eventEnabled,
        onAccountEnabled: form.onAccountEnabled,
        additionalGuestNamesOnBillEnabled: form.additionalGuestNamesOnBillEnabled,
        ncEnabled: form.ncEnabled,
        kotShortNameEnabled: form.kotShortNameEnabled,
        hideHsnOnBillEnabled: form.hideHsnOnBillEnabled,
        wbtdclBillFormatEnabled: form.wbtdclBillFormatEnabled,
        lockPaymentDate: form.lockPaymentDate,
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
        birthdayOfferEnabled: form.birthdayOfferEnabled,
        onlineOrdersEnabled: form.onlineOrdersEnabled,
        happyHourEnabled: form.happyHourEnabled,
        happyHourGraceEnabled: form.happyHourGraceEnabled,
        happyHourRuleOrderTimeEnabled: form.happyHourRuleOrderTimeEnabled,
        happyHourRuleOpenTableEnabled: form.happyHourRuleOpenTableEnabled,
        happyHourRuleBillTimeEnabled: form.happyHourRuleBillTimeEnabled,
        happyHourGraceMinutes: Math.min(30, Math.max(1, Math.round(Number(form.happyHourGraceMinutes) || 10))),
        modifiedKotReportEnabled: form.modifiedKotReportEnabled,
        kotRemarkPopupEnabled: form.kotRemarkPopupEnabled,
        discountReasonMandatory: form.discountReasonMandatory,
        enforceCompanyMaster: form.enforceCompanyMaster,
        cardUpiDetailsMandatory: form.cardUpiDetailsMandatory,
        paxMandatoryOnKotEnabled: form.paxMandatoryOnKotEnabled,
        copyKotEnabled: form.copyKotEnabled,
        cancelKotPrintEnabled: form.cancelKotPrintEnabled,
        dineInBarMenuEnabled: form.dineInBarMenuEnabled,
        barDineInMenuEnabled: form.barDineInMenuEnabled,
        takeawayBarMenuEnabled: form.takeawayBarMenuEnabled,
        guestDeclarationEnabled: form.guestDeclarationEnabled,
        rateOptionsEnabled: form.rateOptionsEnabled,
        hideNormalPriceWithRateOptionsEnabled: form.hideNormalPriceWithRateOptionsEnabled,
        itemCodeEnabled: form.itemCodeEnabled,
        serviceChargeEnabled: form.serviceChargeEnabled,
        serviceChargePercent: form.serviceChargePercent !== '' ? Number(form.serviceChargePercent) : 0,
        whatsappReportEnabled: form.whatsappReportEnabled,
        emailReportEnabled: form.emailReportEnabled,
        whatsappBillEnabled: form.whatsappBillEnabled,
        emailInventoryReportEnabled: form.emailInventoryReportEnabled,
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
        gstLookupConfig: {
          enabled: form.gstLookupEnabled,
          provider: form.gstLookupProvider,
          apiKey: form.gstLookupApiKey.trim(),
          apiSecret: form.gstLookupApiSecret.trim(),
          whitelistedIpNote: form.gstLookupWhitelistedIpNote.trim(),
        },
        einvoiceConfig: {
          enabled: form.einvoiceEnabled,
          environment: form.einvoiceEnvironment,
          provider: form.einvoiceProvider,
          sandbox: {
            gstin: form.einvoiceSandboxGstin.trim(),
            username: form.einvoiceSandboxUsername.trim(),
            password: form.einvoiceSandboxPassword.trim(),
            clientId: form.einvoiceSandboxClientId.trim(),
            clientSecret: form.einvoiceSandboxClientSecret.trim(),
            email: form.einvoiceSandboxEmail.trim(),
            ipAddress: form.einvoiceSandboxIpAddress.trim(),
          },
          production: {
            gstin: form.einvoiceProductionGstin.trim(),
            username: form.einvoiceProductionUsername.trim(),
            password: form.einvoiceProductionPassword.trim(),
            clientId: form.einvoiceProductionClientId.trim(),
            clientSecret: form.einvoiceProductionClientSecret.trim(),
            email: form.einvoiceProductionEmail.trim(),
            ipAddress: form.einvoiceProductionIpAddress.trim(),
          },
          banquetSacCode: form.einvoiceBanquetSacCode.trim(),
          openItemHsnCode: form.einvoiceOpenItemHsnCode.trim(),
        },
        bookingChannels: [
          ...(company.bookingChannels || []).filter((c) => c.channel !== 'wbtdcl'),
          {
            channel: 'wbtdcl',
            enabled: form.wbtdclEnabled,
            propertyId: form.wbtdclPropertyId.trim(),
            baseUrl: form.wbtdclBaseUrl.trim(),
            apiKey: form.wbtdclApiKey.trim(),
          },
        ],
        pinelabsTerminals: pinelabsTerminals.map((t) => ({
          ...(t._id && { _id: t._id }),
          name: t.name.trim(),
          enabled: t.enabled,
          environment: t.environment,
          merchantId: t.merchantId.trim(),
          securityToken: t.securityToken.trim(),
          storeId: t.storeId.trim(),
          clientId: t.clientId.trim(),
        })),
        contact: {
          person: form.contactPerson || undefined,
          email: form.contactEmail || undefined,
          phone: form.contactPhone || undefined,
          website: form.contactWebsite || undefined,
          address: form.contactAddress || undefined,
        },
        branding: {
          ...(company.branding || {}),
          logo: logoUrl || null,
        },
        reviewQrImage: reviewQrUrl || null,
        printConfig: {
          name:    form.printName    || form.name || '',
          legalName: form.printLegalName || '',
          address: form.printAddress || form.contactAddress || '',
          city:    form.printCity    || '',
          pin:     form.printPin     || '',
          tel:     form.printTel     || form.contactPhone || '',
          gstin:   form.gstin        || '',
          fssai:   form.fssai        || '',
          cin:     form.cin          || '',
          tagline: form.printTagline || '',
          stateName: form.stateName  || '',
          stateCode: form.stateCode  || '',
          email:       form.printEmail       || form.contactEmail || '',
          headerAlignment: form.headerAlignment || 'center',
          printLogoEnabled: form.printLogoEnabled ?? false,
          logoSize: form.logoSize || 'medium',
          a4LogoEnabled: form.a4LogoEnabled ?? false,
          a4LogoPosition: form.a4LogoPosition || 'left',
          guestDeclarationText: form.guestDeclarationText || '',
          reservationTermsEnabled: form.reservationTermsEnabled ?? true,
          reservationTermsText: form.reservationTermsText || '',
        },
        billing: {
          status: form.billingStatus,
          maxUsers: form.maxUsers !== '' ? Number(form.maxUsers) : null,
          expiresAt: form.expiresAt || null,
        },
      });
      onSaved();
      onClose();
    } catch (err) {
      setError(err?.message || 'Failed to update company. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  if (!company) return null;

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      maxWidth="lg"
      fullWidth
      fullScreen={isMobile}
      PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden', bgcolor: '#f7f8fa' } }}
    >
      {/* Gradient header (agent.md §9b dialog-header convention) */}
      <Box sx={{ background: 'linear-gradient(135deg, #FF6B35 0%, #f7931e 100%)', px: { xs: 2.5, sm: 3.5 }, py: 2.5 }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center">
          <Stack direction="row" spacing={2} alignItems="center">
            <Box sx={{ width: 46, height: 46, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.16)', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
              <IconBuildingStore size={24} color="#fff" />
            </Box>
            <Box sx={{ minWidth: 0 }}>
              <Typography sx={{ fontSize: 18, fontWeight: 800, color: '#fff' }}>Edit Company</Typography>
              <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.78)', mt: 0.25 }}>
                Manage company details, feature switches &amp; integrations — {company.name}
              </Typography>
            </Box>
          </Stack>
          <IconButton size="small" onClick={handleClose} disabled={loading}
            sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.14)', borderRadius: 2, flexShrink: 0, '&:hover': { bgcolor: 'rgba(255,255,255,0.24)' } }}>
            <IconX size={18} />
          </IconButton>
        </Stack>
      </Box>

      <DialogContent sx={{ p: { xs: 1.5, sm: 2.5 }, bgcolor: '#f7f8fa' }}>
        {error && (
          <Alert severity="error" sx={{ mb: 2, borderRadius: 2 }}>{error}</Alert>
        )}

        <Grid container spacing={2}>
          {/* ── LEFT COLUMN — identity, tax registration, print/receipt, integrations, login,
              plan & billing. Roughly mirrors "who this company is and how it connects out". ── */}
          <Grid item xs={12} md={7}>
            <Stack spacing={2}>
              <SectionCard icon={IconBuildingStore} iconColor="#f97316" title="Company Details" subtitle="Basic identity — name, contact, GST registration">
                <Grid container spacing={2}>
                  <Grid item xs={12} sm={7}>
                    <Field label="Company Name *" name="name" value={form.name || ''} onChange={handleChange} />
                  </Grid>
                  <Grid item xs={12} sm={5}>
                    <Field label="Slug" value={company.tenantId || ''} disabled />
                  </Grid>
                  <Grid item xs={12} sm={6}>
                    <Field label="Contact Person" name="contactPerson" value={form.contactPerson || ''} onChange={handleChange} />
                  </Grid>
                  <Grid item xs={12} sm={6}>
                    <Field label="Email" name="contactEmail" value={form.contactEmail || ''} onChange={handleChange} type="email" />
                  </Grid>
                  <Grid item xs={12} sm={6}>
                    <Field label="Phone" name="contactPhone" value={form.contactPhone || ''} onChange={handleChange} />
                  </Grid>
                  <Grid item xs={12} sm={6}>
                    <Field label="Website" name="contactWebsite" value={form.contactWebsite || ''} onChange={handleChange} />
                  </Grid>
                  <Grid item xs={12}>
                    <Field label="Address" name="contactAddress" value={form.contactAddress || ''} onChange={handleChange} />
                  </Grid>
                  <Grid item xs={12} sm={6}>
                    <Field label="GSTIN" name="gstin" value={form.gstin || ''} onChange={handleChange} />
                  </Grid>
                  <Grid item xs={12} sm={6}>
                    <Field label="FSSAI License No." name="fssai" value={form.fssai || ''} onChange={handleChange} />
                  </Grid>
                  <Grid item xs={12} sm={6}>
                    <Field label="CIN (Corporate Identification No.)" name="cin" value={form.cin || ''} onChange={handleChange} />
                  </Grid>
                </Grid>
                <Divider sx={{ my: 2 }} />
                <ToggleRow icon={IconShieldCheck} iconColor="#16A34A" title="GST Registered" name="gstRegistered" checked={form.gstRegistered ?? false} onChange={handleChange} />
                <ToggleRow icon={IconShieldCheck} iconColor="#16A34A" title="VAT Registered (10%)" name="vatRegistered" checked={form.vatRegistered ?? false} onChange={handleChange} />
              </SectionCard>

              <SectionCard icon={IconFileInvoice} iconColor="#8b5cf6" title="GST E-Invoice Configuration" subtitle="Government IRN generation — per-tenant Whitebooks GSP account">
                <Grid container spacing={2}>
                  <Grid item xs={12} sm={4}>
                    <ToggleRow icon={IconFileInvoice} iconColor="#8b5cf6" title="Enabled" name="einvoiceEnabled" checked={form.einvoiceEnabled ?? false} onChange={handleChange} />
                  </Grid>
                  <Grid item xs={12} sm={4}>
                    <Stack spacing={0.5}>
                      <Typography variant="caption" fontWeight={700} color="text.secondary">Active Environment</Typography>
                      <Select fullWidth size="small" name="einvoiceEnvironment" value={form.einvoiceEnvironment} onChange={handleChange} sx={{ bgcolor: '#fff', borderRadius: 2 }}>
                        <MenuItem value="sandbox">Sandbox (testing)</MenuItem>
                        <MenuItem value="production">Production (live)</MenuItem>
                      </Select>
                    </Stack>
                  </Grid>
                  <Grid item xs={12} sm={4}>
                    <Stack spacing={0.5}>
                      <Typography variant="caption" fontWeight={700} color="text.secondary">Provider</Typography>
                      <Select fullWidth size="small" name="einvoiceProvider" value={form.einvoiceProvider} onChange={handleChange} sx={{ bgcolor: '#fff', borderRadius: 2 }}>
                        <MenuItem value="none">None (feature off)</MenuItem>
                        <MenuItem value="whitebooks">Whitebooks</MenuItem>
                      </Select>
                    </Stack>
                  </Grid>
                  <Grid item xs={12} sm={6}>
                    <Field label="Banquet SAC Code (required before Banquet e-invoicing works — confirm the correct code with the client's accountant, e.g. 996334 for event/contract catering)" name="einvoiceBanquetSacCode" value={form.einvoiceBanquetSacCode} onChange={handleChange} />
                  </Grid>
                  <Grid item xs={12} sm={6}>
                    <Field label="Open Item HSN Code (Restaurant) — required before a bill containing an Open Item can be e-invoiced; confirm the correct code with the client's accountant" name="einvoiceOpenItemHsnCode" value={form.einvoiceOpenItemHsnCode} onChange={handleChange} />
                  </Grid>
                </Grid>

                {form.einvoiceEnvironment === 'sandbox' && (
                  <Box sx={{ bgcolor: '#f8f8fb', borderRadius: 2, p: 1.75, border: '1px solid', borderColor: 'divider', mt: 2 }}>
                    <Stack direction="row" spacing={1} alignItems="center" mb={1.5}>
                      <Typography variant="caption" fontWeight={800} color="text.primary">SANDBOX credentials</Typography>
                      <Typography variant="caption" sx={{ bgcolor: 'rgba(25,118,210,0.1)', color: '#1976d2', borderRadius: 1, px: 0.75, py: 0.15, fontWeight: 700 }}>ACTIVE</Typography>
                    </Stack>
                    <Grid container spacing={2}>
                      <Grid item xs={12} sm={6}>
                        <Field label="GSTIN (sandbox test GSTIN, e.g. Whitebooks' shared 29AAGCB1286Q000)" name="einvoiceSandboxGstin" value={form.einvoiceSandboxGstin} onChange={handleChange} />
                      </Grid>
                      <Grid item xs={12} sm={6}>
                        <Field label="Account Email" name="einvoiceSandboxEmail" value={form.einvoiceSandboxEmail} onChange={handleChange} />
                      </Grid>
                      <Grid item xs={12} sm={6}>
                        <Field label="Username" name="einvoiceSandboxUsername" value={form.einvoiceSandboxUsername} onChange={handleChange} />
                      </Grid>
                      <Grid item xs={12} sm={6}>
                        <Field label="Password (leave blank to keep existing)" name="einvoiceSandboxPassword" value={form.einvoiceSandboxPassword} onChange={handleChange} type="password" />
                      </Grid>
                      <Grid item xs={12} sm={6}>
                        <Field label="Client ID" name="einvoiceSandboxClientId" value={form.einvoiceSandboxClientId} onChange={handleChange} />
                      </Grid>
                      <Grid item xs={12} sm={6}>
                        <Field label="Client Secret (leave blank to keep existing)" name="einvoiceSandboxClientSecret" value={form.einvoiceSandboxClientSecret} onChange={handleChange} type="password" />
                      </Grid>
                      <Grid item xs={12}>
                        <Field label="IP Address (fallback only — the actual e-invoice call now sends the requesting browser's own IP automatically)" name="einvoiceSandboxIpAddress" value={form.einvoiceSandboxIpAddress} onChange={handleChange} />
                      </Grid>
                    </Grid>
                  </Box>
                )}

                {form.einvoiceEnvironment === 'production' && (
                  <Box sx={{ bgcolor: '#f8f8fb', borderRadius: 2, p: 1.75, border: '1px solid', borderColor: 'divider', mt: 2 }}>
                    <Stack direction="row" spacing={1} alignItems="center" mb={1.5}>
                      <Typography variant="caption" fontWeight={800} color="text.primary">PRODUCTION credentials</Typography>
                      <Typography variant="caption" sx={{ bgcolor: 'rgba(46,125,50,0.1)', color: '#2e7d32', borderRadius: 1, px: 0.75, py: 0.15, fontWeight: 700 }}>ACTIVE</Typography>
                    </Stack>
                    <Grid container spacing={2}>
                      <Grid item xs={12} sm={6}>
                        <Field label="GSTIN (seller — should match Receipt Header GSTIN)" name="einvoiceProductionGstin" value={form.einvoiceProductionGstin} onChange={handleChange} />
                      </Grid>
                      <Grid item xs={12} sm={6}>
                        <Field label="Account Email" name="einvoiceProductionEmail" value={form.einvoiceProductionEmail} onChange={handleChange} />
                      </Grid>
                      <Grid item xs={12} sm={6}>
                        <Field label="Username" name="einvoiceProductionUsername" value={form.einvoiceProductionUsername} onChange={handleChange} />
                      </Grid>
                      <Grid item xs={12} sm={6}>
                        <Field label="Password (leave blank to keep existing)" name="einvoiceProductionPassword" value={form.einvoiceProductionPassword} onChange={handleChange} type="password" />
                      </Grid>
                      <Grid item xs={12} sm={6}>
                        <Field label="Client ID" name="einvoiceProductionClientId" value={form.einvoiceProductionClientId} onChange={handleChange} />
                      </Grid>
                      <Grid item xs={12} sm={6}>
                        <Field label="Client Secret (leave blank to keep existing)" name="einvoiceProductionClientSecret" value={form.einvoiceProductionClientSecret} onChange={handleChange} type="password" />
                      </Grid>
                      <Grid item xs={12}>
                        <Field label="IP Address (fallback only — the actual e-invoice call now sends the requesting browser's own IP automatically)" name="einvoiceProductionIpAddress" value={form.einvoiceProductionIpAddress} onChange={handleChange} />
                      </Grid>
                    </Grid>
                  </Box>
                )}
              </SectionCard>

              <SectionCard icon={IconWorld} iconColor="#0891B2" title="GST Auto-Lookup" subtitle="Type a GSTIN → auto-fill Name/Address/State/PIN. Client's own provider account.">
                <Grid container spacing={2}>
                  <Grid item xs={12} sm={6}>
                    <ToggleRow icon={IconWorld} iconColor="#0891B2" title="Enabled" name="gstLookupEnabled" checked={form.gstLookupEnabled ?? false} onChange={handleChange} />
                  </Grid>
                  <Grid item xs={12} sm={6}>
                    <Stack spacing={0.5}>
                      <Typography variant="caption" fontWeight={700} color="text.secondary">Provider</Typography>
                      <Select fullWidth size="small" name="gstLookupProvider" value={form.gstLookupProvider} onChange={handleChange} sx={{ bgcolor: '#fff', borderRadius: 2 }}>
                        <MenuItem value="none">None (feature off)</MenuItem>
                        <MenuItem value="surepass">Surepass</MenuItem>
                        <MenuItem value="whitebooks">Whitebooks (reuse E-Invoice account above)</MenuItem>
                      </Select>
                    </Stack>
                  </Grid>
                  {form.gstLookupProvider === 'whitebooks' ? (
                    <Grid item xs={12}>
                      <Typography variant="caption" color="text.secondary">
                        Uses this company&apos;s own GST E-Invoice (Whitebooks) account configured above —
                        no separate API key needed. E-Invoice must be enabled with valid credentials for the
                        active environment for lookups to work.
                      </Typography>
                    </Grid>
                  ) : (
                    <>
                      <Grid item xs={12} sm={6}>
                        <Field label="API Key" name="gstLookupApiKey" value={form.gstLookupApiKey} onChange={handleChange} />
                      </Grid>
                      <Grid item xs={12} sm={6}>
                        <Field label="API Secret (leave blank to keep existing)" name="gstLookupApiSecret" value={form.gstLookupApiSecret} onChange={handleChange} type="password" />
                      </Grid>
                      <Grid item xs={12}>
                        <Field label="Whitelisted IP note (optional — if this provider requires it)" name="gstLookupWhitelistedIpNote" value={form.gstLookupWhitelistedIpNote} onChange={handleChange} />
                      </Grid>
                    </>
                  )}
                </Grid>
              </SectionCard>

              <SectionCard icon={IconRefresh} iconColor="#0284c7" title="Booking Channel Sync — WBTDCL" subtitle="Auto-imports the government booking feed as Future Booking reservations">
                <Grid container spacing={2}>
                  <Grid item xs={12} sm={4}>
                    <ToggleRow icon={IconRefresh} iconColor="#0284c7" title="Enabled" name="wbtdclEnabled" checked={form.wbtdclEnabled ?? false} onChange={handleChange} />
                  </Grid>
                  <Grid item xs={12} sm={4}>
                    <Field label="WBTDCL Property ID" name="wbtdclPropertyId" value={form.wbtdclPropertyId || ''} onChange={handleChange} placeholder="e.g. 23" />
                  </Grid>
                  <Grid item xs={12} sm={4}>
                    <Field label="Base URL (confirm with WBTDCL before go-live)" name="wbtdclBaseUrl" value={form.wbtdclBaseUrl || ''} onChange={handleChange} placeholder="https://wbtdcl.techbuildersco.com" />
                  </Grid>
                  <Grid item xs={12}>
                    <Field label="API Key (x-api-key — leave the masked value to keep existing)" name="wbtdclApiKey" value={form.wbtdclApiKey || ''} onChange={handleChange} type="password" />
                  </Grid>
                </Grid>

                <Box sx={{ bgcolor: '#f8f8fb', borderRadius: 2, p: 1.75, border: '1px solid', borderColor: 'divider', mt: 2 }}>
                  <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ xs: 'stretch', sm: 'center' }} justifyContent="space-between" flexWrap="wrap">
                    <Box>
                      <Typography variant="caption" fontWeight={700} display="block">Last sync</Typography>
                      <Typography variant="caption" color="text.secondary">
                        {wbtdclStatus
                          ? `${wbtdclStatus.lastStatus} · ${wbtdclStatus.lastPolledAt ? new Date(wbtdclStatus.lastPolledAt).toLocaleString() : 'never run'} · ${wbtdclStatus.lastBookingCount || 0} booking(s) last run${wbtdclStatus.lastError ? ` · ${wbtdclStatus.lastError}` : ''}`
                          : 'Never run yet'}
                      </Typography>
                    </Box>
                    <Button
                      size="small"
                      variant="outlined"
                      disabled={wbtdclSyncBusy}
                      onClick={handleWbtdclSyncNow}
                      sx={{ borderRadius: 2, textTransform: 'none', minWidth: 110, flexShrink: 0 }}
                    >
                      {wbtdclSyncBusy ? <CircularProgress size={14} sx={{ mr: 1 }} /> : null}
                      {wbtdclSyncBusy ? 'Syncing…' : 'Sync Now'}
                    </Button>
                  </Stack>
                  <Typography variant="caption" color="text.secondary" sx={{ mt: 1, display: 'block' }}>
                    "Sync Now" runs against the last SAVED configuration — click Save Changes below first if you just edited the fields above.
                  </Typography>
                  {wbtdclSyncMsg && (
                    <Typography variant="caption" color={wbtdclSyncMsg.type === 'error' ? 'error.main' : 'success.main'} sx={{ mt: 1, display: 'block' }}>
                      {wbtdclSyncMsg.text}
                    </Typography>
                  )}
                </Box>
              </SectionCard>

              <SectionCard icon={IconCreditCard} iconColor="#7c3aed" title="Pine Labs POS Terminals" subtitle="Card / UPI payment terminal integration via Pine Labs Cloud API — each physical terminal has its own individual credentials">
                <Box sx={{ p: 2 }}>
                  <Stack spacing={2}>
                    {pinelabsTerminals.map((t, i) => (
                      <Box key={t._id || i} sx={{ p: 2, borderRadius: 2, border: '1px solid', borderColor: 'divider', bgcolor: 'grey.50' }}>
                        <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
                          <Box sx={{ flex: 1, minWidth: 0 }}>
                            <ToggleRow
                              icon={IconCreditCard}
                              iconColor="#7c3aed"
                              title={t.name || `Terminal ${i + 1}`}
                              name={`pinelabsTerminal-${i}-enabled`}
                              checked={t.enabled ?? false}
                              onChange={handlePinelabsTerminalChange(i, 'enabled')}
                            />
                          </Box>
                          <IconButton size="small" onClick={() => removePinelabsTerminal(i)} sx={{ mt: 0.5 }}>
                            <IconTrash size={18} />
                          </IconButton>
                        </Stack>
                        {t.enabled && (
                          <Grid container spacing={2} sx={{ mt: 0.5 }}>
                            <Grid item xs={12} sm={6}>
                              <Field label="Terminal Name" value={t.name || ''} onChange={handlePinelabsTerminalChange(i, 'name')} placeholder="e.g. Counter 1" />
                            </Grid>
                            <Grid item xs={12} sm={6}>
                              <Stack spacing={0.75}>
                                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Environment</Typography>
                                <FormControl fullWidth size="small">
                                  <Select value={t.environment || 'uat'} onChange={handlePinelabsTerminalChange(i, 'environment')} sx={{ bgcolor: '#fff', borderRadius: 2 }}>
                                    <MenuItem value="uat">UAT (Test)</MenuItem>
                                    <MenuItem value="production">Production</MenuItem>
                                  </Select>
                                </FormControl>
                              </Stack>
                            </Grid>
                            <Grid item xs={12} sm={6}>
                              <Field label="Merchant ID" value={t.merchantId || ''} onChange={handlePinelabsTerminalChange(i, 'merchantId')} placeholder="e.g. 1014683" />
                            </Grid>
                            <Grid item xs={12} sm={6}>
                              <Field label="Security Token (leave masked to keep existing)" value={t.securityToken || ''} onChange={handlePinelabsTerminalChange(i, 'securityToken')} type="password" />
                            </Grid>
                            <Grid item xs={12} sm={6}>
                              <Field label="Store ID" value={t.storeId || ''} onChange={handlePinelabsTerminalChange(i, 'storeId')} placeholder="e.g. 123456" />
                            </Grid>
                            <Grid item xs={12} sm={6}>
                              <Field label="Client ID (optional)" value={t.clientId || ''} onChange={handlePinelabsTerminalChange(i, 'clientId')} placeholder="optional" />
                            </Grid>
                          </Grid>
                        )}
                      </Box>
                    ))}
                    <Button startIcon={<IconPlus size={18} />} onClick={addPinelabsTerminal} variant="outlined" sx={{ borderRadius: 2, alignSelf: 'flex-start', textTransform: 'none' }}>
                      Add Terminal
                    </Button>
                  </Stack>
                </Box>
              </SectionCard>

              <SectionCard icon={IconList} iconColor="#d97706" title="Document Numbering" subtitle='e.g. "SO" + "Full" → SO/26-27/028 · "SO" + "Short" → SO/26/028'>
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
                      {/* Normalized right here, not just once in the load effect — value={form.fyFormat}
                          directly would render a blank Select for the one render where form.fyFormat
                          hasn't been populated yet (e.g. right as the dialog opens, before the
                          company-load effect runs), even though the underlying saved value is correct.
                          This guarantees a valid selection shows on every render, no timing dependency. */}
                      <Select fullWidth size="small" name="fyFormat" value={form.fyFormat === 'short' ? 'short' : form.fyFormat === 'none' ? 'none' : 'full'} onChange={handleChange} sx={{ bgcolor: '#fff', borderRadius: 2 }}>
                        <MenuItem value="full">Full — 26-27</MenuItem>
                        <MenuItem value="short">Short — 26</MenuItem>
                        <MenuItem value="none">None</MenuItem>
                      </Select>
                    </Stack>
                  </Grid>
                  <Grid item xs={12}>
                    <ToggleRow icon={IconList} iconColor="#d97706" title="Separate Bar Bill Sequence" description="Bar tables get their own running number, not mixed with Restaurant Bill" name="separateBarBillSequence" checked={form.separateBarBillSequence ?? false} onChange={handleChange} />
                  </Grid>
                  {form.separateBarBillSequence && (
                    <Grid item xs={12} sm={6}>
                      <Field label="Bar Bill Prefix" name="barBillPrefix" value={form.barBillPrefix} onChange={handleChange} />
                    </Grid>
                  )}
                </Grid>

                <Divider sx={{ my: 2 }} />
                <Typography variant="caption" fontWeight={700} color="text.secondary" sx={{ display: 'block', mb: 1 }}>
                  Set Next Number — one-time override, applies immediately on "Apply"
                </Typography>
                <Grid container spacing={1.5}>
                  {NEXT_NUMBER_TYPES.map(({ docType, label }) => (
                    <SetNextNumberRow
                      key={docType}
                      tenantId={company.tenantId}
                      docType={docType}
                      label={label}
                      currentNext={nextNumberPreview[docType]}
                      onApplied={refreshNextNumberPreview}
                    />
                  ))}
                </Grid>
              </SectionCard>

              <SectionCard icon={IconReceipt} iconColor="#e11d48" title="Receipt Header" subtitle="Printed on every KOT / Bill — all fields optional">
                <Stack direction="row" alignItems="center" spacing={2} mb={2}>
                  <Box
                    sx={{
                      width: 80, height: 80, borderRadius: 2,
                      border: '1.5px dashed rgba(0,0,0,0.18)',
                      bgcolor: '#fff',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      overflow: 'hidden', flexShrink: 0,
                    }}
                  >
                    {logoUrl ? (
                      <Box component="img" src={logoUrl} alt="logo" sx={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                    ) : (
                      <Typography variant="caption" color="text.disabled" align="center" sx={{ px: 1 }}>No logo</Typography>
                    )}
                  </Box>
                  <Stack spacing={0.75}>
                    <input ref={logoInputRef} type="file" accept="image/jpeg,image/png,image/webp,image/svg+xml" style={{ display: 'none' }} onChange={handleLogoChange} />
                    <Button
                      size="small"
                      variant="outlined"
                      disabled={logoUploading}
                      onClick={() => logoInputRef.current?.click()}
                      sx={{ borderRadius: 2, textTransform: 'none', minWidth: 130 }}
                    >
                      {logoUploading ? <CircularProgress size={14} sx={{ mr: 1 }} /> : null}
                      {logoUploading ? 'Uploading…' : logoUrl ? 'Change Logo' : 'Upload Logo'}
                    </Button>
                    {logoUrl && (
                      <Button size="small" color="error" sx={{ borderRadius: 2, textTransform: 'none', minWidth: 130 }} onClick={() => setLogoUrl('')}>
                        Remove Logo
                      </Button>
                    )}
                    <Typography variant="caption" color="text.secondary">PNG, JPG, SVG · max 2 MB</Typography>
                  </Stack>
                </Stack>

                <Grid container spacing={2}>
                  <Grid item xs={12} sm={6}>
                    <Field label="Business Name on Bills" name="printName" value={form.printName || ''} onChange={handleChange} placeholder={form.name || 'Same as company name'} />
                  </Grid>
                  <Grid item xs={12} sm={6}>
                    <Field label="GST Legal Name (for E-Invoice — optional, defaults to Business Name above)" name="printLegalName" value={form.printLegalName || ''} onChange={handleChange} placeholder={form.printName || form.name || ''} />
                  </Grid>
                  <Grid item xs={12} sm={6}>
                    <Field label="Phone / Tel on Bills" name="printTel" value={form.printTel || ''} onChange={handleChange} placeholder={form.contactPhone || ''} />
                  </Grid>
                  <Grid item xs={12} sm={8}>
                    <Field label="Print Address" name="printAddress" value={form.printAddress || ''} onChange={handleChange} placeholder={form.contactAddress || ''} multiline rows={2} />
                  </Grid>
                  <Grid item xs={12} sm={4}>
                    <Field label="City" name="printCity" value={form.printCity || ''} onChange={handleChange} placeholder="e.g. Mumbai" />
                  </Grid>
                  <Grid item xs={12} sm={4}>
                    <Field label="PIN Code" name="printPin" value={form.printPin || ''} onChange={handleChange} placeholder="e.g. 735132" />
                  </Grid>
                  <Grid item xs={12} sm={5}>
                    <Field label="State Name" name="stateName" value={form.stateName || ''} onChange={handleChange} placeholder="e.g. West Bengal" />
                  </Grid>
                  <Grid item xs={12} sm={3}>
                    <Field label="State Code" name="stateCode" value={form.stateCode || ''} onChange={handleChange} placeholder="e.g. 19" />
                  </Grid>
                  <Grid item xs={12} sm={4}>
                    <Field label="E-Mail on Bills" name="printEmail" value={form.printEmail || ''} onChange={handleChange} type="email" placeholder={form.contactEmail || ''} />
                  </Grid>
                  <Grid item xs={12}>
                    <Field label="Tagline / Slogan" name="printTagline" value={form.printTagline || ''} onChange={handleChange} placeholder="e.g. Thank you for dining with us!" />
                  </Grid>
                  <Grid item xs={12} sm={4}>
                    <FormControl fullWidth size="small">
                      <InputLabel>Header Alignment</InputLabel>
                      <Select name="headerAlignment" value={form.headerAlignment || 'center'} label="Header Alignment" onChange={handleChange} sx={{ bgcolor: '#fff', borderRadius: 2 }}>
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
                    <ToggleRow icon={IconReceipt} iconColor="#e11d48" title="Print Company Logo on KOT & Bill" description="Requires a logo uploaded above. On real thermal printers (not the browser preview), only PNG/JPG logos can be printed — SVG/WEBP logos won't appear on paper until re-uploaded as PNG/JPG." name="printLogoEnabled" checked={form.printLogoEnabled ?? false} onChange={handleChange} />
                  </Grid>
                  <Grid item xs={12} sm={4}>
                    <FormControl fullWidth size="small" disabled={!form.printLogoEnabled}>
                      <InputLabel>Logo Size on KOT &amp; Bill</InputLabel>
                      <Select name="logoSize" value={form.logoSize || 'medium'} label="Logo Size on KOT &amp; Bill" onChange={handleChange} sx={{ bgcolor: '#fff', borderRadius: 2 }}>
                        <MenuItem value="small">Small</MenuItem>
                        <MenuItem value="medium">Medium (default)</MenuItem>
                        <MenuItem value="large">Large</MenuItem>
                      </Select>
                    </FormControl>
                  </Grid>
                  <Grid item xs={12}>
                    <ToggleRow icon={IconReceipt} iconColor="#e11d48" title="Show Logo on A4 PDF Bills & Invoices" description="Independent of the KOT/thermal-receipt toggle above — a tenant can show the logo on one print format and not the other." name="a4LogoEnabled" checked={form.a4LogoEnabled ?? false} onChange={handleChange} />
                  </Grid>
                  <Grid item xs={12} sm={4}>
                    <FormControl fullWidth size="small" disabled={!(form.a4LogoEnabled ?? false)}>
                      <InputLabel>A4 PDF Logo Position</InputLabel>
                      <Select name="a4LogoPosition" value={form.a4LogoPosition || 'left'} label="A4 PDF Logo Position" onChange={handleChange} sx={{ bgcolor: '#fff', borderRadius: 2 }}>
                        <MenuItem value="left">Left (default)</MenuItem>
                        <MenuItem value="center">Center</MenuItem>
                        <MenuItem value="right">Right</MenuItem>
                      </Select>
                    </FormControl>
                    <Typography variant="caption" color="text.secondary" sx={{ mt: 0.5, display: 'block' }}>
                      Only takes effect when &quot;Show Logo on A4 PDF&quot; above is on.
                    </Typography>
                  </Grid>
                  <Grid item xs={12}>
                    <Field
                      label="Guest Declaration Text (Registration Card)"
                      name="guestDeclarationText"
                      value={form.guestDeclarationText || ''}
                      onChange={handleChange}
                      multiline
                      rows={3}
                      disabled={!(form.guestDeclarationEnabled ?? true)}
                      helperText={(form.guestDeclarationEnabled ?? true) ? 'Printed on the Guest Registration Card.' : 'Declaration is switched off — nothing prints on the Registration Card.'}
                    />
                  </Grid>
                  <Grid item xs={12}>
                    <Field
                      label="Reservation Confirmation Slip — Terms &amp; Conditions (one point per line)"
                      name="reservationTermsText"
                      value={form.reservationTermsText || ''}
                      onChange={handleChange}
                      multiline
                      rows={4}
                      disabled={!(form.reservationTermsEnabled ?? true)}
                      helperText={(form.reservationTermsEnabled ?? true) ? 'Printed on the Reservation Confirmation Slip. One point per line.' : 'Terms & Conditions is switched off — nothing prints on the Confirmation Slip.'}
                    />
                  </Grid>
                </Grid>

                <ReceiptPreview form={form} logoUrl={logoUrl} />
              </SectionCard>

              <SectionCard icon={IconKey} iconColor="#475569" title="Admin Login Credentials" subtitle="Leave password blank to keep current">
                <Grid container spacing={2}>
                  <Grid item xs={12} sm={6}>
                    <Field label="Login Email" name="adminEmail" value={form.adminEmail || ''} onChange={handleChange} type="email" />
                  </Grid>
                  <Grid item xs={12} sm={6}>
                    <Field label="Admin Name" name="adminName" value={form.adminName || ''} onChange={handleChange} />
                  </Grid>
                  <Grid item xs={12} sm={6}>
                    <Field label="Login Phone" name="adminPhone" value={form.adminPhone || ''} onChange={handleChange} />
                  </Grid>
                  <Grid item xs={12} sm={6}>
                    <Field label="New Password" name="adminPassword" value={form.adminPassword || ''} onChange={handleChange} type="password" helperText="Leave blank to keep current password" />
                  </Grid>
                </Grid>
              </SectionCard>

              <SectionCard icon={IconCreditCard} iconColor="#0f172a" title="Plan & Billing">
                <Grid container spacing={2}>
                  <Grid item xs={12} sm={6}>
                    <FormControl fullWidth size="small">
                      <InputLabel>Plan Label</InputLabel>
                      <Select name="plan" value={form.plan || 'restaurant'} label="Plan Label" onChange={handleChange} sx={{ bgcolor: '#fff', borderRadius: 2 }}>
                        {PLANS.map((p) => (
                          <MenuItem key={p.value} value={p.value}>{p.label}</MenuItem>
                        ))}
                      </Select>
                    </FormControl>
                  </Grid>
                  <Grid item xs={12} sm={6}>
                    <FormControl fullWidth size="small">
                      <InputLabel>Status</InputLabel>
                      <Select name="billingStatus" value={form.billingStatus || 'active'} label="Status" onChange={handleChange} sx={{ bgcolor: '#fff', borderRadius: 2 }}>
                        <MenuItem value="active">active</MenuItem>
                        <MenuItem value="inactive">inactive</MenuItem>
                        <MenuItem value="suspended">suspended</MenuItem>
                      </Select>
                    </FormControl>
                  </Grid>
                  <Grid item xs={12} sm={6}>
                    <FormControl fullWidth size="small">
                      <InputLabel>Group (optional)</InputLabel>
                      <Select name="groupId" value={form.groupId || ''} label="Group (optional)" onChange={handleChange} sx={{ bgcolor: '#fff', borderRadius: 2 }}>
                        <MenuItem value=""><em>No Group</em></MenuItem>
                        {groups.map((g) => (
                          <MenuItem key={g.groupId} value={g.groupId}>{g.groupName}</MenuItem>
                        ))}
                      </Select>
                    </FormControl>
                  </Grid>
                  <Grid item xs={12} sm={6}>
                    <Field
                      label="Max Users"
                      name="maxUsers"
                      value={form.maxUsers ?? ''}
                      onChange={handleChange}
                      type="number"
                      helperText="Leave blank for unlimited"
                    />
                  </Grid>
                  <Grid item xs={12} sm={6}>
                    <Field
                      label="Expiry Date"
                      name="expiresAt"
                      value={form.expiresAt || ''}
                      onChange={handleChange}
                      type="date"
                      shrinkLabel
                      helperText="Leave blank for no expiry"
                    />
                  </Grid>
                </Grid>
              </SectionCard>
            </Stack>
          </Grid>

          {/* ── RIGHT COLUMN — every per-tenant feature switch, grouped into labeled sub-sections.
              Matches the mockup's icon-row toggle list. Scrolls with the rest of the dialog
              (no sticky positioning — a sticky column here left its lower toggles unreachable
              once the shorter left column ran out of height to scroll against). ── */}
          <Grid item xs={12} md={5}>
              <FeatureConfigPanel
                form={form}
                handleChange={handleChange}
                reviewQrUrl={reviewQrUrl}
                reviewQrUploading={reviewQrUploading}
                reviewQrInputRef={reviewQrInputRef}
                handleReviewQrChange={handleReviewQrChange}
                setReviewQrUrl={setReviewQrUrl}
              />
          </Grid>
        </Grid>
      </DialogContent>

      <Divider />

      <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 1, px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff' }}>
        <Button
          onClick={handleClose}
          disabled={loading}
          variant="outlined"
          color="secondary"
          sx={{ borderRadius: 2, textTransform: 'none' }}
        >
          Cancel
        </Button>
        <Button
          onClick={handleSubmit}
          disabled={loading}
          variant="contained"
          sx={{
            borderRadius: 2, textTransform: 'none', minWidth: 140, px: 3,
            background: 'linear-gradient(135deg, #FF6B35 0%, #f7931e 100%)',
            '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' },
          }}
          startIcon={loading ? <CircularProgress size={16} color="inherit" /> : null}
        >
          {loading ? 'Saving...' : 'Save Changes'}
        </Button>
      </Box>
    </Dialog>
  );
}

EditCompanyDialog.propTypes = {
  company: PropTypes.object,
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onSaved: PropTypes.func.isRequired,
};
