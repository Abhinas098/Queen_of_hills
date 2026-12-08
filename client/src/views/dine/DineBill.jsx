// The restaurant's own bill on the customer's phone: the same receipt template the counter prints.
// Shown in a frame that runs no scripts, since the bill carries names that people typed.
import { useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import LinearProgress from '@mui/material/LinearProgress';
import Stack from '@mui/material/Stack';
import PrintRoundedIcon from '@mui/icons-material/PrintRounded';

import { assetUrl } from '../../api/qrDine';
import { buildReceiptConfig } from '../restaurant/report/billReceiptConfig';
import { buildReceiptDoc, withAbsoluteLogo } from '../restaurant/tables/utils';

function billConfig(invoice) {
  const { row, restaurant } = invoice;
  const config = buildReceiptConfig(row, invoice.gstRegistered, invoice.vatRegistered, { hideHsnOnBillEnabled: invoice.hideHsnOnBillEnabled });
  return {
    ...config,
    // Printed and not yet paid: the ordinary bill copy, not a receipt.
    ...(row.unpaid && { isPaid: false, receiptType: 'bill', paymentMethod: '' }),
    restaurant: withAbsoluteLogo({ ...restaurant, logo: assetUrl(restaurant.logo) }),
    sectionData: invoice.sections || null
  };
}

const forScreen = (html) =>
  html.replace(/<script[\s\S]*?<\/script>/gi, '').replace('</head>', '<style>@media screen { html { background: #fff; } body { margin: 0 auto; box-shadow: none; } }</style></head>');

export default function DineBill({ invoice, actions }) {
  const [html, setHtml] = useState('');
  const [height, setHeight] = useState(420);
  const frame = useRef(null);
  const version = JSON.stringify(invoice);

  useEffect(() => {
    let stale = false;
    buildReceiptDoc(billConfig(invoice)).then((doc) => !stale && setHtml(forScreen(doc)));
    return () => {
      stale = true;
    };
  }, [version]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!html) return <LinearProgress />;
  return (
    <Stack spacing={1.5} sx={{ p: 1.5 }}>
      <Box sx={{ bgcolor: '#fff', border: '1px solid', borderColor: 'divider', borderRadius: '12px', overflow: 'hidden' }}>
        <Box
          component="iframe"
          ref={frame}
          title={`Bill ${invoice.billNo}`}
          sandbox="allow-same-origin allow-modals"
          srcDoc={html}
          onLoad={(event) => setHeight(event.target.contentDocument.body.scrollHeight + 24)}
          sx={{ display: 'block', width: '100%', height, border: 0 }}
        />
      </Box>
      <Stack direction="row" spacing={1} justifyContent="flex-end" flexWrap="wrap" useFlexGap>
        <Button variant="outlined" color="secondary" startIcon={<PrintRoundedIcon />} onClick={() => frame.current?.contentWindow?.print()}>
          Save PDF / Print
        </Button>
        {actions}
      </Stack>
    </Stack>
  );
}

DineBill.propTypes = { invoice: PropTypes.object.isRequired, actions: PropTypes.node };
