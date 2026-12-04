// The run's outcome as markdown: readable in the log and in the job summary.
export function summary(report) {
  const out = ['## Font build', '',
    `${report.built.length} built, ${report.kept} unchanged, ${report.failed.length} failed to build, ` +
    `${report.missing.length} missing upstream, ${report.retired.length} retired, ${report.newProblems.length} new problems.`];
  const section = (title, items) => {
    if (!items.length) return;
    out.push('', `**${title}**`, '', ...items.slice(0, 40).map((i) => `* ${i.name}: ${i.reason || ''}`));
    if (items.length > 40) out.push(`* ... and ${items.length - 40} more`);
  };
  section('New problems', report.newProblems);
  section('Failed to build', report.failed);
  section('Invalid in families.json', report.invalid || []);
  section('Reserved Font Names', report.rfn || []);
  section('Missing upstream', report.missing);
  if (report.retired.length) out.push('', '**Retired**', '', `* ${report.retired.join(', ')}`);
  section('Kept until renamed', report.held || []);
  // A report from before the name check says nothing about it; one from before
  // the list was written carries a count.
  if (report.rfnKept !== undefined) {
    const kept = Array.isArray(report.rfnKept) ? report.rfnKept : null;
    const count = kept ? kept.length : report.rfnKept;
    out.push('', `Reserved Font Names: ${count} ${count === 1 ? 'family is' : 'families are'} published under a reserved name `
      + `(rfnStrict ${report.rfnStrict ? 'on' : 'off'})${kept && kept.length ? `: ${kept.join(', ')}` : ''}`);
  }
  // The holder's written agreement, by entry: what lets a name stay is on record.
  if (report.rfnOverrides && report.rfnOverrides.length) out.push('', `Entries with an rfnOverride: ${report.rfnOverrides.join(', ')}`);
  return out.join('\n');
}
