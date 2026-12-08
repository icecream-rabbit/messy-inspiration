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

interface TemplateStrings {
  moodFrame1: string;
  moodNote1: string;
  moodNote2: string;
  moodFrame2: string;
  moodNote3: string;
  moodNote4: string;
  journalTitle: string;
  journalNote1: string;
  journalNote2: string;
  journalNote3: string;
  charFrame1: string;
  charFrame2: string;
  charFrame3: string;
  charFrame4: string;
  charNote1: string;
  charNote2: string;
  charNote3: string;
  charNote4: string;
  mindCenter: string;
  mindBranchA: string;
  mindBranchB: string;
  mindBranchC: string;
  mindBranchD: string;
  timelineTitle: string;
  timelineNode1: string;
  timelineNode2: string;
  timelineNode3: string;
  scrapFrame: string;
  scrapNote1: string;
  scrapNote2: string;
  scrapNote3: string;
}

const TEMPLATE_STRINGS: Record<AppLanguage, TemplateStrings> = {
  en: {
    moodFrame1: 'Atmosphere & Visual Tone',
    moodNote1: 'Lighting, texture, and mood keywords',
    moodNote2: 'Materials & sensory cues\n(Drop reference images here)',
    moodFrame2: 'Palette & Sound Notes',
    moodNote3: 'Key color contrasts',
    moodNote4: 'Soundtrack & ambient feel',
    journalTitle: 'Loose Journal Notes',
    journalNote1: 'A fleeting scene or line of dialogue...',
    journalNote2: 'Unsettled fragments (no need to organize yet)',
    journalNote3: 'Things to revisit later:',
    charFrame1: 'Appearance References',
    charFrame2: 'Personality Notes',
    charFrame3: 'Relationships',
    charFrame4: 'Open Questions & Hooks',
    charNote1: 'First impression, habits, signature item',
    charNote2: 'Outer demeanor vs. unspoken need',
    charNote3: 'Who do they trust or avoid?',
    charNote4: 'Undecided backstory or turning point',
    mindCenter: 'Central Spark',
    mindBranchA: 'Branch A',
    mindBranchB: 'Branch B',
    mindBranchC: 'Visual / Clue',
    mindBranchD: 'Contrast / Question',
    timelineTitle: 'Story / World Timeline',
    timelineNode1: 'Early Seed / Backstory',
    timelineNode2: 'Turning Point',
    timelineNode3: 'Current Tension',
    scrapFrame: 'Visual Clippings',
    scrapNote1: 'Handwritten note or quote',
    scrapNote2: 'Little margin story',
    scrapNote3: 'Pin clippings or images from Messy Space here',
  },
  'zh-TW': {
    moodFrame1: '氛圍與視覺參照',
    moodNote1: '整體光影、空氣感與情緒關鍵字',
    moodNote2: '材質與場景意象\n（可直接拖圖片進來覆蓋）',
    moodFrame2: '色彩與聲音靈感',
    moodNote3: '主要色調與對比筆記',
    moodNote4: '配樂、環境聲或節奏感',
    journalTitle: '今日靈感隨筆',
    journalNote1: '突然浮現的畫面或一句對話⋯',
    journalNote2: '還不確定去向的碎片想法（不必急著分類）',
    journalNote3: '下次想繼續往下想的事：',
    charFrame1: '外觀與氣質參照',
    charFrame2: '性格筆記與核心矛盾',
    charFrame3: '重要關係線索',
    charFrame4: '隨手備忘與未知設定',
    charNote1: '第一印象、習慣動作、隨身小物',
    charNote2: '表面態度 vs. 內心真正渴望',
    charNote3: '信任誰？又在逃避誰？',
    charNote4: '還沒決定的過去事件或轉折點',
    mindCenter: '核心靈感種子',
    mindBranchA: '延伸方向 A',
    mindBranchB: '延伸方向 B',
    mindBranchC: '相關畫面 / 線索',
    mindBranchD: '反差或疑問',
    timelineTitle: '事件與世界觀時間軸',
    timelineNode1: '起點／過往伏筆',
    timelineNode2: '關鍵轉折點',
    timelineNode3: '當前衝突與餘波',
    scrapFrame: '影像剪貼區',
    scrapNote1: '手感筆記或字句拼貼',
    scrapNote2: '隨手標記的小故事',
    scrapNote3: '從 Messy Space 挑幾張圖片或句子貼在這裡',
  },
  'zh-CN': {
    moodFrame1: '氛围与视觉参照',
    moodNote1: '整体光影、空气感与情绪关键词',
    moodNote2: '材质与场景意象\n（可直接拖入图片覆盖）',
    moodFrame2: '色彩与声音灵感',
    moodNote3: '主要色调与对比笔记',
    moodNote4: '配乐、环境音或节奏感',
    journalTitle: '今日灵感随笔',
    journalNote1: '突然浮现的画面或一句对白…',
    journalNote2: '还不确定去向的碎片想法（不必急着分类）',
    journalNote3: '下次想继续往下想的事：',
    charFrame1: '外观与气质参照',
    charFrame2: '性格笔记与核心矛盾',
    charFrame3: '重要关系线索',
    charFrame4: '随手备忘与未知设定',
    charNote1: '第一印象、习惯动作、随身小物',
    charNote2: '表面态度 vs. 内心真正渴望',
    charNote3: '信任谁？又在回避谁？',
    charNote4: '还没决定的过往事件或转折点',
    mindCenter: '核心灵感种子',
    mindBranchA: '延伸方向 A',
    mindBranchB: '延伸方向 B',
    mindBranchC: '相关画面 / 线索',
    mindBranchD: '反差或疑问',
    timelineTitle: '事件与世界观时间线',
    timelineNode1: '起点 / 过往伏笔',
    timelineNode2: '关键转折点',
    timelineNode3: '当前冲突与余波',
    scrapFrame: '影像剪贴区',
    scrapNote1: '手写笔记或字句拼贴',
    scrapNote2: '随手标记的小故事',
    scrapNote3: '从 Messy Space 挑几张图片或句子贴在这里',
  },
  ja: {
    moodFrame1: '雰囲気とビジュアル参照',
    moodNote1: '光影、空気感、感情のキーワード',
    moodNote2: '質感や情景の手がかり\n（ここに参照画像をドロップできます）',
    moodFrame2: '配色と音のインスピレーション',
    moodNote3: '主な色調とコントラストのメモ',
    moodNote4: 'サウンドトラックや環境音のイメージ',
    journalTitle: '今日のアイデア走り書き',
    journalNote1: 'ふと浮かんだ場面やセリフの一言…',
    journalNote2: 'まだ行き先が決まらない断片（今は分類しなくて大丈夫）',
    journalNote3: '次回もう少し掘り下げたいこと：',
    charFrame1: '外見・佇まいの参照',
    charFrame2: '性格メモと内面の矛盾',
    charFrame3: '主な人間関係の手がかり',
    charFrame4: '未定の設定・問いかけ',
    charNote1: '第一印象、癖、いつも持ち歩く物',
    charNote2: '表向きの態度 vs. 本当に望んでいること',
    charNote3: '誰を信頼し、誰から距離を置いているか？',
    charNote4: 'まだ決まっていない過去や転機',
    mindCenter: '中心のアイデア',
    mindBranchA: '展開の方向 A',
    mindBranchB: '展開の方向 B',
    mindBranchC: '関連ビジュアル／手がかり',
    mindBranchD: '対比や疑問',
    timelineTitle: '出来事・世界観のタイムライン',
    timelineNode1: '出発点／過去の伏線',
    timelineNode2: '転機となる出来事',
    timelineNode3: '現在の葛藤と余韻',
    scrapFrame: 'ビジュアル・クリッピング',
    scrapNote1: '手書き風メモや引用フレーズ',
    scrapNote2: '余白に添えた小さなエピソード',
    scrapNote3: 'Messy Space の画像や断片をここにピン留め',
  },
  ko: {
    moodFrame1: '분위기 및 시각 참조',
    moodNote1: '빛과 그림자, 공기감, 감정 키워드',
    moodNote2: '질감과 감각적 단서\n(참고 이미지를 여기에 끌어다 놓을 수 있습니다)',
    moodFrame2: '색감과 소리 영감',
    moodNote3: '핵심 색조와 대비 메모',
    moodNote4: '배경음악, 환경음 또는 리듬감',
    journalTitle: '자유로운 메모 노트',
    journalNote1: '문득 떠오른 장면이나 대사 한 줄...',
    journalNote2: '아직 방향을 정하지 않은 조각들 (지금 당장 분류하지 않아도 됩니다)',
    journalNote3: '다음에 이어서 생각해 볼 점:',
    charFrame1: '외모 및 분위기 참조',
    charFrame2: '성격 메모와 내면의 모순',
    charFrame3: '주요 관계 단서',
    charFrame4: '열린 질문과 미정 설정',
    charNote1: '첫인상, 버릇, 늘 지니고 다니는 소지품',
    charNote2: '겉으로 드러내는 태도 vs. 속마음의 갈망',
    charNote3: '누구를 믿고, 누구를 피하고 있나요?',
    charNote4: '아직 정하지 않은 과거 사건이나 전환점',
    mindCenter: '핵심 영감의 씨앗',
    mindBranchA: '확장 방향 A',
    mindBranchB: '확장 방향 B',
    mindBranchC: '관련 이미지 / 단서',
    mindBranchD: '대비 또는 의문점',
    timelineTitle: '이야기 / 세계관 타임라인',
    timelineNode1: '출발점 / 과거 복선',
    timelineNode2: '핵심 전환점',
    timelineNode3: '현재 갈등과 여파',
    scrapFrame: '이미지 스크랩 영역',
    scrapNote1: '손글씨 메모 또는 문장 조각',
    scrapNote2: '여백에 적은 짧은 이야기',
    scrapNote3: 'Messy Space의 이미지나 문구를 여기에 붙여 보세요',
  },
};

export function createCanvasFromTemplate(
  templateId: CreativeCanvasTemplateId,
  language: AppLanguage,
  defaultTitle: string
): CreativeCanvasDoc {
  const now = Date.now();
  const s = TEMPLATE_STRINGS[language] ?? TEMPLATE_STRINGS['zh-TW'];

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
      makeFrame(80, 60, 480, 340, s.moodFrame1, 'rgba(255,255,255,0.58)', 1),
      makeNote(110, 115, 200, 140, s.moodNote1, '#FDE2D8', 4),
      makeNote(330, 115, 200, 140, s.moodNote2, '#E3F0E8', 5),
      makeFrame(600, 60, 280, 340, s.moodFrame2, 'rgba(249,246,238,0.7)', 1),
      makeNote(625, 115, 225, 115, s.moodNote3, '#FFF2C6', 6),
      makeNote(625, 250, 225, 115, s.moodNote4, '#DFECFA', 7),
    ];
    return base;
  }

  if (templateId === 'creative_journal') {
    base.background = 'lined';
    base.elements = [
      makeText(90, 60, 420, 48, s.journalTitle, 24, 3),
      makeNote(90, 130, 250, 180, s.journalNote1, '#FFF2C6', 4, -1),
      makeNote(370, 140, 260, 190, s.journalNote2, '#E3F0E8', 5, 1),
      makeNote(90, 340, 540, 140, s.journalNote3, '#FDE2D8', 6),
    ];
    return base;
  }

  if (templateId === 'character_board') {
    base.elements = [
      makeFrame(70, 50, 310, 300, s.charFrame1, 'rgba(255,255,255,0.58)', 1),
      makeFrame(410, 50, 320, 300, s.charFrame2, 'rgba(255,255,255,0.58)', 1),
      makeFrame(70, 380, 310, 230, s.charFrame3, 'rgba(243,240,252,0.55)', 1),
      makeFrame(410, 380, 320, 230, s.charFrame4, 'rgba(253,246,232,0.65)', 1),
      makeNote(95, 110, 260, 135, s.charNote1, '#FFF2C6', 5),
      makeNote(435, 110, 270, 135, s.charNote2, '#E3F0E8', 6),
      makeNote(95, 435, 260, 135, s.charNote3, '#EFE7FB', 7),
      makeNote(435, 435, 270, 135, s.charNote4, '#FDE2D8', 8),
    ];
    return base;
  }

  if (templateId === 'mind_map') {
    const center = makeNote(340, 210, 210, 110, s.mindCenter, '#E3F0E8', 6);
    const branchA = makeNote(80, 90, 190, 110, s.mindBranchA, '#FFF2C6', 7);
    const branchB = makeNote(630, 90, 190, 110, s.mindBranchB, '#FDE2D8', 8);
    const branchC = makeNote(80, 350, 190, 110, s.mindBranchC, '#DFECFA', 9);
    const branchD = makeNote(630, 350, 190, 110, s.mindBranchD, '#EFE7FB', 10);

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
    const node1 = makeNote(70, 140, 200, 130, s.timelineNode1, '#FFF2C6', 5);
    const node2 = makeNote(330, 140, 200, 130, s.timelineNode2, '#FDE2D8', 6);
    const node3 = makeNote(590, 140, 200, 130, s.timelineNode3, '#E3F0E8', 7);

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
      makeText(70, 65, 340, 44, s.timelineTitle, 22, 4),
      node1,
      node2,
      node3,
    ];
    base.connections = [arrow(node1, node2), arrow(node2, node3)];
    return base;
  }

  // scrapbook
  base.elements = [
    makeFrame(80, 70, 320, 270, s.scrapFrame, 'rgba(255,252,244,0.8)', 1),
    makeNote(340, 100, 210, 150, s.scrapNote1, '#FDE2D8', 5, 2),
    makeNote(110, 310, 230, 140, s.scrapNote2, '#FFF2C6', 6, -2),
    makeNote(420, 280, 240, 160, s.scrapNote3, '#E3F0E8', 7, 1),
  ];
  return base;
}
