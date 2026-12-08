import '../../core/i18n/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';
import '../../core/data/restaurant_repository.dart';
import '../../core/network/api_exception.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_text.dart';
import 'fields.dart';
import 'app_sheet.dart';

/// Optional cheque photo (web `uploadChequeImage` → `POST /pos/upload-cheque`, field `cheque`;
/// the returned URL is stored as `chequeDetails.chequeImageUrl`). Pick from camera or gallery,
/// it uploads straight away, and [onChanged] receives the URL ('' when removed).
class ChequePhotoField extends ConsumerStatefulWidget {
  final String url;
  final ValueChanged<String> onChanged;
  const ChequePhotoField({super.key, required this.url, required this.onChanged});

  @override
  ConsumerState<ChequePhotoField> createState() => _ChequePhotoFieldState();
}

class _ChequePhotoFieldState extends ConsumerState<ChequePhotoField> {
  bool _busy = false;

  Future<void> _pick(ImageSource src) async {
    try {
      final f = await ImagePicker().pickImage(source: src, maxWidth: 1600, imageQuality: 80);
      if (f == null) return;
      setState(() => _busy = true);
      final url = await ref.read(restaurantRepoProvider).uploadChequeImage(f.path);
      if (!mounted) return;
      if (url.isEmpty) {
        showAppSnack(context, 'Upload failed — no URL returned.', error: true);
      } else {
        widget.onChanged(url);
      }
    } catch (e) {
      if (mounted) showAppSnack(context, errorMessage(e), error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _choose() {
    showAppSheet<void>(
      scrollable: true,
      context: context,
      showDragHandle: true,
      builder: (ctx) => SafeArea(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          ListTile(
            leading: const Icon(Icons.photo_camera_rounded),
            title: const Text('Take photo'),
            onTap: () {
              Navigator.of(ctx).pop();
              _pick(ImageSource.camera);
            },
          ),
          ListTile(
            leading: const Icon(Icons.photo_library_rounded),
            title: const Text('Choose from gallery'),
            onTap: () {
              Navigator.of(ctx).pop();
              _pick(ImageSource.gallery);
            },
          ),
        ]),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final has = widget.url.isNotEmpty;
    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: AppColors.lineSoft),
      ),
      child: Row(children: [
        if (has)
          ClipRRect(
            borderRadius: BorderRadius.circular(8),
            child: Image.network(widget.url,
                width: 52,
                height: 52,
                fit: BoxFit.cover,
                errorBuilder: (_, __, ___) => const SizedBox(
                    width: 52, height: 52, child: Icon(Icons.image_not_supported_outlined))),
          )
        else
          const SizedBox(width: 52, height: 52, child: Icon(Icons.receipt_long_rounded, color: AppColors.muted)),
        const SizedBox(width: 12),
        Expanded(
          child: Text(has ? 'Cheque photo attached' : 'Cheque photo (optional)',
              style: AppText.bodySm.copyWith(fontWeight: FontWeight.w700)),
        ),
        if (_busy)
          const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2))
        else ...[
          TextButton(onPressed: _choose, child: Text(has ? 'Replace' : 'Attach')),
          if (has)
            IconButton(
                tooltip: tr('Remove'),
                icon: const Icon(Icons.close_rounded, size: 18),
                onPressed: () => widget.onChanged('')),
        ],
      ]),
    );
  }
}
