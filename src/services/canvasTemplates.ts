import {
  AppLanguage,
  CreativeCanvasConnection,
  CreativeCanvasDoc,
  CreativeCanvasElement,
} from '../types/models';

export type CreativeCanvasTemplateId =
  | 'blank'
  | 'moodboard'
  | 'creative_journal'
  | 'character_board'
  | 'mind_map'
  | 'timeline'
  | 'scrapbook';

function uid(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function makeNote(
  x: number,
  y: number,
  w: number,
  h: number,
  text: string,
  bg = '#FFF2C6',
  zIndex = 5,
  rotation = 0
): CreativeCanvasElement {
  return {
    id: uid('el'),
    kind: 'sticky_note',
    x,
    y,
    width: w,
    height: h,
    rotation,
    zIndex,
    text,
    backgroundColor: bg,
    textColor: '#1E1F1C',
    fontSize: 15,
    textAlign: 'left',
  };
}

function makeText(
  x: number,
  y: number,
  w: number,
  h: number,
  text: string,
  fontSize = 18,
  zIndex = 6
): CreativeCanvasElement {
  return {
    id: uid('el'),
    kind: 'text_box',
    x,
    y,
    width: w,
    height: h,
    rotation: 0,
    zIndex,
    text,
    textColor: '#1E1F1C',
    fontSize,
    textAlign: 'left',
  };
}

function makeFrame(
  x: number,
  y: number,
  w: number,
  h: number,
  title: string,
  bg = 'rgba(255,255,255,0.52)',
  zIndex = 1
): CreativeCanvasElement {
  return {
    id: uid('el'),
    kind: 'frame',
    x,
    y,
    width: w,
    height: h,
    rotation: 0,
    zIndex,
    title,
    backgroundColor: bg,
    borderColor: '#78756E',
    strokeWidth: 2,
  };
}

export function createCanvasFromTemplate(
  templateId: CreativeCanvasTemplateId,
  language: AppLanguage,
  defaultTitle: string
): CreativeCanvasDoc {
  const now = Date.now();
  const zh = language !== 'en';

  const base: CreativeCanvasDoc = {
    id: `cc_${now}_${Math.random().toString(36).slice(2, 6)}`,
    title: defaultTitle,
    background: templateId === 'scrapbook' ? 'dotted' : 'warm_paper',
    viewport: { x: 40, y: 30, zoom: 1 },
    elements: [],
    strokes: [],
    connections: [],
    createdAt: now,
    updatedAt: now,
    origin: 'user',
  };

  if (templateId === 'blank') {
    return base;
  }

  if (templateId === 'moodboard') {
    base.elements = [
      makeFrame(80, 60, 480, 340, zh ? '氛圍與視覺參照' : 'Atmosphere & Visual Tone', 'rgba(255,255,255,0.58)', 1),
      makeNote(110, 115, 200, 140, zh ? '整體光影、空氣感與情緒關鍵字' : 'Lighting, texture, and mood keywords', '#FDE2D8', 4),
      makeNote(330, 115, 200, 140, zh ? '材質與場景意象\n（可直接拖圖片進來覆蓋）' : 'Materials & sensory cues\n(Drop reference images here)', '#E3F0E8', 5),
      makeFrame(600, 60, 280, 340, zh ? '色彩與聲音靈感' : 'Palette & Sound Notes', 'rgba(249,246,238,0.7)', 1),
      makeNote(625, 115, 225, 115, zh ? '主要色調與對比筆記' : 'Key color contrasts', '#FFF2C6', 6),
      makeNote(625, 250, 225, 115, zh ? '配樂、環境聲或節奏感' : 'Soundtrack & ambient feel', '#DFECFA', 7),
    ];
    return base;
  }

  if (templateId === 'creative_journal') {
    base.background = 'lined';
    base.elements = [
      makeText(90, 60, 420, 48, zh ? '今日靈感隨筆' : 'Loose Journal Notes', 24, 3),
      makeNote(90, 130, 250, 180, zh ? '突然浮現的畫面或一句對話⋯' : 'A fleeting scene or line of dialogue...', '#FFF2C6', 4, -1),
      makeNote(370, 140, 260, 190, zh ? '還不確定去向的碎片想法（不必急著分類）' : 'Unsettled fragments (no need to organize yet)', '#E3F0E8', 5, 1),
      makeNote(90, 340, 540, 140, zh ? '下次想繼續往下想的事：' : 'Things to revisit later:', '#FDE2D8', 6),
    ];
    return base;
  }

  if (templateId === 'character_board') {
    base.elements = [
      makeFrame(70, 50, 310, 300, zh ? '外觀與氣質參照' : 'Appearance References', 'rgba(255,255,255,0.58)', 1),
      makeFrame(410, 50, 320, 300, zh ? '性格筆記與核心矛盾' : 'Personality Notes', 'rgba(255,255,255,0.58)', 1),
      makeFrame(70, 380, 310, 230, zh ? '重要關係線索' : 'Relationships', 'rgba(243,240,252,0.55)', 1),
      makeFrame(410, 380, 320, 230, zh ? '隨手備忘與未知設定' : 'Open Questions & Hooks', 'rgba(253,246,232,0.65)', 1),
      makeNote(95, 110, 260, 135, zh ? '第一印象、習慣動作、隨身小物' : 'First impression, habits, signature item', '#FFF2C6', 5),
      makeNote(435, 110, 270, 135, zh ? '表面態度 vs. 內心真正渴望' : 'Outer demeanor vs. unspoken need', '#E3F0E8', 6),
      makeNote(95, 435, 260, 135, zh ? '信任誰？又在逃避誰？' : 'Who do they trust or avoid?', '#EFE7FB', 7),
      makeNote(435, 435, 270, 135, zh ? '還沒決定的過去事件或轉折點' : 'Undecided backstory or turning point', '#FDE2D8', 8),
    ];
    return base;
  }

  if (templateId === 'mind_map') {
    const center = makeNote(340, 210, 210, 110, zh ? '核心靈感種子' : 'Central Spark', '#E3F0E8', 6);
    const branchA = makeNote(80, 90, 190, 110, zh ? '延伸方向 A' : 'Branch A', '#FFF2C6', 7);
    const branchB = makeNote(630, 90, 190, 110, zh ? '延伸方向 B' : 'Branch B', '#FDE2D8', 8);
    const branchC = makeNote(80, 350, 190, 110, zh ? '相關畫面 / 線索' : 'Visual / Clue', '#DFECFA', 9);
    const branchD = makeNote(630, 350, 190, 110, zh ? '反差或疑問' : 'Contrast / Question', '#EFE7FB', 10);

    const conn = (from: CreativeCanvasElement, to: CreativeCanvasElement): CreativeCanvasConnection => ({
      id: uid('conn'),
      kind: 'connector',
      fromElementId: from.id,
      toElementId: to.id,
      startPoint: { x: from.x + from.width / 2, y: from.y + from.height / 2 },
      endPoint: { x: to.x + to.width / 2, y: to.y + to.height / 2 },
      color: '#4F6F62',
      strokeWidth: 2,
      zIndex: 2,
    });

    base.elements = [center, branchA, branchB, branchC, branchD];
    base.connections = [
      conn(center, branchA),
      conn(center, branchB),
      conn(center, branchC),
      conn(center, branchD),
    ];
    return base;
  }

  if (templateId === 'timeline') {
    const node1 = makeNote(70, 140, 200, 130, zh ? '起點／過往伏筆' : 'Early Seed / Backstory', '#FFF2C6', 5);
    const node2 = makeNote(330, 140, 200, 130, zh ? '關鍵轉折點' : 'Turning Point', '#FDE2D8', 6);
    const node3 = makeNote(590, 140, 200, 130, zh ? '當前衝突與餘波' : 'Current Tension', '#E3F0E8', 7);

    const arrow = (from: CreativeCanvasElement, to: CreativeCanvasElement): CreativeCanvasConnection => ({
      id: uid('conn'),
      kind: 'arrow',
      fromElementId: from.id,
      toElementId: to.id,
      startPoint: { x: from.x + from.width, y: from.y + from.height / 2 },
      endPoint: { x: to.x, y: to.y + to.height / 2 },
      color: '#2F5E4E',
      strokeWidth: 2.5,
      zIndex: 3,
    });

    base.elements = [
      makeText(70, 65, 340, 44, zh ? '事件與世界觀時間軸' : 'Story / World Timeline', 22, 4),
      node1,
      node2,
      node3,
    ];
    base.connections = [arrow(node1, node2), arrow(node2, node3)];
    return base;
  }

  // scrapbook
  base.elements = [
    makeFrame(80, 70, 320, 270, zh ? '影像剪貼區' : 'Visual Clippings', 'rgba(255,252,244,0.8)', 1),
    makeNote(340, 100, 210, 150, zh ? '手感筆記或字句拼貼' : 'Handwritten note or quote', '#FDE2D8', 5, 2),
    makeNote(110, 310, 230, 140, zh ? '隨手標記的小故事' : 'Little margin story', '#FFF2C6', 6, -2),
    makeNote(420, 280, 240, 160, zh ? '從 Messy Space 挑幾張圖片或句子貼在這裡' : 'Pin clippings or images from Messy Space here', '#E3F0E8', 7, 1),
  ];
  return base;
}
