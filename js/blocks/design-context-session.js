import {buildDesignContext, renderDesignContext} from './design-context-overlay.js';

// Only the drill-in session owns these controls and this reference pose.
export function createDesignContext({member, cameraPose, model, points, findings, comps, modules, members, labelFor, draw, back}) {
  const sourceId = member.designInstance?.sourceId || member.id;
  const occurrences = members.filter(m => (m.designInstance?.sourceId || m.id) === sourceId);
  const projections = new Map();
  // Freeze the reference at entry. Later source edits may change the same component objects.
  const scene = {model, ...structuredClone({points, findings, comps, modules})};
  function projection(id) {
    if (!projections.has(id)) projections.set(id, buildDesignContext({...scene, memberId:id}));
    return projections.get(id);
  }
  const bar = document.createElement('div');
  bar.className = 'design-context-tools';
  const returnButton = document.createElement('button');
  returnButton.type = 'button';
  returnButton.id = 'returnToAssembly';
  returnButton.className = 'design-tab';
  returnButton.textContent = '← 回到組立';
  returnButton.onclick = back;
  const label = document.createElement('label');
  const visible = document.createElement('input');
  visible.type = 'checkbox';
  visible.id = 'designContextVisible';
  visible.checked = true;
  visible.onchange = draw;
  label.append(visible, '參考鄰居');
  const select = document.createElement('select');
  select.id = 'designContextMember';
  select.setAttribute('aria-label', '參考用件');
  for (const m of occurrences) select.add(new Option(labelFor(m.id), m.id));
  select.value = member.id;
  select.onchange = draw;
  bar.append(returnButton, select, label);
  return {
    memberId: member.id, cameraPose,
    render(svg, focus, project) {
      const tabs = document.getElementById('designTabs');
      if (!bar.isConnected) { tabs.prepend(bar); tabs.scrollLeft=0; }
      const context = focus === sourceId ? projection(select.value) : null;
      select.hidden = focus !== sourceId || occurrences.length < 2;
      label.hidden = !context;
      if (visible.checked && context) renderDesignContext(svg, context, {project, labelFor});
    },
    close() { bar.remove(); }
  };
}
