/**
 * blocks / render-scene
 *
 * draw() 的場景準備階段：整理固定點、馬達、三角板邊與 2D/3D 共用疊放層。
 */

export function collectSceneIds({ compiled, comps, motorPointIds }) {
  const steps = compiled.steps || [];
  const groundIds = new Set(steps.filter(step => step.type === 'ground').map(step => step.id));
  const motorCenterIds = new Set(steps.filter(step => step.type === 'input_crank').map(step => step.center));
  // 長軸的 input_crank 只描述運動。實體馬達由 axleGeometry 放在馬達座板上。
  for (const c of comps) if (c.axleSet) motorCenterIds.delete(c.p1.id);
  motorPointIds.forEach(id => motorCenterIds.add(id));
  const modelMotorCenterIds = new Set(motorCenterIds);
  const camCenterIds = new Set(comps.filter(comp => comp.type === 'cam' && comp.p1).map(comp => comp.p1.id));
  return { groundIds, motorCenterIds, modelMotorCenterIds, camCenterIds };
}

// 手動疊放層（zlift）標到「所有平面」的連桿與三角板上：prepareRenderScene 只標目前視圖那一頁的，
// 直角安裝的子平面（3D 場景另建）會漏掉。純函式，只寫 _zlift（值與 prepareRenderScene 相同）；回傳傳入的 links。
export function markAllPlaneZlift(links, polygons, comps) {
  const list = Array.isArray(comps) ? comps : [];
  const byId = new Map(list.filter(c => c && c.id != null).map(c => [c.id, c]));
  (links || []).forEach(link => { if (link) link._zlift = (link.id ? byId.get(link.id)?.zlift : 0) || 0; });
  const key = ids => [...ids].sort().join('|');
  const lift = new Map();
  list.forEach(c => { if (c && c.type === 'triangle' && c.p1 && c.p2 && c.p3) lift.set(key([c.p1.id, c.p2.id, c.p3.id]), c.zlift || 0); });
  (polygons || []).forEach(polygon => { if (polygon && Array.isArray(polygon.points)) polygon._zlift = lift.get(key(polygon.points)) || 0; });
  return links;
}

export function prepareRenderScene({ compiled, comps, points, frameGeometry, sceneIds, computeBodyLayers, motorAssemblyLayerForBody, motorMounts }) {
  const visualization = compiled.visualization || { links: [], polygons: [] };
  const { groundIds, motorCenterIds, modelMotorCenterIds, camCenterIds } = sceneIds;
  const isGroundBar = link => Boolean(frameGeometry) && !comps.some(comp => comp.id === link.id && (comp.frameSeparate || comp.barFusionRoot)) && groundIds.has(link.p1) && groundIds.has(link.p2);
  const triangleEdgeKeys = new Set();
  (visualization.polygons || []).forEach(polygon => {
    if (!polygon.points || polygon.points.length !== 3) return;
    const [p1, p2, p3] = polygon.points;
    [[p1, p2], [p1, p3], [p2, p3]].forEach(pair => triangleEdgeKeys.add([...pair].sort().join('|')));
  });
  const validPoint = id => points[id] && Number.isFinite(points[id].x) && Number.isFinite(points[id].y);
  const triangleKey = ids => [...ids].sort().join('|');
  const layerLinks = (visualization.links || []).filter(link => link && !link.hidden && validPoint(link.p1) && validPoint(link.p2) &&
    !triangleEdgeKeys.has([link.p1, link.p2].sort().join('|')) && !isGroundBar(link));
  const triangleComps = comps.filter(comp => comp.type === 'triangle' && comp.p1 && comp.p2 && comp.p3 && validPoint(comp.p1.id) && validPoint(comp.p2.id) && validPoint(comp.p3.id));
  (visualization.links || []).forEach(link => {
    const comp = link.id ? comps.find(item => item.id === link.id) : null;
    link._zlift = comp?.zlift || 0;
    link._frameSeparate = Boolean(comp?.frameSeparate || comp?.barFusionRoot);
  });
  (visualization.polygons || []).forEach(polygon => {
    const key = triangleKey(polygon.points);
    const triangle = triangleComps.find(comp => triangleKey([comp.p1.id, comp.p2.id, comp.p3.id]) === key);
    polygon._zlift = triangle?.zlift || 0;
  });
  const compById = new Map(comps.filter(c => c && c.id != null).map(c => [c.id, c]));
  const withHoles = (base, comp) => (comp?.holes?.length || comp?.standardBlank?.mountHoles?.length)
    ? [...new Set([...base, ...(comp.holes || []).map(h => h?.id), ...(comp.standardBlank?.mountHoles || []).map(h => h?.id)].filter(Boolean))]
    : base;
  const bodyLayers = computeBodyLayers([
    ...layerLinks.map(link => ({ joints: withHoles(link._fusionJoints || [link.p1, link.p2], link.id ? compById.get(link.id) : null), lift: link._zlift || 0,
      motorDriven: link.style === 'crank' && (motorCenterIds.has(link.p1) || motorCenterIds.has(link.p2)),
      assemblyLayer: motorAssemblyLayerForBody(link.id, motorMounts) })),
    ...triangleComps.map(comp => ({ joints: withHoles([comp.p1.id, comp.p2.id, comp.p3.id], comp), lift: comp.zlift || 0,
      assemblyLayer: motorAssemblyLayerForBody(comp.id, motorMounts) }))
  ], groundIds);
  const linkLayer = new Map();
  layerLinks.forEach((link, index) => linkLayer.set(link, bodyLayers[index]));
  const triangleLayerByKey = new Map();
  triangleComps.forEach((comp, index) => triangleLayerByKey.set(triangleKey([comp.p1.id, comp.p2.id, comp.p3.id]), bodyLayers[layerLinks.length + index]));
  return { groundIds, motorCenterIds, modelMotorCenterIds, camCenterIds, isGroundBar, triangleEdgeKeys, validPoint, triangleKey,
    layerLinks, triangleComps, bodyLayers, linkLayer, triangleLayerByKey };
}
