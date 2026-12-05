import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../core/legal/legal_texts.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';

/// Full text of the Terms & Conditions or Privacy Policy, bundled in the app (works offline and
/// before sign-in: routes `/legal/terms` and `/legal/privacy` are open to signed-out users).
class LegalDocScreen extends StatelessWidget {
  final LegalDoc doc;
  /// Public web copy (store builds), offered at the bottom when set.
  final String webUrl;
  const LegalDocScreen({super.key, required this.doc, this.webUrl = ''});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.canvas,
      appBar: AppBar(title: Text(doc.title)),
      body: SafeArea(
        top: false,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(18, 14, 18, 36),
          children: [
            Text('Last updated ${LegalTexts.updated}', style: AppText.caption),
            const SizedBox(height: 10),
            SelectableText(doc.intro, style: const TextStyle(fontSize: 14, height: 1.5, color: AppColors.ink)),
            for (final s in doc.sections) ...[
              const SizedBox(height: 20),
              Text(s.heading,
                  style: const TextStyle(fontSize: 15.5, fontWeight: FontWeight.w800, color: AppColors.ink)),
              for (final p in s.paragraphs) ...[
                const SizedBox(height: 8),
                SelectableText(p, style: const TextStyle(fontSize: 13.5, height: 1.5, color: AppColors.slate)),
              ],
            ],
            if (webUrl.isNotEmpty) ...[
              const SizedBox(height: 24),
              OutlinedButton.icon(
                icon: const Icon(Icons.open_in_new_rounded, size: 18),
                label: const Text('Open web version'),
                onPressed: () async {
                  final uri = Uri.tryParse(webUrl);
                  if (uri == null) return;
                  try {
                    await launchUrl(uri, mode: LaunchMode.externalApplication);
                  } catch (_) {}
                },
              ),
            ],
          ],
        ),
      ),
    );
  }
}
