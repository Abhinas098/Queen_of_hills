import 'package:flutter/material.dart';

// ServeOps — warm bistro paper, not cold SaaS grey.
// Ember orange stays the brand; everything around it went warm and edible:
// cream canvas, stone ink, toasted borders, soft produce greens.
//
// PALETTE DISCIPLINE (mobile):
//   ember gradient   — selected chip / tab, primary CTA (Add KOT, Dish Ready, Save).
//   ink gradient     — secondary next-step buttons (Table Ops, Complete).
//   green gradient   — money in / done (Collect, Serve Table).
//   white            — cards, sheets, quiet buttons (ink or ember icon).
//   status tint      — a card may carry a faint top-down wash of its status colour,
//                      never a saturated fill.
// Gradients are TWO stops of the same hue, 135°, a few shades apart — a soft
// sheen, not a rainbow. Text on them is always white.
abstract final class AppColors {
  static const emberGradient = LinearGradient(
    colors: [Color(0xFFFF7E3E), Color(0xFFEE5A1C)],
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
  );
  static const inkGradient = LinearGradient(
    colors: [Color(0xFF3C2E24), Color(0xFF1F1812)],
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
  );
  static const successGradient = LinearGradient(
    colors: [Color(0xFF2FBB75), Color(0xFF168B53)],
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
  );
  static const infoGradient = LinearGradient(
    colors: [Color(0xFF34A3CE), Color(0xFF1B7AA4)],
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
  );
  static const dangerGradient = LinearGradient(
    colors: [Color(0xFFEE5C61), Color(0xFFD13A40)],
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
  );

  /// Faint top-down wash of [c] fading to white — card backgrounds. The wash is blended onto
  /// opaque white up front: a translucent gradient would let the card's shadow show through
  /// and turn the top of the card muddy.
  static LinearGradient tint(Color c, {double alpha = 0.08}) => LinearGradient(
        colors: [Color.alphaBlend(c.withValues(alpha: alpha), Colors.white), Colors.white],
        begin: Alignment.topCenter,
        end: Alignment.bottomCenter,
        stops: const [0.0, 0.7],
      );

  static const primary = Color(0xFFF1591F);
  static const primaryDark = Color(0xFFD9480F);
  static const primaryDeep = Color(0xFFB53A0B);
  static const primarySoft = Color(0xFFFFE8D6);
  static const primaryFaint = Color(0xFFFFF3EA);
  static const emberGlow = Color(0xFFFFB37A);

  // Warm charcoal ink — softer than blue-slate, reads premium on cream.
  static const ink = Color(0xFF221A14);
  static const inkDark = Color(0xFF150F0B);
  static const slate = Color(0xFF5B534B);
  static const muted = Color(0xFF8D8478);
  static const faint = Color(0xFFB8AFA2);

  static const line = Color(0xFFE7DCCB);
  static const lineSoft = Color(0xFFF0E8D9);
  static const canvas = Color(0xFFF7F2E9);
  static const canvasDeep = Color(0xFFEFE6D6);
  static const card = Colors.white;

  // Hero surfaces
  static const char = Color(0xFF1D1510);
  static const charSoft = Color(0xFF2D2119);
  static const charLine = Color(0xFF3E2F24);
  static const cream = Color(0xFFFFFBF4);
  static const peach = Color(0xFFFFB37A);
  static const peachSoft = Color(0xFFFFDDBE);

  static const success = Color(0xFF1E9E5A);
  static const successDark = Color(0xFF14663B);
  static const successSoft = Color(0xFFDDF3E4);

  static const warning = Color(0xFFD97706);
  static const warningDark = Color(0xFF92400E);
  static const warningSoft = Color(0xFFFEF0D3);

  static const error = Color(0xFFE5484D);
  static const errorDark = Color(0xFFB4232A);
  static const errorSoft = Color(0xFFFDE4E2);

  static const info = Color(0xFF1B7FA8);
  static const infoSoft = Color(0xFFDDEEF6);

  static const veg = Color(0xFF1E9E5A);
  static const nonVeg = Color(0xFFB4232A);
  static const bar = Color(0xFF6D4AC8);

  static const shadow = Color(0xFF2A1D12);
  static const scrim = Color(0x66150F0B);

  // Back-compat aliases (older screens reference these names).
  static const navy = char;

  /// Table / order / KOT status colors — same semantics as web StatusChip.
  static Color statusColor(String status) {
    switch (status.toLowerCase()) {
      case 'available':
      case 'completed':
      case 'served':
      case 'settled':
      case 'paid':
        return success;
      case 'occupied':
      case 'preparing':
      case 'cooking':
      case 'ordering':
      case 'pending':
        return warning;
      case 'reserved':
      case 'ready':
      case 'bill-printed':
      case 'bill printed':
        return info;
      case 'cancelled':
      case 'void':
      case 'cleaning':
      case 'merged':
        return error;
      default:
        return slate;
    }
  }

  static Color statusSoft(String status) {
    switch (status.toLowerCase()) {
      case 'available':
      case 'completed':
      case 'served':
      case 'settled':
      case 'paid':
        return successSoft;
      case 'occupied':
      case 'preparing':
      case 'cooking':
      case 'ordering':
      case 'pending':
        return warningSoft;
      case 'reserved':
      case 'ready':
      case 'bill-printed':
      case 'bill printed':
        return infoSoft;
      default:
        return const Color(0xFFF1EAE0);
    }
  }
}
