/// In-app Terms & Conditions and Privacy Policy for the ServeOps Restaurant app.
///
/// Bundled in the app (not a web link) so they open offline and before sign-in. Company facts are
/// taken from softynex.in (footer + /legal/privacy-policy + /legal/terms-of-service, read
/// 2026-12-01). When the published policy changes, update [LegalTexts.updated] and the sections
/// here in the same release. A store build may also link the web copies (LegalConfig).
class LegalSection {
  final String heading;
  final List<String> paragraphs;
  const LegalSection(this.heading, this.paragraphs);
}

class LegalDoc {
  final String title;
  final String intro;
  final List<LegalSection> sections;
  const LegalDoc(this.title, this.intro, this.sections);
}

class LegalTexts {
  LegalTexts._();

  static const updated = '1 December 2026';
  static const company = 'Softynex (OPC) Private Limited';
  static const address =
      'Opposite Baghajatin Park Main Gate, Ward No. 17, College Para, Siliguri, West Bengal 734001, India';
  static const supportEmail = 'info@softynex.in';
  static const supportPhone = '+91 90935 00450';
  static const grievanceName = 'Rana Protap Nath';
  static const grievanceRole = 'Data Protection Officer';
  static const grievanceEmail = 'ranaswasteh@gmail.com';
  static const website = 'https://softynex.in';

  static const _contact = 'Contact: $company, $address. Email $supportEmail, phone $supportPhone '
      '(Mon–Sat, 10:00 AM – 6:00 PM IST).';

  static const terms = LegalDoc(
    'Terms & Conditions',
    'These terms apply to the ServeOps Restaurant mobile app ("the App"), made by $company '
        '("Softynex", "we"). The App is a work tool for restaurants, bars and hotels that hold a '
        'ServeOps subscription ("the Business"). By signing in you accept these terms. Your '
        'Business’s own agreement with Softynex also applies, and it prevails if the two differ.',
    [
      LegalSection('1. Who may use the App', [
        'The App may be used only by people given a login by a Business that has an active ServeOps '
            'subscription. Your login, role and permissions are set by your Business’s administrator, '
            'who can change or remove them at any time.',
        'You must be at least 18 years old, or old enough to be employed under the law that applies to you.',
      ]),
      LegalSection('2. Your account', [
        'Keep your password private and do not share your login. Everything done with your login is '
            'recorded against your name in the Business’s records (for example KOTs, bills, discounts, '
            'cancellations and edits).',
        'Tell your administrator at once if you think someone else has used your login. Sign out on '
            'shared devices.',
      ]),
      LegalSection('3. Acceptable use', [
        'Use the App only for the Business’s genuine operations. Do not enter false orders, bills or '
            'payments, hide or alter sales, misuse discounts or complimentary (NC) bills, or try to get '
            'past the permissions you were given.',
        'Do not copy, reverse-engineer or resell the App, probe the ServeOps servers for weaknesses, or '
            'use the App in a way that disrupts the service for others.',
      ]),
      LegalSection('4. Bills, taxes and records', [
        'The App calculates bills, taxes (GST / VAT), discounts, service charges and round-off from the '
            'settings your Business configures. The Business is responsible for those settings, for the '
            'prices it charges and for its own tax filings and statutory compliance.',
        'Check printed bills before handing them to guests. Report any figure that looks wrong to your '
            'administrator; Softynex fixes confirmed software errors under the Business’s support terms.',
      ]),
      LegalSection('5. Availability, connectivity and printing', [
        'The App needs an internet connection to reach the ServeOps server. Printing to kitchen and bill '
            'printers needs the Business’s print agent and printers to be switched on and on the same '
            'network. We aim for continuous service but do not promise it will never be interrupted, for '
            'example during maintenance, network failures or events outside our control.',
      ]),
      LegalSection('6. Updates', [
        'We release updates to fix problems and add features. The App may tell you an update is available '
            'and may ask you to install it before you continue when an older version can no longer work '
            'correctly with the server. Install updates only from the link shown in the App or from an '
            'official app store.',
      ]),
      LegalSection('7. Ownership', [
        'The App, its design and the ServeOps name belong to Softynex or its licensors. You receive a '
            'limited, non-transferable right to use the App for the Business while your login is active.',
        'The data entered into ServeOps (menus, orders, bills, customers, stock) belongs to the Business. '
            'How it is handled is explained in the Privacy Policy.',
      ]),
      LegalSection('8. Suspension and ending access', [
        'Your access ends when your Business removes your login or its subscription ends. Softynex may '
            'suspend access that is being used unlawfully, breaks these terms or puts the service or other '
            'customers at risk.',
      ]),
      LegalSection('9. Liability', [
        'The App is provided as part of the Business’s ServeOps service. To the extent the law allows, '
            'Softynex is not liable to individual users for indirect or consequential loss, or for loss caused '
            'by incorrect settings, misuse, network or printer failures, or devices outside our control. '
            'Nothing in these terms limits liability that cannot be limited by law.',
      ]),
      LegalSection('10. Changes to these terms', [
        'We may update these terms. The date at the top shows the latest version, and continuing to use the '
            'App after a change means you accept it.',
      ]),
      LegalSection('11. Governing law', [
        'These terms are governed by the laws of India. Courts at Siliguri, West Bengal have exclusive '
            'jurisdiction over any dispute.',
      ]),
      LegalSection('12. Contact', [_contact]),
    ],
  );

  static const privacy = LegalDoc(
    'Privacy Policy',
    'This policy explains how personal data is handled in the ServeOps Restaurant mobile app, made by '
        '$company, and the rights you have under the Digital Personal Data Protection Act, 2023. The '
        'Business that gave you your login decides what data it records in ServeOps; Softynex processes '
        'that data on the Business’s behalf to provide the service.',
    [
      LegalSection('1. Data we handle', [
        'Your account: name, login email or phone number, employee ID, role and permissions, and a record '
            'of the actions taken with your login (for example KOTs sent, bills made, discounts and edits).',
        'Business records you enter: menus, tables, orders, KOTs, bills, payments, stock, staff and reports. '
            'These can include guest details that staff type in, such as a guest’s name, phone number, '
            'GSTIN, company name, room number, or birthday and anniversary dates used for offers.',
        'Photos you choose to attach, such as a menu item photo or a cheque photo. The App uses the camera or '
            'photo library only when you tap to add a photo.',
        'Technical data needed to run the service: the server records request times and IP addresses for '
            'security and troubleshooting. The App stores your sign-in token encrypted on the device, plus '
            'settings such as printer addresses and the server address.',
        'The App does not collect your location, contacts, call logs or SMS, and it contains no advertising '
            'or advertising-tracking code.',
      ]),
      LegalSection('2. How the data is used', [
        'To run the Business’s operations: take orders, send KOTs to the kitchen, print bills, record '
            'payments, manage stock and produce the reports the Business asks for.',
        'To secure the service: check your login and permissions on every action and keep an audit trail of '
            'changes to bills and KOTs.',
        'To support the Business: investigate problems it reports and keep the service working and up to date.',
      ]),
      LegalSection('3. Sharing', [
        'Data is visible to the people your Business authorises, according to their roles.',
        'We use hosting providers to run the ServeOps servers. When the Business turns on these features, '
            'data is also sent to: its WhatsApp messaging provider (bill copies, reports, greetings), the GST '
            'e-invoicing system (e-invoices), and its accounting software (Tally exports).',
        'We do not sell personal data. We disclose it to authorities only when the law requires it.',
      ]),
      LegalSection('4. Storage, security and retention', [
        'Each Business’s data is kept in its own separate database. Connections between the App and the '
            'server are encrypted (HTTPS), and sign-in tokens are kept in the device’s encrypted storage. '
            'Signing out removes your sign-in token and session data from the device (the login ID is kept '
            'only if you chose "Keep me signed in").',
        'Business data is kept for as long as the Business’s contract runs and for 30 days after it ends, '
            'and is then deleted, except records the Business must keep by law, such as tax invoices.',
      ]),
      LegalSection('5. Your rights', [
        'You may ask what personal data is held about you, ask for it to be corrected, or ask for it to be '
            'deleted. Use "Delete my account" in this screen, or write to the Grievance Officer below. We reply '
            'within 30 days.',
        'Because the Business controls its own records, some requests are passed to your Business to approve. '
            'Bills and tax records the Business must keep by law are kept, with your login removed from them '
            'where possible.',
      ]),
      LegalSection('6. Children', [
        'The App is a workplace tool and is not meant for children.',
      ]),
      LegalSection('7. Changes to this policy', [
        'We may update this policy. The date at the top shows the latest version. Significant changes are '
            'announced in the App or through your Business.',
      ]),
      LegalSection('8. Grievance Officer', [
        'Name: $grievanceName\nDesignation: $grievanceRole\nEmail: $grievanceEmail\nAddress: $address',
        _contact,
      ]),
    ],
  );
}
