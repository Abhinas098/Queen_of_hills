import 'package:flutter/material.dart';
import 'app_colors.dart';

/// Editorial type scale — tight headings, calm body, tabular figures.
/// Sentence-case everywhere; the shouty ALL-CAPS labels are gone except
/// for the 11px eyebrow which carries wide tracking instead.
abstract final class AppText {
  static const _f = 'Inter';

  static const display = TextStyle(
    fontFamily: _f,
    fontSize: 33,
    fontWeight: FontWeight.w800,
    color: AppColors.ink,
    height: 1.05,
    letterSpacing: -0.8,
    fontFeatures: [FontFeature.tabularFigures()],
  );

  static const h1 = TextStyle(
    fontFamily: _f,
    fontSize: 24,
    fontWeight: FontWeight.w800,
    color: AppColors.ink,
    height: 1.15,
    letterSpacing: -0.4,
  );

  static const h2 = TextStyle(
    fontFamily: _f,
    fontSize: 19,
    fontWeight: FontWeight.w700,
    color: AppColors.ink,
    height: 1.25,
    letterSpacing: -0.2,
  );

  static const h3 = TextStyle(
    fontFamily: _f,
    fontSize: 16,
    fontWeight: FontWeight.w700,
    color: AppColors.ink,
    height: 1.3,
    letterSpacing: -0.1,
  );

  static const title = TextStyle(
    fontFamily: _f,
    fontSize: 14.5,
    fontWeight: FontWeight.w600,
    color: AppColors.ink,
    height: 1.35,
  );

  static const body = TextStyle(
    fontFamily: _f,
    fontSize: 14,
    fontWeight: FontWeight.w400,
    color: AppColors.ink,
    height: 1.5,
  );

  static const bodySm = TextStyle(
    fontFamily: _f,
    fontSize: 13,
    fontWeight: FontWeight.w400,
    color: AppColors.slate,
    height: 1.5,
  );

  static const caption = TextStyle(
    fontFamily: _f,
    fontSize: 12,
    fontWeight: FontWeight.w400,
    color: AppColors.muted,
    height: 1.4,
  );

  /// Small section eyebrow — the only uppercase in the app.
  static const eyebrow = TextStyle(
    fontFamily: _f,
    fontSize: 11,
    fontWeight: FontWeight.w700,
    color: AppColors.muted,
    letterSpacing: 1.1,
    height: 1.2,
  );

  // Back-compat: older screens use AppText.label for eyebrows.
  static const label = eyebrow;

  static const kpiValue = TextStyle(
    fontFamily: _f,
    fontSize: 21,
    fontWeight: FontWeight.w800,
    color: AppColors.ink,
    height: 1.1,
    letterSpacing: -0.3,
    fontFeatures: [FontFeature.tabularFigures()],
  );

  static const num = TextStyle(
    fontFeatures: [FontFeature.tabularFigures()],
  );
}
