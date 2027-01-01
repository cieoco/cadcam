const fields = [
  ['lengthMm', '長 mm'], ['widthMm', '寬 mm'], ['heightMm', '高 mm'],
  ['massG', '重量 g'], ['pieces', '切割片'], ['motors', '馬達'], ['servos', '舵機']
];
const number = value => Number.isFinite(value) ? value : null;

export function factsOf(summary, comps) {
  const size = summary?.size, motors = summary?.motors;
  // 有模型時沿用製作清單的實體片 ID，排除外購輪與定位點。
  const ids = summary?.materialIds;
  const pieces = comps?.filter(c => c.wheelWidthMm === undefined && (ids
    ? ids.has(c.id) : !c.fusedWith && ['bar', 'triangle', 'gear', 'rack'].includes(c.type)));
  return {
    lengthMm: number(size?.lengthMm), widthMm: number(size?.widthMm), heightMm: number(size?.heightMm),
    massG: number(summary?.massG), atLeast: !!summary?.missing?.length,
    pieces: pieces?.length ?? null,
    motors: Number.isFinite(motors?.tt) && Number.isFinite(motors?.n20) ? motors.tt + motors.n20 : null,
    servos: number(motors?.mg995)
  };
}

// a 是保存的版本，b 是現在的作品。
export function compareFacts(a, b) {
  return fields.map(([key, label]) => {
    const left = number(a?.[key]), right = number(b?.[key]);
    return { key, label, a: left ?? '不知道', b: right ?? '不知道',
      delta: left === null || right === null ? '不知道' : right - left };
  });
}
