import 'package:dio/dio.dart';
import '../../../core/i18n/material.dart';
import '../../../core/i18n/language_picker.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_client.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/theme/app_text.dart';
import '../auth_state.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/config/server_endpoint.dart';
import 'package:flutter/gestures.dart';
import 'package:go_router/go_router.dart';
import 'server_settings_screen.dart';

/// Shown under "Invalid email/phone or password".
const loginHelpText = 'Check your login ID (email or phone number) and password. '
    'Capital and small letters matter. Forgot it? Ask your restaurant admin to reset it.';

class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key});

  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen>
    with SingleTickerProviderStateMixin {
  final _form = GlobalKey<FormState>();
  final _contact = TextEditingController();
  final _password = TextEditingController();
  final _contactFocus = FocusNode();
  final _passFocus = FocusNode();
  bool _obscure = true;
  bool _busy = false;
  bool _remember = true;
  String? _error;
  /// The ID or password was refused: the error box also says what to check.
  bool _badCredentials = false;
  late final AnimationController _anim;
  late final Animation<double> _fade;
  late final Animation<Offset> _rise;
  // Hidden Server Settings: 7 quick taps on the logo (then the support PIN).
  int _logoTaps = 0;
  DateTime _firstTap = DateTime.fromMillisecondsSinceEpoch(0);
  late final TapGestureRecognizer _termsTap = TapGestureRecognizer()
    ..onTap = () => context.push('/legal/terms');
  late final TapGestureRecognizer _privacyTap = TapGestureRecognizer()
    ..onTap = () => context.push('/legal/privacy');

  Future<void> _onLogoTap() async {
    final now = DateTime.now();
    if (now.difference(_firstTap) > const Duration(seconds: 4)) {
      _firstTap = now;
      _logoTaps = 0;
    }
    if (++_logoTaps < 7) return;
    _logoTaps = 0;
    final changed = await openServerSettings(context);
    if (changed && mounted) setState(() => _error = null);
  }

  @override
  void initState() {
    super.initState();
    _anim = AnimationController(vsync: this, duration: AppSpacing.slower);
    _fade = CurvedAnimation(parent: _anim, curve: Curves.easeOut);
    _rise = Tween(
      begin: const Offset(0, 0.05),
      end: Offset.zero,
    ).animate(CurvedAnimation(parent: _anim, curve: AppSpacing.easeOut));
    _anim.forward();
    ref.read(sessionStoreProvider).rememberedContact().then((c) {
      if (c != null && mounted) setState(() => _contact.text = c);
    });
  }

  @override
  void dispose() {
    _anim.dispose();
    _termsTap.dispose();
    _privacyTap.dispose();
    _contact.dispose();
    _password.dispose();
    _contactFocus.dispose();
    _passFocus.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    FocusScope.of(context).unfocus();
    if (!_form.currentState!.validate()) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    // Read before signing in: a successful sign-in closes this screen.
    final store = ref.read(sessionStoreProvider);
    final remembered = _remember ? _contact.text.trim() : null;
    try {
      await ref
          .read(authStateProvider.notifier)
          .login(contact: _contact.text, password: _password.text);
      await store.setRememberedContact(remembered);
    } catch (e) {
      if (!mounted) return;
      final status = e is DioException ? e.response?.statusCode : (e is ApiException ? e.statusCode : null);
      setState(() {
        _error = errorMessage(e);
        _badCredentials = status == 401;
      });
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final bottom = MediaQuery.of(context).viewInsets.bottom;
    final expiredNotice = ref.watch(sessionExpiredNoticeProvider);
    if (expiredNotice) {
      Future.microtask(
        () => ref.read(sessionExpiredNoticeProvider.notifier).state = false,
      );
    }
    return Scaffold(
      backgroundColor: AppColors.canvas,
      body: Stack(
        children: [
          // Warm paper texture — hairline arcs, no heavy blur.
          Positioned.fill(child: CustomPaint(painter: _PaperPainter())),
          SafeArea(
            child: FadeTransition(
              opacity: _fade,
              child: SlideTransition(
                position: _rise,
                child: LayoutBuilder(
                  builder: (ctx, c) => SingleChildScrollView(
                    padding: EdgeInsets.fromLTRB(
                      24,
                      28,
                      24,
                      20 + bottom * 0.35,
                    ),
                    child: ConstrainedBox(
                      constraints: BoxConstraints(minHeight: c.maxHeight - 48),
                      child: IntrinsicHeight(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            _masthead(),
                            const SizedBox(height: 26),
                            _card(expiredNotice),
                            const SizedBox(height: 16),
                            const LanguagePicker(),
                            const Spacer(),
                            const SizedBox(height: 18),
                            Row(
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: [
                                Container(
                                  width: 5,
                                  height: 5,
                                  decoration: const BoxDecoration(
                                    color: AppColors.primary,
                                    shape: BoxShape.circle,
                                  ),
                                ),
                                const SizedBox(width: 8),
                                Text(
                                  'SOFTYNEX  ·  SERVEOPS',
                                  style: AppText.eyebrow.copyWith(
                                    fontSize: 10,
                                    color: AppColors.faint,
                                  ),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _masthead() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTap: _onLogoTap,
              child: Container(
              width: 52,
              height: 52,
              decoration: BoxDecoration(
                color: AppColors.ink,
                borderRadius: BorderRadius.circular(17),
                boxShadow: [
                  BoxShadow(
                    color: AppColors.shadow.withValues(alpha: 0.22),
                    blurRadius: 20,
                    offset: const Offset(0, 8),
                  ),
                ],
              ),
              child: Stack(
                alignment: Alignment.center,
                children: [
                  const Text(
                    'S',
                    style: TextStyle(
                      fontSize: 26,
                      fontWeight: FontWeight.w800,
                      color: Colors.white,
                      letterSpacing: -0.5,
                    ),
                  ),
                  Positioned(
                    right: 11,
                    bottom: 11,
                    child: Container(
                      width: 8,
                      height: 8,
                      decoration: const BoxDecoration(
                        color: AppColors.primary,
                        shape: BoxShape.circle,
                      ),
                    ),
                  ),
                ],
              ),
            ),
            ),
            const SizedBox(width: 13),
            const Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('ServeOps', style: AppText.h1),
                  SizedBox(height: 2),
                  Text(
                    'Floor, kitchen & billing — one calm app',
                    style: AppText.bodySm,
                  ),
                ],
              ),
            ),
          ],
        ),
        const SizedBox(height: 20),
        Text(
          'Namaste, welcome back.',
          style: AppText.display.copyWith(fontSize: 29),
        ),
        const SizedBox(height: 6),
        Text(
          'Sign in to open today\u2019s service.',
          style: AppText.bodySm.copyWith(fontSize: 14),
        ),
      ],
    );
  }

  Widget _card(bool expiredNotice) {
    return Container(
      padding: const EdgeInsets.fromLTRB(20, 22, 20, 20),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(AppSpacing.radiusXl),
        border: Border.all(color: AppColors.lineSoft),
        boxShadow: [
          BoxShadow(
            color: AppColors.shadow.withValues(alpha: 0.08),
            blurRadius: 28,
            offset: const Offset(0, 14),
          ),
        ],
      ),
      child: Form(
        key: _form,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (expiredNotice) ...[
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: AppColors.warningSoft,
                  borderRadius: BorderRadius.circular(AppSpacing.radiusMd),
                  border: Border.all(
                    color: AppColors.warning.withValues(alpha: 0.25),
                  ),
                ),
                child: const Row(
                  children: [
                    Icon(
                      Icons.timer_off_rounded,
                      color: AppColors.warningDark,
                      size: 19,
                    ),
                    SizedBox(width: 9),
                    Expanded(
                      child: Text(
                        'Session expired. Sign in again to continue.',
                        style: TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w600,
                          color: AppColors.warningDark,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),
            ],
            const Text(
              'Login ID',
              style: TextStyle(
                fontSize: 12.5,
                fontWeight: FontWeight.w700,
                color: AppColors.slate,
              ),
            ),
            const SizedBox(height: 7),
            TextFormField(
              controller: _contact,
              focusNode: _contactFocus,
              keyboardType: TextInputType.emailAddress,
              textInputAction: TextInputAction.next,
              onFieldSubmitted: (_) => _passFocus.requestFocus(),
              style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600),
              decoration: InputDecoration(
                hintText: tr('you@restaurant.in  ·  phone works too'),
                prefixIcon: Icon(Icons.alternate_email_rounded, size: 19),
              ),
              validator: (v) => (v == null || v.trim().length < 3)
                  ? tr('Enter your login ID')
                  : null,
            ),
            const SizedBox(height: 14),
            const Text(
              'Password',
              style: TextStyle(
                fontSize: 12.5,
                fontWeight: FontWeight.w700,
                color: AppColors.slate,
              ),
            ),
            const SizedBox(height: 7),
            TextFormField(
              controller: _password,
              focusNode: _passFocus,
              obscureText: _obscure,
              maxLength:
                  20, // web: password max length raised to 20 (02/11/2026)
              textInputAction: TextInputAction.done,
              onFieldSubmitted: (_) => _submit(),
              style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600),
              decoration: InputDecoration(
                hintText: '••••••••',
                prefixIcon: const Icon(Icons.lock_outline_rounded, size: 19),
                suffixIcon: IconButton(
                  icon: Icon(
                    _obscure
                        ? Icons.visibility_outlined
                        : Icons.visibility_off_outlined,
                    size: 19,
                    color: AppColors.muted,
                  ),
                  onPressed: () => setState(() => _obscure = !_obscure),
                ),
              ),
              validator: (v) =>
                  (v == null || v.length < 4) ? tr('Enter your password') : null,
            ),
            const SizedBox(height: 10),
            Row(
              children: [
                GestureDetector(
                  onTap: () => setState(() => _remember = !_remember),
                  child: AnimatedContainer(
                    duration: AppSpacing.fast,
                    width: 24,
                    height: 24,
                    decoration: BoxDecoration(
                      color: _remember ? AppColors.ink : Colors.transparent,
                      borderRadius: BorderRadius.circular(8),
                      border: Border.all(
                        color: _remember ? AppColors.ink : AppColors.line,
                        width: 1.4,
                      ),
                    ),
                    child: _remember
                        ? const Icon(
                            Icons.check_rounded,
                            size: 15,
                            color: Colors.white,
                          )
                        : null,
                  ),
                ),
                const SizedBox(width: 9),
                GestureDetector(
                  onTap: () => setState(() => _remember = !_remember),
                  child: const Text('Keep me signed in', style: AppText.bodySm),
                ),
              ],
            ),
            if (_error != null) ...[
              const SizedBox(height: 12),
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: AppColors.errorSoft,
                  borderRadius: BorderRadius.circular(AppSpacing.radiusMd),
                ),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Icon(
                      Icons.error_outline_rounded,
                      color: AppColors.error,
                      size: 18,
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            _error!,
                            style: const TextStyle(
                              fontSize: 13,
                              fontWeight: FontWeight.w600,
                              color: AppColors.errorDark,
                              height: 1.45,
                            ),
                          ),
                          if (_badCredentials) ...[
                            const SizedBox(height: 4),
                            const Text(
                              loginHelpText,
                              style: TextStyle(fontSize: 12, color: AppColors.errorDark, height: 1.4),
                            ),
                          ],
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ],
            const SizedBox(height: 16),
            AnimatedContainer(
              duration: AppSpacing.normal,
              height: 54,
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(AppSpacing.radiusMd),
                color: AppColors.ink,
                boxShadow: [
                  BoxShadow(
                    color: AppColors.ink.withValues(alpha: 0.25),
                    blurRadius: 18,
                    offset: const Offset(0, 8),
                  ),
                ],
              ),
              child: Material(
                color: Colors.transparent,
                borderRadius: BorderRadius.circular(AppSpacing.radiusMd),
                child: InkWell(
                  borderRadius: BorderRadius.circular(AppSpacing.radiusMd),
                  onTap: _busy ? null : _submit,
                  child: Center(
                    child: _busy
                        ? const SizedBox(
                            width: 22,
                            height: 22,
                            child: CircularProgressIndicator(
                              strokeWidth: 2.5,
                              color: Colors.white,
                            ),
                          )
                        : const Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Text(
                                'Open my floor',
                                style: TextStyle(
                                  color: Colors.white,
                                  fontWeight: FontWeight.w700,
                                  fontSize: 15,
                                ),
                              ),
                              SizedBox(width: 8),
                              Icon(
                                Icons.arrow_right_alt_rounded,
                                color: AppColors.peach,
                                size: 21,
                              ),
                            ],
                          ),
                  ),
                ),
              ),
            ),
            const SizedBox(height: 10),
            Text.rich(
              TextSpan(
                style: AppText.caption.copyWith(fontSize: 11.5, height: 1.45),
                children: [
                  TextSpan(text: tr('By signing in you agree to the ')),
                  TextSpan(
                      text: tr('Terms & Conditions'),
                      style: const TextStyle(
                          color: AppColors.primaryDeep, fontWeight: FontWeight.w700),
                      recognizer: _termsTap),
                  TextSpan(text: tr(' and ')),
                  TextSpan(
                      text: tr('Privacy Policy'),
                      style: const TextStyle(
                          color: AppColors.primaryDeep, fontWeight: FontWeight.w700),
                      recognizer: _privacyTap),
                  const TextSpan(text: '.'),
                ],
              ),
              textAlign: TextAlign.center,
            ),
            if (ServerEndpoint.isOverridden) ...[
              const SizedBox(height: 6),
              Text('Server: ${ServerEndpoint.current}',
                  textAlign: TextAlign.center,
                  style: AppText.caption.copyWith(fontSize: 10.5, color: AppColors.faint)),
            ],
          ],
        ),
      ),
    );
  }
}

class _PaperPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final line = Paint()
      ..color = const Color(0xFFE7DCCB).withValues(alpha: 0.7)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1;
    // Two quiet arcs top-right, one ember tick.
    canvas.drawArc(
      Rect.fromCircle(
        center: Offset(size.width * 0.92, -size.height * 0.04),
        radius: size.width * 0.42,
      ),
      0.4,
      1.4,
      false,
      line,
    );
    canvas.drawArc(
      Rect.fromCircle(
        center: Offset(size.width * 0.92, -size.height * 0.04),
        radius: size.width * 0.52,
      ),
      0.45,
      1.3,
      false,
      line,
    );
    final ember = Paint()..color = AppColors.primary.withValues(alpha: 0.16);
    canvas.drawCircle(Offset(size.width * 0.88, size.height * 0.06), 26, ember);
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}
