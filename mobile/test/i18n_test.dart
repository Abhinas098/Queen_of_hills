import 'package:flutter/material.dart' as m;
import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/core/i18n/i18n.dart';
import 'package:serveops_restaurant/core/i18n/language_picker.dart';
import 'package:serveops_restaurant/core/i18n/tr_text.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  tearDown(() => I18n.setDictionaryForTest('en', {}));

  const dict = {
    'Save': 'सहेजें',
    'Name': 'नाम',
    'Add Item': 'आइटम जोड़ें',
    'Table {0} is yours': 'टेबल {0} आपकी है',
    '{0} to {1}': '{0} से {1}',
  };

  test('English is the default and changes nothing', () {
    expect(I18n.language, 'en');
    expect(tr('Save'), 'Save');
    expect(tr<String?>(null), isNull);
  });

  test('exact, decorated and pattern texts translate; unknown text stays English', () {
    I18n.setDictionaryForTest('hi', dict);
    expect(tr('Save'), 'सहेजें');
    expect(tr('SAVE'), 'सहेजें');
    expect(tr('Name:'), 'नाम:');
    expect(tr('+ Add Item'), '+ आइटम जोड़ें');
    expect(tr('Table T4 is yours'), 'टेबल T4 आपकी है');
    expect(tr('₹120 to ₹300'), '₹120 से ₹300');
    expect(tr('Send to kitchen'), 'Send to kitchen'); // weak pattern must not match a sentence
    expect(tr('Paneer Tikka'), 'Paneer Tikka');
  });

  test('both shipped dictionaries load', () async {
    for (final code in ['hi', 'bn']) {
      SharedPreferences.setMockInitialValues({'serveops_language': code});
      await I18n.load();
      expect(I18n.language, code);
      expect(tr('Settings'), isNot('Settings'));
      expect(tr('Sign Out'), isNot('Sign Out'));
    }
  });

  test('an unknown saved language falls back to English', () async {
    SharedPreferences.setMockInitialValues({'serveops_language': 'xx'});
    await I18n.load();
    expect(I18n.language, 'en');
  });

  testWidgets('const Text redraws when the language is picked, and the choice is saved', (tester) async {
    SharedPreferences.setMockInitialValues({});
    await tester.pumpWidget(const m.MaterialApp(
      home: m.Scaffold(body: m.Column(children: [Text('Settings'), LanguagePicker()])),
    ));
    expect(find.text('Settings'), findsOneWidget);

    await tester.runAsync(() async {
      await tester.tap(find.text('हिन्दी'));
      await Future<void>.delayed(const Duration(milliseconds: 500));
    });
    await tester.pumpAndSettle();

    expect(I18n.language, 'hi');
    expect(find.text('Settings'), findsNothing);
    expect(find.text(tr('Settings')), findsOneWidget);
    expect((await SharedPreferences.getInstance()).getString('serveops_language'), 'hi');
  });
}
