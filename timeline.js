/* Zeitachse der To-dos: Balken von „Beginn“ bis „Fällig“, ohne Beginn ein Punkt */
const DAY_WIDTH = 5; // Pixel pro Tag
const LABEL_SPACE = 260; // Platz für Beschriftungen am rechten Rand

const dayNumber = date => {
  const [y, m, d] = date.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / 864e5;
};

// Zeitraum einer Aufgabe oder null, wenn sie nicht auf die Achse passt.
// Vertippte Jahre (0202, 2207) würden die Achse sonst endlos strecken.
function taskSpan(t) {
  const now = dayNumber(iso(new Date()));
  const days = [t.start, t.date].filter(Boolean).map(dayNumber);
  if (!days.length || days.some(d => !(d > now - 730 && d < now + 1825))) return null;
  return { from: Math.min(...days), to: Math.max(...days) };
}

function timelineView() {
  const today = iso(new Date());
  const now = dayNumber(today);
  const ceremonies = weddings().map(w => ({ ...w, span: taskSpan({ date: w.date }) })).filter(w => w.span);

  const all = ofType('aufgabe').filter(t => shows(weddingOf(t))).map(task => ({ task, span: taskSpan(task) }));
  const dated = all.filter(x => x.span).sort((a, b) => a.span.from - b.span.from || a.span.to - b.span.to);
  const undated = all.filter(x => !x.span && !isDone(x.task)).map(x => x.task);

  const undatedCard = undated.length ? card(`Noch nicht eingeplant (${undated.length})`,
    hint('Mit einem Datum erscheint die Aufgabe auf der Zeitachse.'),
    h('ul', {}, undated.map(t => {
      const input = h('input', { type: 'date', value: t.date || '', 'aria-label': `Fällig am: ${t.text}` });
      return h('li', {},
        h('span', {}, themeOf(t) ? `${themeOf(t).text} › ${t.text}` : t.text),
        input,
        h('button', { onclick: () => { if (input.value) { Store.update('todos', t.id, { date: input.value }); render(); } } }, 'Einplanen'));
    }))) : null;

  if (!dated.length) return [card('Zeitachse', hint('Noch keine Aufgabe mit Datum.')), undatedCard].filter(Boolean);

  // Achse von Monatsanfang bis Monatsende
  const marks = [now, ...dated.flatMap(x => [x.span.from, x.span.to]), ...ceremonies.map(w => w.span.to)];
  const first = new Date(Math.min(...marks) * 864e5);
  const last = new Date(Math.max(...marks) * 864e5);
  const start = Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), 1) / 864e5;
  const end = Date.UTC(last.getUTCFullYear(), last.getUTCMonth() + 1, 1) / 864e5;
  const x = day => (day - start) * DAY_WIDTH;

  const months = [];
  for (let d = new Date(start * 864e5); d.getTime() / 864e5 < end; d.setUTCMonth(d.getUTCMonth() + 1)) {
    const label = d.toLocaleDateString('de-DE', { month: 'short', year: '2-digit', timeZone: 'UTC' });
    months.push(h('span', { className: 'tl-month', style: `left:${x(d.getTime() / 864e5)}px` }, label));
  }
  const line = (day, className, label) => h('div', { className: 'tl-line ' + className, style: `left:${x(day)}px` }, h('span', {}, label));

  const row = ({ task, span }) => {
    const state = isDone(task) ? 'done' : (task.date || task.start) && dayNumber(task.date || task.start) < now ? 'overdue' : 's' + STATUS.indexOf(task.status);
    const point = span.from === span.to;
    const when = point ? nice(task.date || task.start) : [task.start, task.date].sort().map(nice).join(' bis ');
    return h('div', { className: 'tl-row' }, h('button', {
      className: `tl-task ${state}${point ? '' : ' long'} ${weddingOf(task)}`, style: `left:${x(span.from)}px`,
      title: `${task.text} · ${when} · ${task.status}`,
      'aria-label': `${task.text}, ${when}, ${state === 'overdue' ? 'überfällig' : task.status}`,
      onclick: () => jump('todos', task.id)
    },
    h('i', { className: point ? 'tl-point' : 'tl-bar', style: point ? '' : `width:${(span.to - span.from + 1) * DAY_WIDTH}px` }),
    h('span', {}, task.text)));
  };

  // Themen in der Reihenfolge ihrer ersten Aufgabe, Aufgaben ohne Thema zuletzt
  const groups = new Map();
  for (const entry of dated) {
    const theme = themeOf(entry.task) || null;
    if (!groups.has(theme)) groups.set(theme, []);
    groups.get(theme).push(entry);
  }
  const ordered = [...groups].sort(([a], [b]) => !a - !b);

  const scroller = h('div', { className: 'timeline', tabIndex: 0, role: 'region', 'aria-label': 'Zeitachse, seitlich scrollbar' },
    h('div', { className: 'tl-inner', style: `width:${x(end) + LABEL_SPACE}px` },
      h('div', { className: 'tl-months' }, months),
      line(now, 'today', 'Heute'),
      ceremonies.map(w => line(w.span.to, 'wedding ' + w.key, '♥ ' + w.label)),
      ordered.map(([theme, entries]) => [
        h('div', { className: 'tl-theme' }, h('span', {}, theme ? theme.text : 'Ohne Thema')),
        ...entries.map(row)
      ]).flat()));
  // Erst nach dem Einhängen ins Dokument lässt sich scrollen
  queueMicrotask(() => { scroller.scrollLeft = x(now) - 60; });

  return [
    card('Zeitachse', scroller,
      h('div', { className: 'tl-legend' },
        [['s0', 'Offen'], ['s1', 'In Arbeit'], ['done', 'Erledigt'], ['overdue', 'Überfällig']].map(([c, text]) =>
          h('span', { className: c }, h('i', { className: 'tl-point' }), text)))),
    undatedCard
  ].filter(Boolean);
}
