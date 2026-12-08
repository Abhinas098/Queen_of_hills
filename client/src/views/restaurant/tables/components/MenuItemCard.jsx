import PropTypes from 'prop-types';
import { memo, useState } from 'react';

import AccessTimeRoundedIcon from '@mui/icons-material/AccessTimeRounded';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import VisibilityRoundedIcon from '@mui/icons-material/VisibilityRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import Dialog from '@mui/material/Dialog';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';

import useAuth from '../../../../hooks/useAuth';
import { formatCurrency } from '../utils';
import ComboInfoButton from './ComboInfoButton';

const HAPPY_HOUR_BADGE_SX = {
  display: 'inline-block',
  maxWidth: '100%',
  px: 0.85,
  py: 0.2,
  borderRadius: '10px',
  bgcolor: '#5B21B6',
  color: '#FFFFFF',
  fontSize: '0.64rem',
  fontWeight: 800,
  whiteSpace: 'nowrap',
  overflow: 'hidden',
  textOverflow: 'ellipsis'
};

function MenuItemCard({ cartQty = 0, disabled = false, happyHourLabel, item, onAdd, onQuantityChange, viewMode = 'visual' }) {
  const [descOpen, setDescOpen] = useState(false);
  const { printConfig } = useAuth();
  const isCombo = Boolean(printConfig?.comboEnabled && item.isCombo);

  const isVeg = item.dietaryType
    ? item.dietaryType === 'veg'
    : item.isVeg === true ||
      item.type === 'veg' ||
      String(item.foodType || '').toLowerCase() === 'veg';

  // Tag highlight label for top-left badge (e.g., Chef's Special, Fresh Bake, Bestseller, etc.)
  const badgeTag = item.tag || item.specialTag || (item.isSpecial ? "Chef's Special" : null);

  // ─── CARDS VIEW (Clean Compact Tile matching User's Screenshot) ─────────────────
  if (viewMode === 'cards') {
    const isInCart = Boolean(cartQty && cartQty > 0);

    return (
      <>
        <Card
          elevation={0}
          onClick={() => !disabled && onAdd(item.id)}
          sx={{
            p: 1.25,
            borderRadius: '16px',
            border: isInCart ? '1.5px solid #DE5A3D' : '1.2px solid #EAE6DF',
            bgcolor: isInCart ? '#FFF9F7' : '#FFFFFF',
            boxShadow: isInCart ? '0 4px 14px rgba(222,90,61,0.12)' : '0 2px 6px rgba(0,0,0,0.02)',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            cursor: disabled ? 'default' : 'pointer',
            height: '100%',
            minHeight: 74,
            position: 'relative',
            transition: 'transform 0.18s cubic-bezier(0.4, 0, 0.2, 1)',
            '&:hover': disabled ? {} : {
              transform: 'translateY(-2px)',
              boxShadow: '0 8px 18px rgba(222,90,61,0.14)',
              borderColor: '#DE5A3D'
            }
          }}
        >
          {/* Top Row: Veg/Non-Veg icon + Item Name + Prep Time */}
          <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1} sx={{ minWidth: 0, mb: 0.75 }}>
            <Stack direction="row" alignItems="center" spacing={0.8} sx={{ minWidth: 0, flex: 1, overflow: 'hidden' }}>
              {/* Veg / Non-Veg Icon */}
              <Box
                sx={{
                  width: 15,
                  height: 15,
                  borderRadius: '3.5px',
                  bgcolor: '#FFFFFF',
                  border: `1.4px solid ${isVeg ? '#16A34A' : '#DC2626'}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0
                }}
              >
                <Box
                  sx={{
                    width: 6,
                    height: 6,
                    borderRadius: '50%',
                    bgcolor: isVeg ? '#16A34A' : '#DC2626'
                  }}
                />
              </Box>

              {/* Dish Name */}
              <Typography
                variant="subtitle2"
                noWrap
                sx={{
                  fontWeight: 800,
                  fontSize: '0.82rem',
                  color: isInCart ? '#9C341E' : '#131E2C',
                  letterSpacing: '-0.01em'
                }}
              >
                {item.name}
              </Typography>
              {isCombo && <ComboInfoButton item={item} />}
            </Stack>

            {/* Prep Time pill if present */}
            {item.prepTime ? (
              <Box
                sx={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 0.3,
                  px: 0.65,
                  py: 0.15,
                  borderRadius: '10px',
                  border: '1px solid #E2E8F0',
                  bgcolor: '#F8FAFC',
                  color: '#64748B',
                  fontSize: '0.62rem',
                  fontWeight: 700,
                  whiteSpace: 'nowrap',
                  flexShrink: 0
                }}
              >
                <AccessTimeRoundedIcon sx={{ fontSize: 10, color: '#94A3B8' }} />
                {item.prepTime}
              </Box>
            ) : null}
          </Stack>

          {happyHourLabel && (
            <Box sx={{ mb: 0.5 }}>
              <Box sx={HAPPY_HOUR_BADGE_SX}>{happyHourLabel}</Box>
            </Box>
          )}

          {/* Bottom Row: Price + Quantity Stepper or Soft Add Button */}
          <Stack direction="row" alignItems="center" justifyContent="space-between">
            <Typography
              variant="subtitle1"
              sx={{
                fontWeight: 900,
                color: '#DE5A3D',
                fontSize: '0.92rem',
                lineHeight: 1
              }}
            >
              {formatCurrency(item.price)}
            </Typography>

            {isInCart ? (
              <Stack
                direction="row"
                alignItems="center"
                spacing={0.5}
                onClick={(e) => e.stopPropagation()}
                sx={{
                  bgcolor: '#DE5A3D',
                  color: '#FFFFFF',
                  borderRadius: '8px',
                  px: 0.75,
                  py: 0.2,
                  boxShadow: '0 2px 8px rgba(222,90,61,0.3)'
                }}
              >
                <Box
                  component="span"
                  sx={{
                    fontSize: '0.72rem',
                    fontWeight: 800,
                    letterSpacing: '0.02em',
                    px: 0.2
                  }}
                >
                  {cartQty} in cart
                </Box>
                <Box
                  onClick={() => !disabled && onAdd(item.id)}
                  sx={{
                    width: 18,
                    height: 18,
                    borderRadius: '4px',
                    bgcolor: 'rgba(255,255,255,0.25)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    '&:hover': { bgcolor: 'rgba(255,255,255,0.4)' }
                  }}
                >
                  <AddRoundedIcon sx={{ fontSize: 13, color: '#FFFFFF' }} />
                </Box>
              </Stack>
            ) : (
              <Box
                sx={{
                  width: 24,
                  height: 24,
                  borderRadius: '8px',
                  bgcolor: '#FFF1EC',
                  border: '1px solid #FFD5C8',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#DE5A3D',
                  transition: 'all 0.15s ease',
                  '&:hover': {
                    bgcolor: '#DE5A3D',
                    color: '#FFFFFF'
                  }
                }}
              >
                <AddRoundedIcon sx={{ fontSize: 15 }} />
              </Box>
            )}
          </Stack>
        </Card>
      </>
    );
  }

  // ─── VISUAL PHOTO VIEW (Clean Photo View) ──────────────────────────────────
  const isInCart = Boolean(cartQty && cartQty > 0);

  return (
    <>
      <Card
        elevation={0}
        onClick={() => !disabled && onAdd(item.id)}
        sx={{
          height: '100%',
          borderRadius: '16px',
          border: isInCart ? '1.8px solid #DE5A3D' : '1.2px solid #EAE6DF',
          bgcolor: isInCart ? '#FFF9F7' : '#FFFFFF',
          boxShadow: isInCart ? '0 4px 16px rgba(222,90,61,0.18)' : '0 2px 8px rgba(0,0,0,0.02)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          cursor: disabled ? 'default' : 'pointer',
          transition: 'transform 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
          '&:hover': disabled ? {} : {
            transform: 'translateY(-3px)',
            boxShadow: '0 12px 24px rgba(222,90,61,0.16)',
            borderColor: '#DE5A3D'
          }
        }}
      >
        {/* Top Image & Badge Area */}
        <Box sx={{ position: 'relative', width: '100%', height: 96, bgcolor: '#111827', flexShrink: 0, overflow: 'hidden' }}>
          {item.image ? (
            <Box
              sx={{
                width: '100%',
                height: '100%',
                backgroundImage: `url(${item.image})`,
                backgroundSize: 'cover',
                backgroundPosition: 'center',
                transition: 'transform 0.3s ease',
                '&:hover': { transform: 'scale(1.05)' }
              }}
            />
          ) : (
            <Box
              sx={{
                width: '100%',
                height: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                bgcolor: '#1E293B',
                color: '#94A3B8'
              }}
            >
              <Typography variant="caption" sx={{ fontWeight: 800, fontSize: '0.8rem', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                {item.categoryLabel || item.name}
              </Typography>
            </Box>
          )}

          {/* Bottom subtle shadow/gradient on image for depth */}
          <Box
            sx={{
              position: 'absolute',
              bottom: 0,
              left: 0,
              right: 0,
              height: 40,
              background: 'linear-gradient(to top, rgba(0,0,0,0.45) 0%, transparent 100%)',
              pointerEvents: 'none'
            }}
          />

          {happyHourLabel && (
            <Box sx={{ position: 'absolute', left: 8, right: 8, bottom: 6, zIndex: 2 }}>
              <Box sx={HAPPY_HOUR_BADGE_SX}>{happyHourLabel}</Box>
            </Box>
          )}

          {/* Top Left Veg / Non-Veg Indicator + Tag Badge */}
          <Stack direction="row" alignItems="center" spacing={0.6} sx={{ position: 'absolute', top: 8, left: 8, zIndex: 2 }}>
            <Box
              sx={{
                width: 17,
                height: 17,
                borderRadius: '4px',
                bgcolor: '#FFFFFF',
                border: `1.5px solid ${isVeg ? '#16A34A' : '#DC2626'}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 2px 4px rgba(0,0,0,0.25)'
              }}
            >
              <Box
                sx={{
                  width: 6.5,
                  height: 6.5,
                  borderRadius: '50%',
                  bgcolor: isVeg ? '#16A34A' : '#DC2626'
                }}
              />
            </Box>

            {badgeTag && (
              <Box
                sx={{
                  px: 1,
                  py: 0.25,
                  borderRadius: '12px',
                  bgcolor: 'rgba(0, 0, 0, 0.72)',
                  backdropFilter: 'blur(6px)',
                  color: '#FFFFFF',
                  fontSize: '0.64rem',
                  fontWeight: 800,
                  letterSpacing: '0.01em',
                  whiteSpace: 'nowrap',
                  boxShadow: '0 2px 4px rgba(0,0,0,0.2)'
                }}
              >
                {badgeTag}
              </Box>
            )}
          </Stack>

          {/* Top Right Prep Time / In-Cart Chip */}
          <Stack direction="row" spacing={0.5} sx={{ position: 'absolute', top: 8, right: 8, zIndex: 2 }}>
            {isInCart && (
              <Box
                sx={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  px: 0.85,
                  py: 0.25,
                  borderRadius: '14px',
                  bgcolor: '#DE5A3D',
                  boxShadow: '0 2px 6px rgba(222,90,61,0.4)',
                  color: '#FFFFFF',
                  fontSize: '0.64rem',
                  fontWeight: 900
                }}
              >
                {cartQty} IN CART
              </Box>
            )}
            {item.prepTime && (
              <Box
                sx={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 0.35,
                  px: 0.85,
                  py: 0.25,
                  borderRadius: '14px',
                  bgcolor: 'rgba(0, 0, 0, 0.72)',
                  backdropFilter: 'blur(6px)',
                  boxShadow: '0 2px 4px rgba(0,0,0,0.2)',
                  color: '#FFFFFF',
                  fontSize: '0.65rem',
                  fontWeight: 800
                }}
              >
                <AccessTimeRoundedIcon sx={{ fontSize: 11, color: '#FFFFFF' }} />
                {item.prepTime}
              </Box>
            )}
          </Stack>
        </Box>

        {/* Content Area */}
        <Stack sx={{ p: 1.25, flexGrow: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <Box>
            <Stack direction="row" sx={{ alignItems: 'flex-start', justifyContent: 'space-between', gap: 0.5, mb: 0.2 }}>
              <Typography
                variant="subtitle1"
                sx={{
                  fontWeight: 800,
                  fontSize: '0.84rem',
                  color: isInCart ? '#9C341E' : '#131E2C',
                  lineHeight: 1.2,
                  display: '-webkit-box',
                  WebkitLineClamp: 1,
                  WebkitBoxOrient: 'vertical',
                  overflow: 'hidden'
                }}
              >
                {item.name}
              </Typography>
              {isCombo && <ComboInfoButton item={item} />}
              {!isCombo && item.description && (
                <Tooltip title="View description" arrow>
                  <IconButton
                    size="small"
                    onClick={(e) => {
                      e.stopPropagation();
                      setDescOpen(true);
                    }}
                    sx={{ flexShrink: 0, mt: '-3px', color: '#DE5A3D', p: 0.2, '&:hover': { bgcolor: '#FFE8E0' } }}
                  >
                    <VisibilityRoundedIcon sx={{ fontSize: 14 }} />
                  </IconButton>
                </Tooltip>
              )}
            </Stack>

            <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 800, fontSize: '0.66rem', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              {item.categoryLabel || item.category || 'MENU'}
            </Typography>
          </Box>

          {/* Bottom Price & Terracotta Button / Stepper */}
          <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', mt: 0.75, pt: 0.5, borderTop: '1px solid #F1ECE8' }}>
            <Box>
              <Typography variant="caption" sx={{ color: '#94A3B8', fontSize: '0.62rem', display: 'block', fontWeight: 600, mb: 0 }}>
                Price
              </Typography>
              <Typography variant="subtitle1" sx={{ fontWeight: 900, color: '#DE5A3D', fontSize: '0.92rem', lineHeight: 1.1 }}>
                {formatCurrency(item.price)}
              </Typography>
            </Box>

            {isInCart ? (
              <Stack
                direction="row"
                alignItems="center"
                spacing={0.5}
                onClick={(e) => {
                  e.stopPropagation();
                  if (!disabled) onAdd(item.id);
                }}
                sx={{
                  bgcolor: '#DE5A3D',
                  color: '#FFFFFF',
                  borderRadius: '8px',
                  px: 0.85,
                  py: 0.25,
                  boxShadow: '0 2px 8px rgba(222,90,61,0.3)',
                  cursor: 'pointer',
                  '&:hover': { bgcolor: '#C8482D' }
                }}
              >
                <Typography
                  sx={{
                    fontSize: '0.72rem',
                    fontWeight: 800,
                    letterSpacing: '0.02em',
                    color: '#FFFFFF'
                  }}
                >
                  {cartQty} in cart
                </Typography>
                <Box
                  sx={{
                    width: 18,
                    height: 18,
                    borderRadius: '4px',
                    bgcolor: 'rgba(255,255,255,0.25)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    '&:hover': { bgcolor: 'rgba(255,255,255,0.45)' }
                  }}
                >
                  <AddRoundedIcon sx={{ fontSize: 13, color: '#FFFFFF' }} />
                </Box>
              </Stack>
            ) : (
              <Button
                disabled={disabled}
                variant="contained"
                disableElevation
                size="small"
                onClick={(e) => {
                  e.stopPropagation();
                  onAdd(item.id);
                }}
                startIcon={<AddRoundedIcon sx={{ fontSize: 15 }} />}
                sx={{
                  bgcolor: '#FFF1EC',
                  color: '#DE5A3D',
                  borderRadius: '8px',
                  px: 1.25,
                  py: 0.35,
                  fontWeight: 800,
                  fontSize: '0.75rem',
                  textTransform: 'none',
                  boxShadow: 'none',
                  '&:hover': {
                    bgcolor: '#DE5A3D',
                    color: '#FFFFFF',
                    boxShadow: '0 4px 12px rgba(222,90,61,0.25)'
                  },
                  '&.Mui-disabled': {
                    bgcolor: '#F1F5F9',
                    color: '#94A3B8'
                  }
                }}
              >
                Add
              </Button>
            )}
          </Stack>
        </Stack>
      </Card>

      {/* Description dialog */}
      {descOpen && (
        <Dialog
          open={descOpen}
          onClose={() => setDescOpen(false)}
          maxWidth="xs"
          fullWidth
          PaperProps={{ sx: { borderRadius: 3.5, overflow: 'hidden' } }}
        >
          <DialogTitle component="div" sx={{ pb: 1, pr: 5 }}>
            <Typography variant="h5" component="div" fontWeight={700}>
              {item.name}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {item.categoryLabel} · {formatCurrency(item.price)}
            </Typography>
            <IconButton size="small" onClick={() => setDescOpen(false)} sx={{ position: 'absolute', top: 10, right: 10 }}>
              <CloseRoundedIcon fontSize="small" />
            </IconButton>
          </DialogTitle>
          <DialogContent sx={{ pt: 0, pb: 2.5 }}>
            <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.7, whiteSpace: 'pre-wrap' }}>
              {item.description}
            </Typography>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

// A tenant can have hundreds of cards on screen; only re-render the ones whose props changed.
export default memo(MenuItemCard);

MenuItemCard.propTypes = {
  cartQty: PropTypes.number,
  disabled: PropTypes.bool,
  happyHourLabel: PropTypes.string,
  item: PropTypes.object.isRequired,
  onAdd: PropTypes.func.isRequired,
  onQuantityChange: PropTypes.func,
  viewMode: PropTypes.string
};
