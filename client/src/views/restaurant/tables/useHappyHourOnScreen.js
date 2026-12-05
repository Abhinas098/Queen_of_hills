import { useEffect, useMemo, useRef, useState } from 'react';

import { fetchRunningHappyHour } from '../../../api/happyHour';

const REFRESH_MS = 30 * 1000;

// Short badge text for one offer on one menu item, or "" when the offer does not cover it.
// Mirrors server/utils/happyHourPricing.js targetsLine().
function badgeText(offer, item) {
  const listed = (offer.items || []).filter((entry) => String(entry.menuItem) === String(item.id));

  if (offer.offerType === 'special-price') {
    return listed.map((entry) => `${entry.rateLabel ? `${entry.rateLabel} ` : ''}₹${entry.specialPrice}`).join(', ');
  }

  const inCategory = (offer.categories || []).includes(String(item.category || '').toLowerCase());
  if (!listed.length && !inCategory) return '';
  const text = offer.offerType === 'percent' ? `${offer.percent}% OFF` : `Buy ${offer.buyQty} Get ${offer.getQty}`;
  // Name the sizes when the offer covers only some of them.
  if (inCategory || listed.some((entry) => !entry.sizeOnly)) return text;
  return `${listed.map((entry) => entry.rateLabel || 'Regular').join(', ')} ${text}`;
}

// What the order screen shows for the offers running now on this order's channel.
export default function useHappyHourOnScreen({ enabled, channel, menuItems, off, graceOn }) {
  const [offers, setOffers] = useState([]);
  // Moves on its own, so a bar or badge goes away when its time ends and not at the next reload.
  const [now, setNow] = useState(() => Date.now());

  const offersRef = useRef(offers);
  offersRef.current = offers;

  useEffect(() => {
    // `now` only matters when an offer's end passes; changing it more often would re-render the
    // whole order screen for nothing.
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNow((previous) => {
        const someEnded = offersRef.current.some((offer) => {
          const end = new Date(offer.endsAt).getTime();
          return end > previous && end <= current;
        });
        return someEnded ? current : previous;
      });
    }, 5000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!enabled) return undefined;
    let active = true;
    const load = () =>
      fetchRunningHappyHour()
        .then((data) => active && setOffers(data))
        // Only the label and badges depend on this; prices are decided by the server. A failed
        // refresh keeps the offers whose slot has not ended.
        .catch(() => active && setOffers((list) => list.filter((offer) => new Date(offer.endsAt) > new Date())));
    load();
    // Also refresh on coming back to the window, so a new offer does not wait for the timer.
    window.addEventListener('focus', load);
    const timer = window.setInterval(load, REFRESH_MS);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', load);
    };
    // channel: reload when another kind of table or order is opened.
  }, [enabled, channel]);

  return useMemo(() => {
    const running =
      enabled && channel
        ? offers.filter((offer) => (offer.channels || []).includes(channel) && new Date(offer.endsAt).getTime() > now)
        : [];
    // An offer in grace time counts only once staff turn grace on for this order.
    const applying = off ? [] : running.filter((offer) => !offer.grace || graceOn);
    const labels = {};

    if (applying.length) {
      for (const item of menuItems) {
        const texts = applying.map((offer) => badgeText(offer, item)).filter(Boolean);
        if (texts.length) labels[item.id] = texts.join(' + ');
      }
    }

    // With several offers, the one that lasts longest decides the time shown.
    const endsAt = running.reduce((latest, offer) => (offer.endsAt > latest ? offer.endsAt : latest), '');
    // Only when every running offer is past its own end is the screen in grace time.
    const grace = running.length > 0 && running.every((offer) => offer.grace);
    const graceSeconds = grace ? (Number(running[0].graceMinutes) || 0) * 60 : 0;
    return { running: running.length > 0, endsAt, grace, graceSeconds, labels, offers: applying };
  }, [enabled, channel, offers, menuItems, off, graceOn, now]);
}
