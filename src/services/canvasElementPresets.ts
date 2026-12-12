import {
  AppLanguage,
  CanvasElementPresetKind,
  CreativeCanvasElement,
} from '../types/models';

export type CreativeCanvasPresetKind = CanvasElementPresetKind;

export interface CanvasPresetDescriptor {
  kind: CreativeCanvasPresetKind;
  title: string;
  defaultText: string;
  backgroundColor: string;
  borderColor: string;
  textColor: string;
  width: number;
  height: number;
  elementKind: 'sticky_note' | 'text_box';
}

const PRESET_CONTENT: Record<
  'en' | 'zh-TW' | 'ja' | 'ko',
  Record<CreativeCanvasPresetKind, { title: string; text: string }>
> = {
  en: {
    character_dialogue_memo: {
      title: 'Character Dialogue Memo',
      text: 'Speaker: \nTone / Subtext: \nLine: ""\nWhy they say this now: ',
    },
    scenario_memo: {
      title: 'Scenario Memo',
      text: 'Scene / Moment: \nAtmosphere & Sensory Notes: \nTurning Point: ',
    },
    character_interaction_notes: {
      title: 'Character Interaction Notes',
      text: 'Characters: A ↔ B\nDynamic / Tension: \nUnspoken detail: ',
    },
    character_card: {
      title: 'Character Card',
      text: 'Name / Working Alias: \nCore Impression: \nKey Habit or Motif: \nOpen Questions: ',
    },
    story_branch: {
      title: 'Story Branch',
      text: 'Branch / IF Premise: \nWhat diverges here: \nPossible Consequence: ',
    },
    reference_card: {
      title: 'Reference Card',
      text: 'Source / Visual Inspiration: \nWhat to keep: \nUsage / Rights Note: ',
    },
    general_note: {
      title: 'General Note',
      text: 'Rough creative spark or reminder...',
    },
  },
  'zh-TW': {
    character_dialogue_memo: {
      title: '角色對白備忘',
      text: '說話者：\n語氣／潛台詞：\n台詞：「」\n此刻說出這句話的原因：',
    },
    scenario_memo: {
      title: '情境備忘',
      text: '場景／時刻：\n氛圍與感官細節：\n關鍵轉折：',
    },
    character_interaction_notes: {
      title: '角色互動筆記',
      text: '關係角色：A ↔ B\n互動張力／距離感：\n未說出口的細節：',
    },
    character_card: {
      title: '角色卡',
      text: '名稱／暫稱：\n核心印象：\n代表性習慣或物件：\n尚未決定的部分：',
    },
    story_branch: {
      title: '故事分支',
      text: '分支／IF 假設：\n從哪裡開始分歧：\n可能的後續發展：',
    },
    reference_card: {
      title: '參考卡片',
      text: '參考來源／畫面靈感：\n想保留的元素：\n授權／來源備註：',
    },
    general_note: {
      title: '自由筆記',
      text: '隨手記下的靈感或提醒⋯',
    },
  },
  ja: {
    character_dialogue_memo: {
      title: 'セリフ・会話メモ',
      text: '話者：\n口調・含み：\nセリフ：「」\nこの場面で言う理由：',
    },
    scenario_memo: {
      title: 'シチュエーションメモ',
      text: '場面・瞬間：\n空気感・五感メモ：\n転換点：',
    },
    character_interaction_notes: {
      title: 'キャラクター関係メモ',
      text: '登場人物：A ↔ B\n距離感・関係性：\n言葉にしない細部：',
    },
    character_card: {
      title: 'キャラクターカード',
      text: '名前（仮）：\n第一印象：\n象徴的な癖・持ち物：\n未定の要素：',
    },
    story_branch: {
      title: '物語分岐カード',
      text: '分岐・IF前提：\nどこで分岐するか：\n予想される展開：',
    },
    reference_card: {
      title: 'リファレンスカード',
      text: '参照元・イメージ：\n取り入れたい要素：\n出典・権利メモ：',
    },
    general_note: {
      title: '自由メモ',
      text: '思いついた断片や覚書…',
    },
  },
  ko: {
    character_dialogue_memo: {
      title: '캐릭터 대사 메모',
      text: '화자: \n어조 / 속뜻: \n대사: ""\n지금 이 말을 꺼내는 이유: ',
    },
    scenario_memo: {
      title: '시나리오 메모',
      text: '장면 / 순간: \n분위기 및 감각 메모: \n전환점: ',
    },
    character_interaction_notes: {
      title: '캐릭터 상호작용 노트',
      text: '인물: A ↔ B\n관계 및 긴장감: \n말하지 않은 디테일: ',
    },
    character_card: {
      title: '캐릭터 카드',
      text: '이름 / 가칭: \n핵심 인상: \n대표 습관 또는 소품: \n미정 사항: ',
    },
    story_branch: {
      title: '스토리 분기',
      text: '분기 / IF 설정: \n어디서 갈라지는가: \n가능한 결과: ',
    },
    reference_card: {
      title: '레퍼런스 카드',
      text: '출처 / 시각 영감: \n가져오고 싶은 점: \n권리 및 출처 메모: ',
    },
    general_note: {
      title: '일반 메모',
      text: '떠오른 영감이나 기록...',
    },
  },
};

const PRESET_STYLES: Record<
  CreativeCanvasPresetKind,
  {
    backgroundColor: string;
    borderColor: string;
    textColor: string;
    width: number;
    height: number;
    elementKind: 'sticky_note' | 'text_box';
  }
> = {
  character_dialogue_memo: {
    backgroundColor: '#FAF0CA',
    borderColor: '#C5AE6A',
    textColor: '#1E1F1C',
    width: 260,
    height: 180,
    elementKind: 'sticky_note',
  },
  scenario_memo: {
    backgroundColor: '#E5ECF0',
    borderColor: '#7B9AA8',
    textColor: '#1E1F1C',
    width: 270,
    height: 175,
    elementKind: 'sticky_note',
  },
  character_interaction_notes: {
    backgroundColor: '#F3E3DE',
    borderColor: '#B8877B',
    textColor: '#1E1F1C',
    width: 265,
    height: 175,
    elementKind: 'sticky_note',
  },
  character_card: {
    backgroundColor: '#F4F1EA',
    borderColor: '#8B7F66',
    textColor: '#1E1F1C',
    width: 270,
    height: 205,
    elementKind: 'text_box',
  },
  story_branch: {
    backgroundColor: '#E3ECE6',
    borderColor: '#2F5E4E',
    textColor: '#1E1F1C',
    width: 265,
    height: 185,
    elementKind: 'sticky_note',
  },
  reference_card: {
    backgroundColor: '#EAE7F2',
    borderColor: '#7E72A4',
    textColor: '#1E1F1C',
    width: 260,
    height: 175,
    elementKind: 'text_box',
  },
  general_note: {
    backgroundColor: '#FFF8D6',
    borderColor: '#C9B467',
    textColor: '#1E1F1C',
    width: 235,
    height: 160,
    elementKind: 'sticky_note',
  },
};

export const ALL_CANVAS_PRESET_KINDS: CreativeCanvasPresetKind[] = [
  'character_dialogue_memo',
  'scenario_memo',
  'character_interaction_notes',
  'character_card',
  'story_branch',
  'reference_card',
  'general_note',
];

function resolveLang(language: AppLanguage): 'en' | 'zh-TW' | 'ja' | 'ko' {
  if (language === 'en') return 'en';
  if (language === 'ja') return 'ja';
  if (language === 'ko') return 'ko';
  return 'zh-TW';
}

export function getCanvasPresetDescriptors(
  language: AppLanguage
): CanvasPresetDescriptor[] {
  const pack = PRESET_CONTENT[resolveLang(language)];
  return ALL_CANVAS_PRESET_KINDS.map((kind) => ({
    kind,
    title: pack[kind].title,
    defaultText: pack[kind].text,
    ...PRESET_STYLES[kind],
  }));
}

export function createCanvasPresetElement(params: {
  kind: CreativeCanvasPresetKind;
  language: AppLanguage;
  x: number;
  y: number;
  zIndex: number;
}): CreativeCanvasElement {
  const { kind, language, x, y, zIndex } = params;
  const pack = PRESET_CONTENT[resolveLang(language)][kind];
  const st = PRESET_STYLES[kind];
  const now = Date.now();
  return {
    id: `cc_el_${now}_${Math.random().toString(36).slice(2, 6)}`,
    kind: st.elementKind,
    title: pack.title,
    text: pack.text,
    x,
    y,
    width: st.width,
    height: st.height,
    rotation: 0,
    zIndex,
    fontSize: 13.5,
    textColor: st.textColor,
    backgroundColor: st.backgroundColor,
    borderColor: st.borderColor,
    strokeWidth: 1.5,
    textAlign: 'left',
    createdAt: now,
    updatedAt: now,
  };
}
