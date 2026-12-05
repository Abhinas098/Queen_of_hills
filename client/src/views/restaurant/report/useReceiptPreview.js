import { useEffect, useState } from 'react';

import { buildReceiptDoc, buildThermalReceiptHtml } from '../tables/utils';

const forScreen = (html) => html.replace(/<script[\s\S]*?<\/script>/gi, '').replace('</body>', '<div style="height:40px"></div></body>');

// The on-screen bill, built the same way as the thermal print, so a Section-wise Bill shows its
// sections. The normal bill shows until that answer arrives. `deps` say when the bill has changed.
export default function useReceiptPreview(config, deps) {
  const [built, setBuilt] = useState({ plain: '', html: '' });
  const plain = config ? forScreen(buildThermalReceiptHtml(config)) : '';

  useEffect(() => {
    if (!config) return undefined;
    let cancelled = false;
    buildReceiptDoc(config)
      .then((html) => {
        if (!cancelled) setBuilt({ plain, html: forScreen(html) });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps

  // An answer for another bill is not shown.
  return built.plain === plain && built.html ? built.html : plain;
}
