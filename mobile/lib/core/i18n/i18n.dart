import 'dart:convert';

import 'package:flutter/services.dart' show rootBundle;
import 'package:flutter/widgets.dart' show Element, WidgetsBinding;
import 'package:shared_preferences/shared_preferences.dart';

/// One language the app can be shown in.
class AppLanguage {
  final String code;
  final String label; // English name
  final String native; // the language's own name
  final String short;
  const AppLanguage(this.code, this.label, this.native, this.short);
}

/// App translation (English, Hindi, Bengali). English is the default and the fallback.
///
/// The dictionaries are the website's: `node i18n/build.js` (repo root) writes the same
/// `i18n/translations/*.tsv` to client/src/i18n/locales and to assets/i18n here. Keys are the
/// English text exactly as the app shows it; a key with {0}, {1}… is a pattern that carries the
/// values across. The matching rules are a port of client/src/i18n/translate.js — keep the two in step.
///
/// Receipts, KOTs and anything sent to the Print Agent stay English: lib/core/print does not use this.
class I18n {
  I18n._();

  static const defaultLanguage = 'en';
  static const _storageKey = 'serveops_language';

  static const languages = <AppLanguage>[
    AppLanguage('en', 'English', 'English', 'EN'),
    AppLanguage('hi', 'Hindi', 'हिन्दी', 'हि'),
    AppLanguage('bn', 'Bengali', 'বাংলা', 'বা'),
  ];

  static bool isSupported(String? code) => languages.any((l) => l.code == code);

  static String _lang = defaultLanguage;
  static String get language => _lang;
  static bool get isEnglish => _lang == defaultLanguage;

  static Map<String, String> _exact = {};
  static Map<String, String> _lower = {};
  static List<_Pattern> _patterns = [];
  static Map<String, String> _cache = {};

  /// Load the saved language before the first frame (main.dart). Never throws: English on any problem.
  static Future<void> load() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final saved = prefs.getString(_storageKey);
      await _apply(isSupported(saved) ? saved! : defaultLanguage);
    } catch (_) {
      await _apply(defaultLanguage);
    }
  }

  /// Switch language, save it on this phone and redraw every screen.
  static Future<void> setLanguage(String code) async {
    final lang = isSupported(code) ? code : defaultLanguage;
    await _apply(lang);
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(_storageKey, lang);
    } catch (_) {/* the choice still applies until the app closes */}
    _rebuildAll();
  }

  static Future<void> _apply(String lang) async {
    Map<String, dynamic> dict = const {};
    if (lang != defaultLanguage) {
      try {
        dict = jsonDecode(await rootBundle.loadString('assets/i18n/$lang.json')) as Map<String, dynamic>;
      } catch (_) {
        lang = defaultLanguage; // dictionary missing or broken: stay English
      }
    }
    compile(dict);
    _lang = lang;
  }

  /// For tests: use a dictionary directly.
  static void setDictionaryForTest(String lang, Map<String, dynamic> dict) {
    compile(dict);
    _lang = lang;
  }

  // Every screen, including const widgets, builds again so Text picks up the new language.
  static void _rebuildAll() {
    void mark(Element el) {
      el.markNeedsBuild();
      el.visitChildren(mark);
    }

    final root = WidgetsBinding.instance.rootElement;
    if (root != null) mark(root);
  }

  static final _placeholder = RegExp(r'\{(\w+)\}');
  static final _hasLetter = RegExp(r'[A-Za-z]');
  static final _space = RegExp(r'\s+');
  static final _tail = RegExp(r'^(.*?[A-Za-z)\]].*?)(\s*(?::|\*|\?|!|\.{1,3}|…|\(\d+\)|-)\s*)$');
  static final _head = RegExp(r'^((?:[+•·#–—-]|\d+[.)])\s*)(.+)$');
  static final _edges = RegExp(r'^(\s*)([\s\S]*?)(\s*)$');

  static String _collapse(String s) => s.replaceAll(_space, ' ').trim();
  static bool _looksLikeData(String g) => RegExp(r'\d').hasMatch(g) || !_hasLetter.hasMatch(g);

  static void compile(Map<String, dynamic> dict) {
    final exact = <String, String>{};
    final lower = <String, String>{};
    final patterns = <_Pattern>[];
    dict.forEach((key, value) {
      if (value is! String || value.isEmpty) return;
      final k = _collapse(key);
      exact[k] = value;
      lower.putIfAbsent(k.toLowerCase(), () => value);
      if (!_placeholder.hasMatch(k)) return;

      final slots = <String>[];
      final literals = <String>[];
      final source = StringBuffer('^');
      var last = 0;
      for (final m in _placeholder.allMatches(k)) {
        final lit = k.substring(last, m.start);
        literals.add(lit);
        source.write(RegExp.escape(lit));
        source.write('(.*?)');
        slots.add(m.group(1)!);
        last = m.end;
      }
      final end = k.substring(last);
      literals.add(end);
      source.write(RegExp.escape(end));
      source.write(r'$');

      var anchor = '';
      for (final l in literals) {
        if (l.trim().length > anchor.length) anchor = l.trim();
      }
      if (anchor.isEmpty || !_hasLetter.hasMatch(anchor)) return; // a bare "{0}" would match everything
      // Little fixed text ("{0} to {1}") would also match ordinary sentences, so such a pattern is
      // used only when every captured value looks like data (a digit, or no letters).
      final joined = literals.join();
      final letters = joined.replaceAll(RegExp(r'[^A-Za-z]'), '').length;
      patterns.add(_Pattern(RegExp(source.toString()), anchor, value, slots, joined.length, letters < 8));
    });
    patterns.sort((a, b) => b.weight.compareTo(a.weight)); // most specific first
    _exact = exact;
    _lower = lower;
    _patterns = patterns;
    _cache = {};
  }

  static String? _lookup(String text, [int depth = 0]) {
    if (text.isEmpty || depth > 3) return null;
    final hit = _exact[text] ?? _lower[text.toLowerCase()];
    if (hit != null) return hit;

    // Trailing decoration: "Name:"  "Reason *"  "Pending (3)"  "Save…"
    final tail = _tail.firstMatch(text);
    if (tail != null) {
      final inner = _lookup(tail.group(1)!.trim(), depth + 1);
      if (inner != null) return inner + tail.group(2)!;
    }
    // Leading decoration: "+ Add Item"  "• Paid"  "1. Pick a table"
    final head = _head.firstMatch(text);
    if (head != null) {
      final inner = _lookup(head.group(2)!, depth + 1);
      if (inner != null) return head.group(1)! + inner;
    }

    for (final p in _patterns) {
      if (!text.contains(p.anchor)) continue;
      final m = p.re.firstMatch(text);
      if (m == null) continue;
      final groups = [for (var i = 1; i <= m.groupCount; i++) m.group(i) ?? ''];
      if (p.weak && !groups.every(_looksLikeData)) continue;
      return p.value.replaceAllMapped(_placeholder, (w) {
        final i = p.slots.indexOf(w.group(1)!);
        if (i < 0 || i >= groups.length) return w.group(0)!;
        final raw = groups[i];
        return _lookup(raw.trim(), depth + 1) ?? raw;
      });
    }
    return null;
  }

  /// Translate English text into the current language; the text itself when there is no entry.
  static String translate(String input) {
    if (isEnglish || !_hasLetter.hasMatch(input)) return input;
    final cached = _cache[input];
    if (cached != null) return cached;
    final m = _edges.firstMatch(input)!;
    final hit = _lookup(_collapse(m.group(2)!));
    final out = hit == null ? input : '${m.group(1)}$hit${m.group(3)}';
    if (_cache.length > 20000) _cache = {};
    _cache[input] = out;
    return out;
  }
}

class _Pattern {
  final RegExp re;
  final String anchor;
  final String value;
  final List<String> slots;
  final int weight;
  final bool weak;
  _Pattern(this.re, this.anchor, this.value, this.slots, this.weight, this.weak);
}

/// Translate a String shown on screen (labels, hints, tooltips). Keeps null as null.
T tr<T extends String?>(T text) => text == null ? text : I18n.translate(text) as T;
