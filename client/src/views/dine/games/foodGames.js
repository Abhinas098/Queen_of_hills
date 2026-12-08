// Questions and rounds for the two food games. Plain functions with no React, and the random
// source can be passed in, so the rules can be checked without a screen.

export const QUESTIONS = [
  { q: 'Which spice gives biryani its golden colour?', answer: 'Saffron', wrong: ['Cumin', 'Mustard seed', 'Fennel'] },
  { q: 'Paneer is made from which ingredient?', answer: 'Milk', wrong: ['Soybeans', 'Rice', 'Wheat'] },
  { q: 'Which bread is traditionally baked in a tandoor?', answer: 'Naan', wrong: ['Idli', 'Dosa', 'Poha'] },
  { q: 'Idli batter is made from rice and which lentil?', answer: 'Urad dal', wrong: ['Chana dal', 'Moong dal', 'Masoor dal'] },
  { q: 'In which country did pizza begin?', answer: 'Italy', wrong: ['France', 'Spain', 'Greece'] },
  { q: 'Which grain is the base of sushi?', answer: 'Rice', wrong: ['Wheat', 'Barley', 'Oats'] },
  { q: 'Which of these is a South Indian breakfast?', answer: 'Dosa', wrong: ['Rajma', 'Litti', 'Dhokla'] },
  { q: 'Thukpa, a noodle soup, comes from which cuisine?', answer: 'Himalayan', wrong: ['Goan', 'Chettinad', 'Bengali'] },
  { q: 'Gulab jamun is soaked in what?', answer: 'Sugar syrup', wrong: ['Curd', 'Buttermilk', 'Tamarind water'] },
  { q: 'Which fruit is called the king of fruits in India?', answer: 'Mango', wrong: ['Banana', 'Guava', 'Papaya'] },
  { q: 'The heat of a chilli is measured in what?', answer: 'Scoville units', wrong: ['Decibels', 'Pascals', 'Joules'] },
  { q: 'Tofu is made from which bean?', answer: 'Soybean', wrong: ['Kidney bean', 'Black bean', 'Green pea'] }
];

export const DISHES = [
  { icon: '🍕', name: 'Pizza' },
  { icon: '🍔', name: 'Burger' },
  { icon: '🍜', name: 'Noodles' },
  { icon: '🍰', name: 'Cake' },
  { icon: '🍵', name: 'Tea' },
  { icon: '🥭', name: 'Mango' },
  { icon: '🍩', name: 'Donut' },
  { icon: '🌮', name: 'Taco' },
  { icon: '🍣', name: 'Sushi' },
  { icon: '🥗', name: 'Salad' },
  { icon: '🍦', name: 'Ice cream' },
  { icon: '🍟', name: 'Fries' }
];

export const QUIZ_LENGTH = 6;
export const RUSH_SECONDS = 30;
export const RUSH_TILES = 6;
export const RUSH_PENALTY = 2;

// A fresh random order; the list that was given is left as it was.
export function shuffle(list, random = Math.random) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// The questions of one game, each with its four answers in a new order.
export function pickQuestions(count = QUIZ_LENGTH, random = Math.random) {
  return shuffle(QUESTIONS, random)
    .slice(0, count)
    .map((item) => ({ q: item.q, answer: item.answer, options: shuffle([item.answer, ...item.wrong], random) }));
}

// One order in Kitchen Rush: the dish asked for, and the plates to choose from (it is always one of them).
export function makeRound(previousName = '', random = Math.random) {
  const pool = DISHES.filter((dish) => dish.name !== previousName);
  const target = pool[Math.floor(random() * pool.length)];
  const others = shuffle(
    DISHES.filter((dish) => dish.name !== target.name),
    random
  ).slice(0, RUSH_TILES - 1);
  return { target, tiles: shuffle([target, ...others], random) };
}
