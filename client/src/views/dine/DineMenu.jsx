import PropTypes from 'prop-types';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import ScheduleRoundedIcon from '@mui/icons-material/ScheduleRounded';

import { money } from './dineUtils';
import { cardSx, Heading, Stepper, Thumb, VegMark } from './DineParts';

const needsChoice = (item) => item.choices.length > 0 || item.addOns.length > 0 || item.modifiers?.length > 0;
const priceText = (item) => (item.price > 0 ? money(item.price) : `From ${money(Math.min(...item.choices.map((c) => c.price)))}`);

function DishCard({ item, inCart, hidePrices, canOrder, onOpen, onQuickAdd, onQuickLess }) {
  const plain = !needsChoice(item);
  let action;
  if (!item.available) action = <Box sx={{ ...pill, color: 'text.secondary', borderColor: 'divider' }}>Sold out</Box>;
  else if (plain && inCart > 0) action = <Stepper filled size="small" quantity={inCart} name={item.name} onChange={(n) => (n > inCart ? onQuickAdd(item) : onQuickLess(item))} />;
  else {
    action = (
      <Button
        size="small"
        variant="outlined"
        aria-label={`Add ${item.name}`}
        disabled={!canOrder}
        onClick={(event) => {
          event.stopPropagation();
          if (plain) onQuickAdd(item);
          else onOpen(item);
        }}
        sx={{ bgcolor: '#fff', minWidth: 88, borderWidth: 1.5, borderRadius: '12px', py: 0.4, boxShadow: '0 4px 12px rgba(40,30,15,0.1)', '&:hover': { bgcolor: '#fff', borderWidth: 1.5 } }}
      >
        {inCart > 0 ? `ADD · ${inCart}` : 'ADD'}
      </Button>
    );
  }

  return (
    <Box onClick={() => item.available && onOpen(item)} sx={{ ...cardSx, display: 'flex', gap: 1.5, p: 1.75, cursor: item.available ? 'pointer' : 'default', opacity: item.available ? 1 : 0.6 }}>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <VegMark veg={item.veg} />
        <Typography component="button" type="button" sx={nameButton}>
          {item.name}
        </Typography>
        {!hidePrices && <Typography sx={{ fontWeight: 800, mt: 0.25 }}>{priceText(item)}</Typography>}
        {item.description && (
          <Typography sx={{ mt: 0.5, fontSize: 13.5, color: 'text.secondary', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
            {item.description}
          </Typography>
        )}
        <Stack direction="row" spacing={1.5} sx={{ mt: 0.75 }} flexWrap="wrap" useFlexGap>
          {item.prepTime && (
            <Stack direction="row" spacing={0.4} alignItems="center" sx={{ color: 'text.secondary' }}>
              <ScheduleRoundedIcon sx={{ fontSize: 14 }} />
              <Typography sx={{ fontSize: 12 }}>{item.prepTime}</Typography>
            </Stack>
          )}
          {needsChoice(item) && <Typography sx={{ fontSize: 12, fontWeight: 700, color: 'primary.main' }}>Customisable</Typography>}
        </Stack>
      </Box>
      <Stack alignItems="center" sx={{ flex: '0 0 auto', alignSelf: 'center' }}>
        <Thumb item={item} size={104} />
        <Box sx={{ mt: -2, position: 'relative' }}>{action}</Box>
      </Stack>
    </Box>
  );
}

const pill = { px: 1.5, py: 0.5, borderRadius: '12px', border: '1.5px solid', bgcolor: '#fff', fontSize: 12.5, fontWeight: 700 };
const nameButton = { display: 'block', mt: 0.75, p: 0, border: 0, bgcolor: 'transparent', textAlign: 'left', font: 'inherit', fontWeight: 700, fontSize: 16.5, lineHeight: 1.3, color: 'text.primary', cursor: 'pointer' };

DishCard.propTypes = {
  item: PropTypes.object.isRequired,
  inCart: PropTypes.number,
  hidePrices: PropTypes.bool,
  canOrder: PropTypes.bool,
  onOpen: PropTypes.func.isRequired,
  onQuickAdd: PropTypes.func.isRequired,
  onQuickLess: PropTypes.func.isRequired
};

export default function DineMenu({ groups, counts, ...actions }) {
  return (
    <Stack spacing={3.5}>
      {groups.map((group) => (
        <Box key={group.key} component="section">
          <Stack direction="row" alignItems="baseline" spacing={1} sx={{ mb: 1.5 }}>
            <Heading>{group.label}</Heading>
            <Typography sx={{ color: 'text.secondary', fontSize: 13 }}>{group.items.length}</Typography>
          </Stack>
          <Stack spacing={1.5}>
            {group.items.map((item) => (
              <DishCard key={item.id} item={item} inCart={counts.get(item.id) || 0} {...actions} />
            ))}
          </Stack>
        </Box>
      ))}
    </Stack>
  );
}

DineMenu.propTypes = { groups: PropTypes.array.isRequired, counts: PropTypes.instanceOf(Map).isRequired };
