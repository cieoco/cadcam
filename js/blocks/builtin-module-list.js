// 內建模組：齒條升降（輸出 carriage＝LiftOutput）、齒輪夾爪（base GCA；去掉夾爪任務 params）。
export const BUILTIN_MODULES = [
  { id: 'hydraulic-lift', name: '針筒升降臂', source: 'hydraulic-h02', description: '沿用 H02 桿件與針筒，保留原作品加入；可改孔距並以伸出量試動。' },
  { id: 'hydraulic-gripper', name: '針筒夾爪', source: 'hydraulic-h03', description: '沿用 H03 交叉夾臂；選自己的固定板、面與位置組立。' },
  { id: 'hydraulic-base', name: '針筒旋轉底盤', source: 'hydraulic-h07', description: '沿用 H07 雙圓盤底座；可選轉盤零件承接升降臂，接合後再試動。' },
  { id: 'rack-lift', name: '齒條升降', source: 'competition-rack-lift', description: '小齒輪帶動垂直齒條升降。' },
  { id: 'gear-gripper', variantNote: '增加安裝基準，改用 MG995 0°～24°；不保留依物件寬度自動算開口的任務。', name: '齒輪夾爪', source: 'gear-gripper', description: '雙齒輪同步開合夾爪。' },
  { id: 'fourbar-lift', variantNote: '模組取消原範例的手腕馬達並加斜撐，活動臂為 140 mm，舵機範圍 −60°～60°；不是原範例的雙動力配置。', name: '四連桿升降臂', source: 'competition-fourbar-lift', description: '平行四連桿升降，工具架保持水平。' },
  { id: 'single-servo-claw', name: '單側活動夾爪', source: 'single-servo-claw', description: '一側固定、一側旋轉；可改爪長與角度，夾持力未驗證。' },
  { id: 'single-axis-wrist', name: '單軸手腕', source: 'single-axis-wrist', description: '調整末端朝向；可改臂長與角度，支承與扭力未驗證。' },
  { id: 'swing-intake', name: '擺臂進料', source: 'competition-roller-intake', description: '沿用進料臂範例；可改連桿與擺角，不含示範物件，收料接觸未驗證。' },
  { id: 'tipping-bucket', name: '單軸翻斗', source: 'tipping-bucket', root: 'Driver', blocks: true, description: '加入整組翻斗（標準積木），保留內部接合；可調傾倒角，物料流動與承載未驗證。' },
  { id: 'lift-bucket', name: '平行升降托斗', source: 'lift-bucket', root: 'Lift', blocks: true, description: '加入升降臂與托斗整組（標準積木），保留內部接合；姿態保持但沿圓弧升降，承載未驗證。' },
  { id: 'parallel-gripper', name: '雙側平行夾爪', source: 'parallel-gripper', description: '等齒輪帶兩組四連桿保持夾指平行；沿圓弧平移，接觸與承載未驗證。' },
  { id:'block-gear-gripper',name:'積木夾爪',source:'block-gear-gripper', description: 'MG995 帶兩顆齒輪與彎桿，雙側同步開合；夾持力與承載未驗證。' },
  { id: 'four-wheel-chassis', name: '四輪雙層底盤', source: 'four-wheel-chassis', root: 'Mod2', description: '四顆 TT 輪、上下板與共用側板整組加入，上板可承接機構；承載未驗證。' },
  { id: 'roller-frame', name: '四軸垂直輸送架', source: 'roller-frame', root: 'Mod1', description: '五板、四軸、鏈傳動與送球示意整組加入，可逐軸拆裝；負載與鏈張力未驗證。' }
];
