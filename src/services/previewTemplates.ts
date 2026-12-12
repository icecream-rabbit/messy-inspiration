import {
  AppLanguage,
  CreativePreviewData,
  PreviewCanonKind,
  PreviewTemplateKind,
} from '../types/models';

export interface PreviewTemplateDefinition {
  id: PreviewTemplateKind;
  defaultCanonKind: PreviewCanonKind;
  title: Record<'en' | 'zh-TW' | 'ja' | 'ko', string>;
  description: Record<'en' | 'zh-TW' | 'ja' | 'ko', string>;
  scaffold: Record<
    'en' | 'zh-TW' | 'ja' | 'ko',
    {
      conceptTitle: string;
      conceptSummary: string;
      sections: Array<{ title: string; content: string }>;
      established?: string[];
      undecided?: string[];
      questions?: string[];
    }
  >;
}

export const PREVIEW_TEMPLATES: PreviewTemplateDefinition[] = [
  {
    id: 'custom',
    defaultCanonKind: 'custom',
    title: {
      en: 'Custom / Blank Structure',
      'zh-TW': '自訂空白結構',
      ja: 'カスタム／空白構成',
      ko: '사용자 지정 / 빈 구조',
    },
    description: {
      en: 'Start empty and add only the cards or sections you need.',
      'zh-TW': '從空白開始，自由新增需要的區塊與卡片，不受固定欄位限制。',
      ja: '白紙から始めて、必要なセクションだけを追加できます。',
      ko: '빈 상태에서 시작해 필요한 섹션과 카드만 자유롭게 추가합니다.',
    },
    scaffold: {
      en: {
        conceptTitle: 'Untitled Creative Preview',
        conceptSummary: '',
        sections: [],
      },
      'zh-TW': {
        conceptTitle: '未命名創意預覽',
        conceptSummary: '',
        sections: [],
      },
      ja: {
        conceptTitle: '無題のクリエイティブプレビュー',
        conceptSummary: '',
        sections: [],
      },
      ko: {
        conceptTitle: '제목 없는 크리에이티브 프리뷰',
        conceptSummary: '',
        sections: [],
      },
    },
  },
  {
    id: 'character_showcase',
    defaultCanonKind: 'main_canon',
    title: {
      en: 'Character Showcase',
      'zh-TW': '角色設定展示',
      ja: 'キャラクター紹介',
      ko: '캐릭터 쇼케이스',
    },
    description: {
      en: 'Present character traits, motifs, relationships, and voice notes.',
      'zh-TW': '整理角色氣質、標誌性物件、人際關係與對白感。',
      ja: 'キャラクターの個性、モチーフ、関係性やセリフの印象を整理します。',
      ko: '캐릭터의 성격, 상징 소품, 관계 및 말투 메모를 정리합니다.',
    },
    scaffold: {
      en: {
        conceptTitle: 'Character Showcase',
        conceptSummary: 'A clear overview of character presence, core habits, and narrative tension.',
        sections: [
          { title: 'Core Impression & Voice', content: '' },
          { title: 'Key Relationships', content: '' },
        ],
        established: ['Core silhouette / visual motif: '],
        undecided: ['Backstory detail still open: '],
      },
      'zh-TW': {
        conceptTitle: '角色設定展示',
        conceptSummary: '整理角色的核心氣質、日常習慣與故事張力所在。',
        sections: [
          { title: '核心印象與說話方式', content: '' },
          { title: '重要關係線', content: '' },
        ],
        established: ['代表性外貌／隨身物件：'],
        undecided: ['尚在保留空間的過往細節：'],
      },
      ja: {
        conceptTitle: 'キャラクター紹介',
        conceptSummary: 'キャラクターの雰囲気、日常の癖、物語上の核をまとめます。',
        sections: [
          { title: '第一印象と口調', content: '' },
          { title: '主な関係性', content: '' },
        ],
        established: ['象徴的なシルエット・持ち物：'],
        undecided: ['まだ余白を残している過去設定：'],
      },
      ko: {
        conceptTitle: '캐릭터 쇼케이스',
        conceptSummary: '캐릭터의 분위기, 핵심 습관, 서사적 긴장감을 정리합니다.',
        sections: [
          { title: '핵심 인상과 말투', content: '' },
          { title: '주요 관계선', content: '' },
        ],
        established: ['대표 실루엣 / 소품: '],
        undecided: ['아직 열어 둔 과거 서사: '],
      },
    },
  },
  {
    id: 'worldbuilding_showcase',
    defaultCanonKind: 'main_canon',
    title: {
      en: 'Worldbuilding Showcase',
      'zh-TW': '世界觀展示',
      ja: '世界観ショーケース',
      ko: '세계관 쇼케이스',
    },
    description: {
      en: 'Organize atmosphere, unspoken social customs, geography, and mood.',
      'zh-TW': '呈現環境氛圍、在地生活默契、地理特徵與核心色彩。',
      ja: '街の空気感、暗黙の習慣、地形や色彩トーンを整理します。',
      ko: '지역 분위기, 암묵적 생활 규칙, 지형과 색채 톤을 정리합니다.',
    },
    scaffold: {
      en: {
        conceptTitle: 'Worldbuilding Showcase',
        conceptSummary: 'Sensory atmosphere, everyday rituals, and places where stories intersect.',
        sections: [
          { title: 'Atmosphere & Daily Customs', content: '' },
          { title: 'Landmarks & Rules of the Setting', content: '' },
        ],
      },
      'zh-TW': {
        conceptTitle: '世界觀展示',
        conceptSummary: '記錄感官氛圍、居民日常習慣，以及故事交會的場域細節。',
        sections: [
          { title: '氛圍與生活默契', content: '' },
          { title: '地標與場域規則', content: '' },
        ],
      },
      ja: {
        conceptTitle: '世界観ショーケース',
        conceptSummary: '空気感や土地の習慣、物語が交差する舞台を整理します。',
        sections: [
          { title: '雰囲気と暮らしの習慣', content: '' },
          { title: 'ランドマークと土地のルール', content: '' },
        ],
      },
      ko: {
        conceptTitle: '세계관 쇼케이스',
        conceptSummary: '감각적 분위기, 일상 관습, 이야기가 교차하는 장소를 정리합니다.',
        sections: [
          { title: '분위기와 생활 관습', content: '' },
          { title: '랜드마크와 세계 규칙', content: '' },
        ],
      },
    },
  },
  {
    id: 'story_showcase',
    defaultCanonKind: 'main_canon',
    title: {
      en: 'Story Showcase',
      'zh-TW': '故事大綱展示',
      ja: 'ストーリー構成紹介',
      ko: '스토리 쇼케이스',
    },
    description: {
      en: 'Frame premise, acts or beats, tone references, and open threads.',
      'zh-TW': '梳理故事前提、各幕節奏、氛圍參考與待延伸的伏筆。',
      ja: '導入、幕ごとの流れ、雰囲気のリファレンスと未解決の糸をまとめます。',
      ko: '이야기 전제, 막별 흐름, 분위기 레퍼런스와 열린 떡밥을 정리합니다.',
    },
    scaffold: {
      en: {
        conceptTitle: 'Story Showcase',
        conceptSummary: 'Core premise, emotional arc, and scenes currently taking shape.',
        sections: [
          { title: 'Premise & Opening', content: '' },
          { title: 'Key Turning Points', content: '' },
        ],
      },
      'zh-TW': {
        conceptTitle: '故事大綱展示',
        conceptSummary: '核心故事前提、情感弧線，以及正在成形中的關鍵場景。',
        sections: [
          { title: '核心前提與開場', content: '' },
          { title: '主要轉折場景', content: '' },
        ],
      },
      ja: {
        conceptTitle: 'ストーリー構成紹介',
        conceptSummary: '物語の前提、感情の弧、形になりつつある場面をまとめます。',
        sections: [
          { title: '前提と導入', content: '' },
          { title: '主な転換点', content: '' },
        ],
      },
      ko: {
        conceptTitle: '스토리 쇼케이스',
        conceptSummary: '핵심 전제, 감정선, 구체화 중인 주요 장면을 정리합니다.',
        sections: [
          { title: '전제와 도입', content: '' },
          { title: '주요 전환점', content: '' },
        ],
      },
    },
  },
  {
    id: 'timeline_showcase',
    defaultCanonKind: 'main_canon',
    title: {
      en: 'Timeline Showcase',
      'zh-TW': '時間線整理',
      ja: 'タイムライン整理',
      ko: '타임라인 쇼케이스',
    },
    description: {
      en: 'Map chronological eras, turning events, and unresolved gaps.',
      'zh-TW': '依時期整理重要事件順序、時間差與尚未定案的時間縫隙。',
      ja: '出来事の順序、時間のずれ、まだ埋めていない空白を並べます。',
      ko: '시대별 사건 순서, 시간차, 아직 비워 둔 간격을 정리합니다.',
    },
    scaffold: {
      en: {
        conceptTitle: 'Timeline Showcase',
        conceptSummary: 'Chronological anchor points and how past events echo into the present.',
        sections: [
          { title: 'Early Era / Before Opening', content: '' },
          { title: 'Present Timeline Sequence', content: '' },
        ],
      },
      'zh-TW': {
        conceptTitle: '時間線整理',
        conceptSummary: '標記時間軸錨點，並觀察過去事件如何影響現階段的故事。',
        sections: [
          { title: '故事開場前／過去時期', content: '' },
          { title: '現在時間軸事件順序', content: '' },
        ],
      },
      ja: {
        conceptTitle: 'タイムライン整理',
        conceptSummary: '時系列の節目と、過去の出来事が現在へどう響くかを整理します。',
        sections: [
          { title: '本編前・過去の時期', content: '' },
          { title: '現在の時系列イベント', content: '' },
        ],
      },
      ko: {
        conceptTitle: '타임라인 쇼케이스',
        conceptSummary: '연대기적 기준점과 과거 사건이 현재에 미치는 여운을 정리합니다.',
        sections: [
          { title: '본편 이전 / 과거 시기', content: '' },
          { title: '현재 시간순 사건', content: '' },
        ],
      },
    },
  },
  {
    id: 'if_timeline',
    defaultCanonKind: 'if_timeline',
    title: {
      en: 'IF / Alternate Timeline',
      'zh-TW': 'IF ／ 假想平行線',
      ja: 'IF・別世界線',
      ko: 'IF / 대체 타임라인',
    },
    description: {
      en: 'Explore a "what if" divergence completely isolated from main canon.',
      'zh-TW': '探索與主線正史隔離的「如果當初⋯」分歧時間線，不影響原設定。',
      ja: '正史とは完全に分離して「もしも〜だったら」の分岐世界線を探ります。',
      ko: '본편 정사와 완전히 분리된 상태에서 "만약 ~했다면" 분기를 탐구합니다.',
    },
    scaffold: {
      en: {
        conceptTitle: 'IF Timeline Draft',
        conceptSummary: 'Divergent timeline scenario isolated from main canon records.',
        sections: [
          { title: 'Divergence Point', content: '' },
          { title: 'How Characters React Differently', content: '' },
        ],
      },
      'zh-TW': {
        conceptTitle: 'IF 假想時間線草稿',
        conceptSummary: '與主線正史各自獨立的分歧假想，調整這裡不會改動主線內容。',
        sections: [
          { title: '分歧起點', content: '' },
          { title: '角色與局勢的連鎖變化', content: '' },
        ],
      },
      ja: {
        conceptTitle: 'IF世界線ドラフト',
        conceptSummary: '正史とは独立した分岐シナリオ。ここを編集しても本編には影響しません。',
        sections: [
          { title: '分岐点', content: '' },
          { title: '変化したキャラクター・展開', content: '' },
        ],
      },
      ko: {
        conceptTitle: 'IF 타임라인 초안',
        conceptSummary: '본편 정사와 분리된 분기 시나리오. 여기를 수정해도 본편은 바뀌지 않습니다.',
        sections: [
          { title: '분기점', content: '' },
          { title: '달라진 인물 반응과 전개', content: '' },
        ],
      },
    },
  },
  {
    id: 'au_paro',
    defaultCanonKind: 'au',
    title: {
      en: 'AU / Parody (Paro)',
      'zh-TW': 'AU ／ 架空 Paro 設定',
      ja: 'AU・パロディ設定',
      ko: 'AU / 패러디(파로) 설정',
    },
    description: {
      en: 'Reimagine familiar characters in an alternate setting or playful paro.',
      'zh-TW': '將角色放進現代、學園或奇幻架空舞台，與原著正史徹底隔離。',
      ja: '既存キャラクターを別の舞台・パロディ設定で自由に描き、原作設定とは隔離します。',
      ko: '캐릭터를 다른 배경이나 파로 설정에 배치하며 본편 설정과 완전히 분리합니다.',
    },
    scaffold: {
      en: {
        conceptTitle: 'AU / Paro Concept',
        conceptSummary: 'Alternate universe adaptation keeping canon characters safe and unchanged elsewhere.',
        sections: [
          { title: 'AU World Rules & Roles', content: '' },
          { title: 'Kept Traits vs Adapted Elements', content: '' },
        ],
      },
      'zh-TW': {
        conceptTitle: 'AU ／ Paro 創作構想',
        conceptSummary: '獨立的架空宇宙設定，可安心改造角色職業與關係而不影響原設定。',
        sections: [
          { title: '架空舞台與角色身分', content: '' },
          { title: '保留原作氣質與改編處', content: '' },
        ],
      },
      ja: {
        conceptTitle: 'AU・パロディ構想',
        conceptSummary: '元の正史を変えずに役割や舞台を置き換える独立プロジェクトです。',
        sections: [
          { title: 'AUの舞台と配役', content: '' },
          { title: '残した気質と改変ポイント', content: '' },
        ],
      },
      ko: {
        conceptTitle: 'AU / 파로 구상',
        conceptSummary: '원본 정사를 건드리지 않고 역할과 배경을 재해석하는 독립 프로젝트입니다.',
        sections: [
          { title: 'AU 배경과 역할', content: '' },
          { title: '유지한 성격과 각색 요소', content: '' },
        ],
      },
    },
  },
  {
    id: 'branching_story',
    defaultCanonKind: 'branching_story',
    title: {
      en: 'Branching Story',
      'zh-TW': '分支劇情專案',
      ja: '分岐ストーリー',
      ko: '분기 스토리 프로젝트',
    },
    description: {
      en: 'Track multiple choices, route forks, and parallel endings cleanly.',
      'zh-TW': '整理多路線選擇、分歧條件與不同結局走向。',
      ja: '選択肢ごとのルート分岐と異なる結末を整理します。',
      ko: '선택지별 루트 분기와 여러 결말 방향을 깔끔하게 정리합니다.',
    },
    scaffold: {
      en: {
        conceptTitle: 'Branching Story Map',
        conceptSummary: 'Routes, key decision forks, and divergent scenes.',
        sections: [
          { title: 'Route A Direction', content: '' },
          { title: 'Route B Direction', content: '' },
        ],
      },
      'zh-TW': {
        conceptTitle: '分支劇情整理',
        conceptSummary: '記錄各條路線的關鍵選擇點與分歧後的場景發展。',
        sections: [
          { title: '路線 A 走向', content: '' },
          { title: '路線 B 走向', content: '' },
        ],
      },
      ja: {
        conceptTitle: '分岐ストーリーマップ',
        conceptSummary: 'ルートの分岐条件と各展開のメモを管理します。',
        sections: [
          { title: 'ルートAの展開', content: '' },
          { title: 'ルートBの展開', content: '' },
        ],
      },
      ko: {
        conceptTitle: '분기 스토리 맵',
        conceptSummary: '주요 선택 분기와 루트별 장면 전개를 관리합니다.',
        sections: [
          { title: '루트 A 방향', content: '' },
          { title: '루트 B 방향', content: '' },
        ],
      },
    },
  },
  {
    id: 'collab_oc',
    defaultCanonKind: 'collab_oc',
    title: {
      en: 'Collaborative OC Project',
      'zh-TW': '原創角色企劃（OC 合企）',
      ja: '創作OC企画プロジェクト',
      ko: '합작 OC 프로젝트',
    },
    description: {
      en: 'Organize OC profiles, shared setting boundaries, and interaction prompts.',
      'zh-TW': '整理原創角色企劃的共通世界觀界線、角色卡與互動交流空間。',
      ja: '創作企画での共通ルール、OCプロフィール、交流メモをまとめます。',
      ko: '합작 OC 프로필, 공동 세계관 경계, 교류 메모를 정리합니다.',
    },
    scaffold: {
      en: {
        conceptTitle: 'Collaborative OC Project',
        conceptSummary: 'Shared world boundaries, OC introductions, and open interaction ideas.',
        sections: [
          { title: 'Project Premise & Shared Rules', content: '' },
          { title: 'Interaction Hooks & Attribution Notes', content: '' },
        ],
      },
      'zh-TW': {
        conceptTitle: '原創角色企劃（OC 合企）',
        conceptSummary: '整理共通背景規則、自家 OC 設定，以及可開放互動的線索與標註。',
        sections: [
          { title: '企劃前提與共通規則', content: '' },
          { title: '交流契機與來源標註', content: '' },
        ],
      },
      ja: {
        conceptTitle: '創作OC企画プロジェクト',
        conceptSummary: '企画の共通ルール、自創作キャラ、交流フックを整理します。',
        sections: [
          { title: '企画前提と共通ルール', content: '' },
          { title: '交流フック・クレジットメモ', content: '' },
        ],
      },
      ko: {
        conceptTitle: '합작 OC 프로젝트',
        conceptSummary: '공동 세계관 규칙, 자캐 설정, 교류 훅과 출처 메모를 정리합니다.',
        sections: [
          { title: '프로젝트 전제 및 공동 규칙', content: '' },
          { title: '교류 포인트 및 출처 표기', content: '' },
        ],
      },
    },
  },
  {
    id: 'standalone_story',
    defaultCanonKind: 'standalone',
    title: {
      en: 'Standalone Story',
      'zh-TW': '獨立短篇 ／ 單篇故事',
      ja: '独立ストーリー・短編',
      ko: '독립 스토리 / 단편',
    },
    description: {
      en: 'Self-contained narrative idea with zero reliance on outside series.',
      'zh-TW': '自成一格的單篇故事或獨立短篇構想，不依附其他系列設定。',
      ja: '他シリーズに依存しない完結型の短編・独立ストーリー用構成です。',
      ko: '다른 시리즈에 의존하지 않는 완결형 단편 및 독립 스토리용 구조입니다.',
    },
    scaffold: {
      en: {
        conceptTitle: 'Standalone Story Concept',
        conceptSummary: 'Self-contained sketch with beginning mood, turning point, and ending resonance.',
        sections: [
          { title: 'Mood & Ending Note', content: '' },
        ],
      },
      'zh-TW': {
        conceptTitle: '獨立短篇故事構想',
        conceptSummary: '自成一格的單篇故事草圖，記錄開場氛圍、轉折與餘韻。',
        sections: [
          { title: '基調與結尾餘韻', content: '' },
        ],
      },
      ja: {
        conceptTitle: '独立短編ストーリー構想',
        conceptSummary: '単体で完結する物語の導入、転換点、余韻をまとめます。',
        sections: [
          { title: 'トーンと結末の余韻', content: '' },
        ],
      },
      ko: {
        conceptTitle: '독립 단편 구상',
        conceptSummary: '단독으로 완결되는 이야기의 도입 분위기, 전환점, 결말 여운을 정리합니다.',
        sections: [
          { title: '분위기와 결말 여운', content: '' },
        ],
      },
    },
  },
];

function resolveLang(language: AppLanguage): 'en' | 'zh-TW' | 'ja' | 'ko' {
  if (language === 'en') return 'en';
  if (language === 'ja') return 'ja';
  if (language === 'ko') return 'ko';
  return 'zh-TW';
}

export function createPreviewFromTemplate(params: {
  templateId: PreviewTemplateKind;
  language: AppLanguage;
  titleOverride?: string;
  canonKindOverride?: PreviewCanonKind;
}): CreativePreviewData {
  const { templateId, language, titleOverride, canonKindOverride } = params;
  const lang = resolveLang(language);
  const def =
    PREVIEW_TEMPLATES.find((t) => t.id === templateId) ?? PREVIEW_TEMPLATES[0];
  const sc = def.scaffold[lang];
  const now = Date.now();
  const baseId = `preview_${now}_${Math.random().toString(36).slice(2, 6)}`;

  return {
    id: baseId,
    conceptTitle: titleOverride?.trim() || sc.conceptTitle,
    conceptSummary: sc.conceptSummary,
    fragments: [],
    establishedItems: (sc.established ?? []).map((txt, idx) => ({
      id: `${baseId}_est_${idx}`,
      text: txt,
      origin: 'user',
      relationKind: 'independent',
    })),
    undecidedItems: (sc.undecided ?? []).map((txt, idx) => ({
      id: `${baseId}_und_${idx}`,
      text: txt,
      origin: 'user',
      relationKind: 'independent',
    })),
    openQuestions: (sc.questions ?? []).map((txt, idx) => ({
      id: `${baseId}_q_${idx}`,
      text: txt,
      origin: 'user',
      relationKind: 'independent',
    })),
    linkedCanvasItemIds: [],
    updatedAt: now,
    createdAt: now,
    origin: 'user',
    templateKind: def.id,
    canonKind: canonKindOverride ?? def.defaultCanonKind,
    customSections: sc.sections.map((sec, idx) => ({
      id: `${baseId}_sec_${idx}`,
      title: sec.title,
      content: sec.content,
    })),
  };
}
