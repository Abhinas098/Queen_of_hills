// Choices a customer can make on a dish that cost nothing: spice level, ice, and the like. They go to
// the kitchen or bar as the line's note. Priced extras are add-ons, each its own menu item.
const { isDrink, beverageCategories } = require("./ticketDocuments");

const pick = (name, options, multi = false) => ({ name, options, multi, required: false });

const FOOD = [pick("Spice level", ["Less spicy", "Medium spicy", "Extra spicy"]), pick("Preferences", ["No onion", "No garlic", "Less oil", "Less salt"], true)];
const DRINK = [pick("How you like it", ["Chilled", "No ice", "Less ice", "Less sugar"], true)];
const LIQUOR = [pick("Serve with", ["Ice", "No ice", "Water", "Soda"], true)];
const SWEET = /dessert|sweet|ice.?cream|mithai|bakery|cake/i;

const own = (item) =>
  (item.qrModifiers || [])
    .map((group) => ({ name: group.name, options: [...(group.options || [])], multi: !!group.multi, required: !!group.required }))
    .filter((group) => group.name && group.options.length);

/** A function giving each menu item its choices: the item's own, else the usual ones for its kind. */
async function modifiersFor(settings) {
  const standard = settings.standardModifiers !== false;
  const categories = standard ? await beverageCategories() : null;
  return (item) => {
    const mine = own(item);
    if (mine.length) return mine;
    if (!standard || item.isCombo || SWEET.test(`${item.category} ${item.subCategory || ""}`)) return [];
    if (item.isLiquor) return LIQUOR;
    return isDrink(item, {}, categories) ? DRINK : FOOD;
  };
}

// The picks a phone sent, as note text. Only choices the dish offers are accepted.
function modifierNote(groups, sent, itemName, fail) {
  const picked = Array.isArray(sent) ? sent.slice(0, 40) : [];
  const words = [];
  let used = 0;
  for (const group of groups) {
    const chosen = [...new Set(picked.filter((p) => p?.group === group.name && group.options.includes(p.option)).map((p) => p.option))];
    if (group.required && !chosen.length) fail(`${itemName}: please choose ${group.name}`);
    if (!group.multi && chosen.length > 1) fail(`${itemName}: choose only one ${group.name}`);
    used += chosen.length;
    words.push(...chosen);
  }
  if (used < picked.length) fail(`${itemName}: a choice is no longer offered. Please add it again.`);
  return words.join(", ");
}

// For saving a menu item: tidy groups, at most 8 with 15 choices each.
function cleanModifiers(value) {
  let list = value;
  if (typeof list === "string") {
    try {
      list = JSON.parse(list);
    } catch {
      list = [];
    }
  }
  const word = (text) => String(text ?? "").replace(/[<>]/g, "").trim().slice(0, 40);
  const names = new Set();
  return (Array.isArray(list) ? list : [])
    .map((group) => ({
      name: word(group?.name),
      options: [...new Set((Array.isArray(group?.options) ? group.options : []).map(word).filter(Boolean))].slice(0, 15),
      multi: !!group?.multi,
      required: !!group?.required,
    }))
    .filter((group) => group.name && group.options.length && !names.has(group.name) && names.add(group.name))
    .slice(0, 8);
}

module.exports = { modifiersFor, modifierNote, cleanModifiers };
