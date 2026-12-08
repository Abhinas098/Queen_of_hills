import PropTypes from 'prop-types';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';

import AddRoundedIcon from '@mui/icons-material/AddRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import InputAdornment from '@mui/material/InputAdornment';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';

import MenuItemCard from './MenuItemCard';
import MenuSearchField from './MenuSearchField';
import useCategorySearchKey from '../useCategorySearchKey';
import useSearchFocus from '../useSearchFocus';

// Cards are added in batches as the grid is scrolled, so opening the screen stays quick.
const CARD_BATCH = 20;
const GRID_COLUMNS = {
  xs: 'minmax(0, 1fr)',
  sm: 'repeat(2, minmax(0, 1fr))',
  md: 'repeat(3, minmax(0, 1fr))',
  lg: 'repeat(4, minmax(0, 1fr))',
  xl: 'repeat(5, minmax(0, 1fr))'
};

export default function MenuList({
  activeCategory,
  categories = [],
  disabled = false,
  items = [],
  menuSearch,
  onAddItem,
  onQuantityChange,
  orderItems = [],
  onCategoryChange,
  onSearchChange,
  onOpenItemClick,
  happyHourLabels = {},
  viewMode = 'visual',
  categorySearch = false,
  onCategorySearchChange = () => {},
  barSubCategories = false
}) {
  const setSearchText = (text) => {
    onSearchChange(text);
    // A category chosen earlier would hide matches from the other categories.
    if (categorySearch && text && activeCategory !== 'All') onCategoryChange('All');
  };

  // Switching the mode starts a new search.
  useCategorySearchKey(() => {
    onSearchChange('');
    onCategorySearchChange(!categorySearch);
  });

  const searchRef = useSearchFocus();

  const [happyHourTab, setHappyHourTab] = useState(false);
  const hasHappyHourItems = items.some((item) => happyHourLabels[item.id]) || Object.keys(happyHourLabels).length > 0;
  // The tab disappears with the last offer, and its filter with it.
  const onlyHappyHour = happyHourTab && hasHappyHourItems;
  const tabItems = onlyHappyHour ? items.filter((item) => happyHourLabels[item.id]) : items;

  // The second row under the Bar category: the Subcategory typed on each of its items.
  const activeCategoryLabel = categories.find((c) => c.id === activeCategory)?.label || '';
  const showSubCategories =
    barSubCategories && !onlyHappyHour && activeCategory !== 'All' && /\bbar\b/i.test(`${activeCategoryLabel} ${activeCategory}`);
  const subKeyOf = (item) => String(item.subCategory || '').trim().toLowerCase();
  const subCategoryList = showSubCategories
    ? [...new Map(tabItems.filter(subKeyOf).map((item) => [subKeyOf(item), String(item.subCategory).trim()]))].sort((a, b) =>
        a[1].localeCompare(b[1])
      )
    : [];
  const [subCategory, setSubCategory] = useState('');
  // A search can take the chosen sub category off the screen; the row then falls back to All.
  const activeSubCategory = subCategoryList.some(([key]) => key === subCategory) ? subCategory : '';
  const shownItems = activeSubCategory ? tabItems.filter((item) => subKeyOf(item) === activeSubCategory) : tabItems;

  // A new filter starts again from the first batch, at the top of the grid.
  const gridRef = useRef(null);
  const filterKey = `${activeCategory}|${activeSubCategory}|${onlyHappyHour}|${menuSearch}`;
  const [batch, setBatch] = useState({ key: filterKey, limit: CARD_BATCH });
  const cardLimit = batch.key === filterKey ? batch.limit : CARD_BATCH;
  const hasMoreCards = shownItems.length > cardLimit;
  const showMoreCards = () => setBatch({ key: filterKey, limit: cardLimit + CARD_BATCH });
  const handleGridScroll = ({ currentTarget: el }) => {
    if (hasMoreCards && el.scrollHeight - el.scrollTop - el.clientHeight < 400) showMoreCards();
  };

  useLayoutEffect(() => {
    if (gridRef.current) gridRef.current.scrollTop = 0;
  }, [filterKey]);

  // A tall screen may not scroll with one batch, so keep adding until it does. Checked only when the
  // cards or the grid's size change: measuring after every render made the browser redo its layout on
  // each tap.
  useLayoutEffect(() => {
    const el = gridRef.current;
    if (!hasMoreCards || !el) return undefined;
    const fill = () => {
      if (el.clientHeight > 0 && el.scrollHeight <= el.clientHeight) setBatch({ key: filterKey, limit: cardLimit + CARD_BATCH });
    };
    fill();
    const observer = new ResizeObserver(fill);
    observer.observe(el);
    return () => observer.disconnect();
  }, [filterKey, cardLimit, hasMoreCards, viewMode]);

  // The parent passes new handler functions on every render; these keep one identity so the
  // memoised cards can skip re-rendering, while still calling the latest handler.
  const handlersRef = useRef({ onAddItem, onQuantityChange });
  useLayoutEffect(() => {
    handlersRef.current = { onAddItem, onQuantityChange };
  });
  const addItem = useCallback((...args) => handlersRef.current.onAddItem(...args), []);
  const changeQuantity = useCallback((...args) => handlersRef.current.onQuantityChange?.(...args), []);

  const selectCategory = (id) => {
    setHappyHourTab(false);
    setSubCategory('');
    onCategoryChange(id);
  };

  // Filter out any redundant 'All' categories returned from backend so 'All' is not duplicated
  const filteredCategories = (categories || []).filter(
    (c) => String(c.id).toLowerCase() !== 'all' && String(c.label).toLowerCase() !== 'all'
  );

  // In category search the pills narrow to the categories that match what is typed.
  const term = menuSearch.trim().toLowerCase();
  const shownCategories =
    categorySearch && term
      ? filteredCategories.filter((c) => `${c.label} ${c.id}`.toLowerCase().includes(term))
      : filteredCategories;

  // Map item IDs and names to cart quantity for instant visual feedback and badge indicators
  const cartQtyByItemId = (orderItems || []).reduce((acc, cartItem) => {
    if (cartItem.status !== 'cancelled') {
      const idKey = cartItem.itemId || cartItem.id || cartItem._id;
      if (idKey) {
        acc[String(idKey)] = (acc[String(idKey)] || 0) + Number(cartItem.quantity || 0);
      }
      if (cartItem.name) {
        acc[String(cartItem.name).trim().toLowerCase()] =
          (acc[String(cartItem.name).trim().toLowerCase()] || 0) + Number(cartItem.quantity || 0);
      }
    }
    return acc;
  }, {});

  return (
    <Stack spacing={2} sx={{ height: '100%', minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      {/* Top Filter & Category Bar matching Screenshot 2 */}
      <Stack
        direction="row"
        spacing={1.25}
        useFlexGap
        sx={{
          // On a phone the category pills take a row of their own under the search box.
          flexWrap: { xs: 'wrap', sm: 'nowrap' },
          alignItems: 'center',
          justifyContent: 'space-between',
          bgcolor: '#FFFFFF',
          p: 0.5,
          borderRadius: '16px',
          flexShrink: 0
        }}
      >
        {/* Search Field */}
        <MenuSearchField
          inputRef={searchRef}
          size="small"
          placeholder={categorySearch ? 'Search category or item...' : 'Search menu...'}
          value={menuSearch}
          resetKey={categorySearch}
          onSearch={setSearchText}
          inputProps={{ 'aria-label': categorySearch ? 'Search category or item' : 'Search menu' }}
          sx={{
            width: { xs: 'auto', sm: 220, md: 240 },
            flex: { xs: '1 1 140px', sm: '0 0 auto' },
            '& .MuiOutlinedInput-root': {
              bgcolor: '#F8FAFC',
              borderRadius: '24px',
              height: 40,
              fontSize: '0.82rem',
              '& fieldset': { borderColor: '#E2E8F0' },
              '&:hover fieldset': { borderColor: '#CBD5E1' },
              '&.Mui-focused fieldset': { borderColor: '#DE5A3D' }
            }
          }}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <SearchRoundedIcon sx={{ fontSize: 18, color: '#94A3B8' }} />
              </InputAdornment>
            ),
            // The blinking dot is there only while category search is on.
            endAdornment: categorySearch ? (
              <InputAdornment position="end">
                <Box
                  role="status"
                  aria-label="Category search is on"
                  title="Category search is on (Ctrl + K, L to turn off)"
                  sx={{
                    width: 9,
                    height: 9,
                    borderRadius: '50%',
                    bgcolor: '#16A34A',
                    boxShadow: '0 0 0 3px rgba(22,163,74,0.18)',
                    '@keyframes categoryDot': { '0%, 100%': { opacity: 1 }, '50%': { opacity: 0.2 } },
                    animation: 'categoryDot 1.1s ease-in-out infinite',
                    '@media (prefers-reduced-motion: reduce)': { animation: 'none' }
                  }}
                />
              </InputAdornment>
            ) : null
          }}
        />

        {/* Categories Pills */}
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 0.75,
            overflowX: 'auto',
            py: 0.5,
            px: 0.5,
            flexGrow: 1,
            flexBasis: { xs: '100%', sm: 'auto' },
            order: { xs: 1, sm: 0 },
            minWidth: 0,
            '&::-webkit-scrollbar': { height: 4 },
            '&::-webkit-scrollbar-thumb': { bgcolor: 'rgba(148,163,184,0.3)', borderRadius: 4 }
          }}
        >
          {/* All Category Pill - Dark Slate #131E2C when active */}
          <Box
            onClick={() => selectCategory('All')}
            sx={{
              px: 2,
              py: 0.8,
              borderRadius: '24px',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              fontSize: '0.8rem',
              fontWeight: 800,
              transition: 'all 0.18s ease',
              bgcolor: activeCategory === 'All' && !onlyHappyHour ? '#131E2C' : '#FFFFFF',
              color: activeCategory === 'All' && !onlyHappyHour ? '#FFFFFF' : '#475569',
              border: `1.2px solid ${activeCategory === 'All' && !onlyHappyHour ? '#131E2C' : '#E2E8F0'}`,
              boxShadow: activeCategory === 'All' && !onlyHappyHour ? '0 2px 8px rgba(19,30,44,0.2)' : 'none',
              '&:hover': {
                bgcolor: activeCategory === 'All' && !onlyHappyHour ? '#131E2C' : '#F1F5F9'
              }
            }}
          >
            All
          </Box>

          {hasHappyHourItems && (
            <Box
              onClick={() => {
                onCategoryChange('All');
                setHappyHourTab(true);
              }}
              sx={{
                px: 2,
                py: 0.8,
                borderRadius: '24px',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                flexShrink: 0,
                fontSize: '0.8rem',
                fontWeight: 800,
                bgcolor: onlyHappyHour ? '#5B21B6' : '#F5F3FF',
                color: onlyHappyHour ? '#FFFFFF' : '#5B21B6',
                border: `1.2px solid ${onlyHappyHour ? '#5B21B6' : '#DDD6FE'}`
              }}
            >
              Happy Hour
            </Box>
          )}

          {/* Dynamic Categories */}
          {shownCategories.map((category) => {
            const isSelected = !onlyHappyHour && activeCategory === category.id;
            return (
              <Box
                key={category.id}
                onClick={() => selectCategory(category.id)}
                sx={{
                  px: 2,
                  py: 0.8,
                  borderRadius: '24px',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  fontSize: '0.8rem',
                  fontWeight: 800,
                  transition: 'all 0.18s ease',
                  bgcolor: isSelected ? '#DE5A3D' : '#FFFFFF',
                  color: isSelected ? '#FFFFFF' : '#475569',
                  border: `1.2px solid ${isSelected ? '#DE5A3D' : '#E2E8F0'}`,
                  boxShadow: isSelected ? '0 2px 8px rgba(222,90,61,0.25)' : 'none',
                  '&:hover': {
                    bgcolor: isSelected ? '#C8482D' : '#F1F5F9'
                  }
                }}
              >
                {category.label}
              </Box>
            );
          })}
        </Box>

        {/* Open Item Button */}
        {onOpenItemClick && (
          <Button
            variant="outlined"
            disabled={disabled}
            onClick={onOpenItemClick}
            startIcon={<AddRoundedIcon sx={{ fontSize: 16 }} />}
            sx={{
              borderRadius: '24px',
              textTransform: 'none',
              fontWeight: 800,
              fontSize: '0.8rem',
              whiteSpace: 'nowrap',
              bgcolor: '#FFF3EE',
              border: '1.2px solid #FFD5C8',
              color: '#DE5A3D',
              height: 40,
              px: 2,
              flexShrink: 0,
              boxShadow: 'none',
              '&:hover': {
                bgcolor: '#FFE4D6',
                borderColor: '#FFBB99',
                color: '#C8482D'
              },
              '&.Mui-disabled': {
                bgcolor: '#F1F5F9',
                borderColor: '#E2E8F0',
                color: '#94A3B8'
              }
            }}
          >
            Open Item
          </Button>
        )}
      </Stack>

      {subCategoryList.length > 0 && (
        <Box sx={{ display: 'flex', gap: 0.75, overflowX: 'auto', flexShrink: 0, px: 0.5, pb: 0.5 }}>
          {[['', 'All'], ...subCategoryList].map(([key, label]) => {
            const isSelected = activeSubCategory === key;
            return (
              <Box
                key={key || 'all-sub-categories'}
                component="button"
                type="button"
                aria-pressed={isSelected}
                onClick={() => setSubCategory(key)}
                sx={{
                  px: 1.75,
                  py: 0.6,
                  borderRadius: '24px',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                  fontFamily: 'inherit',
                  fontSize: '0.76rem',
                  fontWeight: 800,
                  bgcolor: isSelected ? '#131E2C' : '#FFFFFF',
                  color: isSelected ? '#FFFFFF' : '#475569',
                  border: `1.2px solid ${isSelected ? '#131E2C' : '#E2E8F0'}`
                }}
              >
                {label}
              </Box>
            );
          })}
        </Box>
      )}

      {/* Menu Item Cards Grid matching 4 to 5 cards per row on large screen */}
      <Box
        ref={gridRef}
        onScroll={handleGridScroll}
        sx={{
          flex: '1 1 0px',
          minHeight: 0,
          overflowY: 'auto',
          pr: 0.5,
          pt: 0.5,
          pb: 1,
          '&::-webkit-scrollbar': { width: 6 },
          '&::-webkit-scrollbar-thumb': { bgcolor: 'rgba(148,163,184,0.3)', borderRadius: 4 }
        }}
      >
        {/* A plain CSS grid: a layout wrapper per card was restyled on every tap, hundreds of them on a large menu. */}
        <Box sx={{ display: 'grid', gridTemplateColumns: GRID_COLUMNS, gap: viewMode === 'cards' ? 1.5 : 1.75 }}>
          {shownItems.slice(0, cardLimit).map((item) => {
            const itemId = item.id != null ? String(item.id) : '';
            const itemDbId = item._id != null ? String(item._id) : '';
            const itemName = item.name ? String(item.name).trim().toLowerCase() : '';
            const currentQty =
              (itemId && cartQtyByItemId[itemId]) ||
              (itemDbId && cartQtyByItemId[itemDbId]) ||
              (itemName && cartQtyByItemId[itemName]) ||
              0;
            return (
              <MenuItemCard
                key={item.id || item._id || item.name}
                item={item}
                disabled={disabled}
                onAdd={addItem}
                onQuantityChange={onQuantityChange ? changeQuantity : undefined}
                cartQty={currentQty}
                happyHourLabel={happyHourLabels[item.id]}
                viewMode={viewMode}
              />
            );
          })}
        </Box>
      </Box>

      {/* Empty State */}
      {!shownItems.length && (
        <Box
          sx={{
            p: 5,
            textAlign: 'center',
            borderRadius: '16px',
            border: '1.5px dashed #CBD5E1',
            bgcolor: '#F8FAFC'
          }}
        >
          <Typography variant="h5" sx={{ color: '#475569', fontWeight: 800 }}>
            No dishes match this category.
          </Typography>
          <Typography variant="body2" sx={{ color: '#94A3B8', mt: 0.5 }}>
            Try selecting another category or typing a different keyword in search.
          </Typography>
        </Box>
      )}
    </Stack>
  );
}

MenuList.propTypes = {
  activeCategory: PropTypes.string.isRequired,
  categories: PropTypes.arrayOf(PropTypes.object).isRequired,
  disabled: PropTypes.bool,
  items: PropTypes.arrayOf(PropTypes.object).isRequired,
  menuSearch: PropTypes.string.isRequired,
  onAddItem: PropTypes.func.isRequired,
  onCategoryChange: PropTypes.func.isRequired,
  onSearchChange: PropTypes.func.isRequired,
  onOpenItemClick: PropTypes.func,
  happyHourLabels: PropTypes.object,
  viewMode: PropTypes.string,
  categorySearch: PropTypes.bool,
  onCategorySearchChange: PropTypes.func,
  barSubCategories: PropTypes.bool
};
