import 'material.dart';

import '../theme/app_colors.dart';

/// English / हिन्दी / বাংলা buttons (login, Settings, Profile). The choice is saved on this phone
/// and every screen redraws at once. Each language is written in its own script.
class LanguagePicker extends StatefulWidget {
  const LanguagePicker({super.key});

  @override
  State<LanguagePicker> createState() => _LanguagePickerState();
}

class _LanguagePickerState extends State<LanguagePicker> {
  @override
  Widget build(BuildContext context) {
    return Wrap(
      alignment: WrapAlignment.center,
      spacing: 8,
      runSpacing: 8,
      children: [
        for (final l in I18n.languages)
          ChoiceChip(
            key: ValueKey('language-${l.code}'),
            label: Text.untranslated(l.native),
            selected: I18n.language == l.code,
            showCheckmark: false,
            selectedColor: AppColors.primarySoft,
            labelStyle: TextStyle(
              fontWeight: FontWeight.w700,
              color: I18n.language == l.code ? AppColors.primaryDeep : AppColors.slate,
            ),
            onSelected: (_) async {
              await I18n.setLanguage(l.code);
              if (mounted) setState(() {});
            },
          ),
      ],
    );
  }
}
