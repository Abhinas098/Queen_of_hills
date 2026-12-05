import 'package:flutter/material.dart';

/// A scrolling page made of a few fixed widgets around a long list. The rows are built only as they
/// scroll into view, so a page with thousands of entries opens as quickly as one with ten.
/// (`ListView(children: [...head, for (final r in rows) card(r)])` builds every card at once.)
class HeadedList extends StatelessWidget {
  final List<Widget> head;
  final int itemCount;
  final IndexedWidgetBuilder itemBuilder;
  final List<Widget> tail;
  final EdgeInsetsGeometry? padding;
  final ScrollPhysics? physics;
  final ScrollController? controller;
  const HeadedList({
    super.key,
    this.head = const [],
    required this.itemCount,
    required this.itemBuilder,
    this.tail = const [],
    this.padding,
    this.physics,
    this.controller,
  });

  @override
  Widget build(BuildContext context) => ListView.builder(
        padding: padding,
        physics: physics,
        controller: controller,
        itemCount: head.length + itemCount + tail.length,
        itemBuilder: (context, i) {
          if (i < head.length) return head[i];
          final row = i - head.length;
          return row < itemCount ? itemBuilder(context, row) : tail[row - itemCount];
        },
      );
}

/// The foot of a paged list: asks for the next page as soon as it scrolls into view. [failed] turns
/// it into a button, so a bad connection does not retry in a loop. Give it a key per page.
class NextPageLoader extends StatefulWidget {
  final VoidCallback onLoad;
  final bool failed;
  const NextPageLoader({super.key, required this.onLoad, this.failed = false});

  @override
  State<NextPageLoader> createState() => _NextPageLoaderState();
}

class _NextPageLoaderState extends State<NextPageLoader> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted && !widget.failed) widget.onLoad();
    });
  }

  @override
  Widget build(BuildContext context) => widget.failed
      ? TextButton(onPressed: widget.onLoad, child: const Text('Load more'))
      : const Padding(
          padding: EdgeInsets.all(14),
          child: Center(child: SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.4))),
        );
}
