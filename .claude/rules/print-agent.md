# Print Agent and receipt templates: web and phone are one feature (LOCKED)

The Flutter app lays receipts out itself, as a copy of the website's. A change on one side only, or an
older copy of a file put over a newer one, stops KOTs printing at the counter. This has happened:
the phone kept sending the compact KOT as a picture after the website had stopped, and counters
printed only "KOT could not be drawn".

## Files that must stay in step

| Website (`client/src/views/restaurant/`) | Phone (`mobile/lib/core/print/`) |
|---|---|
| `tables/utils.js` (`buildThermalReceiptHtml`, compact KOT, slips) | `agent/agent_blocks.dart`, `receipt_builder.dart`, `compact_kot.dart`, `receipt_pdf.dart` |
| `tables/sectionBill.js`, `sectionReceiptHtml.js` | `section_bill.dart` |
| `tables/receiptHeader.js`, `receiptLogo.js` | `receipt_template.dart` |
| `tables/mergeBillLines.js`, `itemDiscount.js` | `merge_bill_lines.dart` |
| `printing/htmlBlocks.js` | `agent/agent_blocks.dart` |
| `printing/printPlan.js` (which printer gets what) | `agent/print_plan.dart` |
| `printing/agentPrint.js`, `printAgentStore.js` | `print_service.dart`, `print_ui.dart` |

## Rules

1. Change both sides in the same task.
2. Never replace a print file with an older copy (another folder, branch or restaurant's repo) without
   comparing it line by line. Merge; do not overwrite.
3. After any change to the website files above, from `mobile/`:
   `node tool/print_agent_fixtures.js` (lists receipts that now differ), then
   `node tool/print_agent_fixtures.js --write`, then `flutter test`. Fix the Dart until it passes.
   The script needs `jsdom`: `npm i jsdom` in a temporary folder and set `NODE_PATH` to its
   `node_modules`.
4. Never edit `mobile/test/fixtures/print_agent_blocks.json` by hand, and never delete or skip
   `mobile/test/print_agent_blocks_test.dart` or `print_agent_service_test.dart`. The first one fails
   when the website print code changed and the reference was not made again.
5. A new kind of receipt or slip, or a new print switch, gets a sample in the fixture file.
6. Do not send anything to the Print Agent that the website does not send (for example a `data:`
   picture).
7. Do not build or hand over an APK while these tests fail.
