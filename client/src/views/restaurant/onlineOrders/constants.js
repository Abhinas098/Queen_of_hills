export const GRADIENT = 'linear-gradient(135deg, #C2410C 0%, #F59E0B 100%)';

export const PLATFORM_COLOR = { zomato: '#CB202D', swiggy: '#E8710A' };

export const TABS = [
  { key: 'new', label: 'New' },
  { key: 'accepted', label: 'In kitchen' },
  { key: 'ready', label: 'Ready' },
  { key: 'closed', label: 'History' }
];

const ACTION_NAME = { accept: 'Accept', ready: 'Mark ready', reject: 'Reject' };

export const isInFlight = (action) => action?.state === 'queued' || action?.state === 'sent';

// Words that never claim more than is known: Dyno replying is not the platform agreeing.
export function describeAction(order) {
  const { action, platform } = order;
  if (!action) return null;
  const name = ACTION_NAME[action.kind];
  if (action.state === 'queued') return { severity: 'info', text: `${name}: waiting to be sent to ${platform}` };
  if (action.state === 'sent') return { severity: 'info', text: `${name}: sent to ${platform}, no reply yet` };
  if (action.state === 'reported') return { severity: 'warning', text: `${name}: sent, ${platform} has not confirmed yet` };
  if (action.state === 'confirmed') return { severity: 'success', text: `${name}: confirmed by ${platform}` };
  return { severity: 'error', text: `${name} failed: ${action.error}` };
}

export function ageOf(date) {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(date).getTime()) / 60000));
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours} h ago` : new Date(date).toLocaleDateString('en-IN');
}

export const HEALTH = {
  online: { color: 'success', label: 'connected' },
  offline: { color: 'error', label: 'not responding' },
  never: { color: 'default', label: 'never connected' },
  disabled: { color: 'default', label: 'turned off' }
};
