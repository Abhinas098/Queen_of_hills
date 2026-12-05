// navigator.clipboard exists only on https and localhost. A page opened by IP over http needs the old way.
export default async function copyText(value) {
  if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(value);
  // Inside the open dialog, or its focus trap takes the selection away again.
  const host = document.activeElement?.closest('[role="dialog"]') || document.body;
  const box = document.createElement('textarea');
  box.value = value;
  box.setAttribute('readonly', '');
  box.style.cssText = 'position:fixed;opacity:0';
  host.appendChild(box);
  box.select();
  const copied = document.execCommand('copy');
  box.remove();
  if (!copied) throw new Error('Could not copy. Select the text and copy it.');
  return undefined;
}
