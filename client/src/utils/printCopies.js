// Print 2 copies as ONE document (2026-09-10, agent.md) — printing the same window twice via two
// separate window.print() calls opens two independent print/PDF jobs (two separate PDF files when
// "Save as PDF" is the destination, or two print-dialog prompts), not what "2 copies" should mean.
// Instead, duplicate the printable <body> content once inside the SAME document (first copy ends
// with a CSS page-break so print/PDF output puts the second copy on its own page) and print once —
// this always produces exactly one PDF containing both copies, one per page.
export function duplicateBodyForTwoCopies(html) {
  const bodyOpenTag = '<body>';
  const bodyOpenIdx = html.indexOf(bodyOpenTag);
  const bodyCloseIdx = html.indexOf('</body>');
  if (bodyOpenIdx === -1 || bodyCloseIdx === -1) return html; // unexpected shape — print as-is rather than corrupt it

  const before = html.slice(0, bodyOpenIdx + bodyOpenTag.length);
  const bodyContent = html.slice(bodyOpenIdx + bodyOpenTag.length, bodyCloseIdx);
  const after = html.slice(bodyCloseIdx);

  return `${before}<div style="page-break-after: always;">${bodyContent}</div>${bodyContent}${after}`;
}
