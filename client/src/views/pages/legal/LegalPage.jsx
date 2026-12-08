// Public Terms of Service and Privacy Policy for ServeOps. Company details follow softynex.in/legal.
import PropTypes from 'prop-types';
import { useEffect } from 'react';
import { Link } from 'react-router-dom';

import Box from '@mui/material/Box';
import Container from '@mui/material/Container';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';

const COMPANY = 'Softynex (OPC) Private Limited';
const ADDRESS = 'Opposite Baghajatin Park Main Gate, Ward No. 17, College Para, Siliguri, West Bengal 734001, India';

const PAGES = {
  terms: {
    title: 'Terms of Service',
    other: { to: '/privacy', label: 'Privacy Policy' },
    intro: `These terms govern the use of ServeOps, software provided by ${COMPANY}. Use of ServeOps is also governed by the agreement signed for your business. By signing in you accept these terms.`,
    sections: [
      [
        'Your account',
        [
          'Your business decides who may sign in and what each person may do.',
          'Keep passwords private. Actions taken with your accounts are your responsibility.'
        ]
      ],
      [
        'Your data and records',
        [
          'The data entered into ServeOps belongs to your business.',
          'Your business controls that data and is responsible for entering, changing, keeping, backing up and removing it, at its own risk.',
          'Your business is responsible for the accuracy and completeness of its bills, accounts and returns, and for meeting all tax, accounting and record keeping laws that apply to it, including GST.'
        ]
      ],
      [
        'Acceptable use',
        [
          'Use ServeOps only for lawful business purposes, including lawful billing and record keeping.',
          'Do not disrupt the service, probe it for vulnerabilities without permission, or try to reach another business’s data.'
        ]
      ],
      [
        'Intellectual property',
        [`ServeOps, its design and the Softynex name are owned by ${COMPANY} or its licensors and may not be copied or resold without permission.`]
      ],
      [
        'Limitation of liability',
        [
          'ServeOps is provided "as is". To the extent permitted by law, Softynex is not liable for indirect or consequential loss, or for loss caused by how your business or its users handle its data.'
        ]
      ],
      ['Governing law', ['These terms are governed by the laws of India. Courts at Siliguri, West Bengal have exclusive jurisdiction over any dispute.']]
    ]
  },
  privacy: {
    title: 'Privacy Policy',
    other: { to: '/terms', label: 'Terms of Service' },
    intro: `This policy explains what personal data ${COMPANY} handles through ServeOps, how it is used, and the rights you have under the Digital Personal Data Protection Act, 2023.`,
    sections: [
      [
        'Data collected',
        [
          'Staff account details: name, email, phone and role.',
          'Data your business enters: orders, bills, payments, stock, and guest or customer details such as name, phone, address, GSTIN and identity documents.',
          'Technical data needed to run the service, such as IP address, browser or device type and activity logs.'
        ]
      ],
      [
        'How it is used',
        [
          'To provide the service your business asks for, support it and keep it secure.',
          'To send messages your business has set up, such as bills or greetings by email or WhatsApp.'
        ]
      ],
      [
        'Third parties',
        ['Hosting, email, messaging and e-invoicing providers process data only as needed to deliver the features your business uses.']
      ],
      [
        'Storage and retention',
        [
          'Each business’s data is held in its own database on its behalf.',
          'It is kept for the life of the contract and for 30 days after termination, then deleted, unless your authorised administrators remove it earlier.'
        ]
      ],
      [
        'Your rights',
        [
          'You may ask what personal data is held about you, and ask for it to be corrected or deleted. A reply is sent within 30 days.',
          'If you are a customer of a restaurant or hotel that uses ServeOps, contact that business first, as it controls your data.'
        ]
      ],
      ['Grievance Officer', ['Rana Protap Nath, Data Protection Officer', 'Email: ranaswasteh@gmail.com', ADDRESS]]
    ]
  }
};

export default function LegalPage({ page }) {
  const { title, intro, sections, other } = PAGES[page];

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [page]);

  return (
    // Legal text stays in English: a translation could change its legal meaning.
    <Box translate="no" sx={{ minHeight: '100vh', bgcolor: 'grey.50', py: { xs: 2, sm: 5 } }}>
      <Container maxWidth="md" sx={{ px: { xs: 2, sm: 3 } }}>
        <Stack direction="row" justifyContent="space-between" flexWrap="wrap" useFlexGap spacing={1} sx={{ mb: 2 }}>
          <Typography component={Link} to="/login" color="primary" variant="body2">
            Back to sign in
          </Typography>
          <Typography component={Link} to={other.to} color="primary" variant="body2">
            {other.label}
          </Typography>
        </Stack>
        <Paper variant="outlined" sx={{ p: { xs: 2.5, sm: 5 }, borderRadius: 3 }}>
          <Typography variant="h2" component="h1" sx={{ mb: 2 }}>
            {title}
          </Typography>
          <Typography variant="body1">{intro}</Typography>
          {sections.map(([heading, lines]) => (
            <Box key={heading} sx={{ mt: 3 }}>
              <Typography variant="h4" component="h2" sx={{ mb: 1 }}>
                {heading}
              </Typography>
              {lines.map((line) => (
                <Typography key={line} variant="body1" sx={{ mb: 0.75 }}>
                  {line}
                </Typography>
              ))}
            </Box>
          ))}
          <Typography variant="body2" color="text.secondary" sx={{ mt: 4 }}>
            {COMPANY}, {ADDRESS}. info@softynex.in, +91 90935 00450.
          </Typography>
        </Paper>
      </Container>
    </Box>
  );
}

LegalPage.propTypes = { page: PropTypes.oneOf(['terms', 'privacy']).isRequired };
