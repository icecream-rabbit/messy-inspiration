import {
  ArchiveRecord,
  CanvasItem,
  ChatThread,
  CreativePreviewData,
} from '../types/models';

function svgStringToImageBlob(svgMarkup: string): Blob {
  return new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
}

const HARBOR_MOODBOARD_SVG = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 440" width="640" height="440">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#D5DDD8"/>
      <stop offset="55%" stop-color="#E8E4DA"/>
      <stop offset="100%" stop-color="#F2EDE2"/>
    </linearGradient>
    <linearGradient id="sea" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#7F918A"/>
      <stop offset="100%" stop-color="#4B5D57"/>
    </linearGradient>
  </defs>
  <rect width="640" height="440" fill="url(#sky)"/>
  <circle cx="485" cy="128" r="44" fill="#F8F1DE" opacity="0.88"/>
  <path d="M0 245 Q130 198 270 225 T540 205 L640 220 L640 290 L0 290 Z" fill="#9AA59F" opacity="0.55"/>
  <path d="M0 265 Q160 232 320 258 T640 248 L640 310 L0 310 Z" fill="#6D7C76" opacity="0.65"/>
  <rect x="74" y="182" width="46" height="96" rx="2" fill="#464E4A"/>
  <rect x="85" y="156" width="24" height="32" rx="12" fill="#545D58"/>
  <circle cx="97" cy="172" r="5" fill="#E8B968"/>
  <rect x="134" y="212" width="72" height="68" fill="#5A635E"/>
  <rect x="218" y="226" width="54" height="54" fill="#4B534F"/>
  <rect x="0" y="280" width="640" height="160" fill="url(#sea)"/>
  <path d="M97 285 L97 380" stroke="#E8B968" stroke-width="4" stroke-dasharray="6 8" opacity="0.55"/>
  <path d="M240 328 Q320 320 410 330" stroke="#DCE2DE" stroke-width="2" fill="none" opacity="0.5"/>
  <path d="M120 356 Q240 348 350 358" stroke="#DCE2DE" stroke-width="1.5" fill="none" opacity="0.38"/>
  <rect x="24" y="24" width="180" height="32" rx="4" fill="#FFFFFF" opacity="0.72"/>
  <text x="36" y="45" font-family="sans-serif" font-size="13" fill="#2B302D">參考氛圍：霧氣停泊港與舊燈塔</text>
</svg>`.trim();

const CHARACTER_SILHOUETTE_SVG = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 560" width="480" height="560">
  <rect width="480" height="560" fill="#ECE7DC"/>
  <rect x="24" y="24" width="432" height="512" fill="none" stroke="#C8C0B0" stroke-width="1.5"/>
  <circle cx="240" cy="182" r="52" fill="#353B38"/>
  <path d="M148 440 C152 310 185 246 240 246 C295 246 328 310 332 440 Z" fill="#353B38"/>
  <path d="M174 266 L128 386 L176 392 Z" fill="#525B56"/>
  <circle cx="316" cy="316" r="22" fill="none" stroke="#B68A45" stroke-width="2.5"/>
  <circle cx="316" cy="316" r="8" fill="#E5B96B"/>
  <line x1="316" y1="286" x2="316" y2="346" stroke="#B68A45" stroke-width="1.5"/>
  <line x1="286" y1="316" x2="346" y2="316" stroke="#B68A45" stroke-width="1.5"/>
  <text x="44" y="496" font-family="sans-serif" font-size="14" fill="#46443F">角色剪影草圖：攜帶壞掉星盤的夜巡人</text>
</svg>`.trim();

export function createDemoCanvasItems(): CanvasItem[] {
  const now = Date.now();
  const sampleDocText =
    '【未分類世界觀片段】\n' +
    '1. 潮汐鐘樓每天只響兩次，時間並非由太陽決定，而是依賴港灣內側的氣壓變化。\n' +
    '2. 城裡的人習慣把已經忘記寄給誰的信封折成小船，放進下水道或水門。\n' +
    '3. 還沒想清楚：這座城市底下是不是其實還沉著另一座更古老的修道院？';

  return [
    {
      id: 'canvas_demo_note_1',
      type: 'note',
      title: '剛閃過的畫面',
      content:
        '一個總是把懷錶調慢十七分鐘的修錶師。不是為了懷念誰，而是因為十七分鐘剛好夠他決定要不要說真話。',
      tone: 'sand',
      x: 56,
      y: 52,
      width: 260,
      height: 196,
      zIndex: 1,
      createdAt: now - 3600000 * 18,
      updatedAt: now - 3600000 * 6,
    },
    {
      id: 'canvas_demo_image_1',
      type: 'image',
      title: '停泊港霧氣參考圖',
      content: '傍晚起霧時的港口顏色與燈塔光柱氛圍，先留著當作第一幕色調參考。',
      fileName: 'harbor_fog_reference.svg',
      mimeType: 'image/svg+xml',
      blob: svgStringToImageBlob(HARBOR_MOODBOARD_SVG),
      tone: 'paper',
      x: 356,
      y: 44,
      width: 320,
      height: 270,
      zIndex: 2,
      createdAt: now - 3600000 * 16,
      updatedAt: now - 3600000 * 5,
    },
    {
      id: 'canvas_demo_long_1',
      type: 'long_note',
      title: '灰港鎮（暫名）不成文的生活習慣',
      content:
        '這裡的雨季長達八個月，所以屋簷都造得特別深。\n\n' +
        '居民之間有個不成文的默契：在霧濃到看不見對街路燈的日子裡，不問彼此昨天去了哪裡。\n\n' +
        '尚未決定的事：\n' +
        '• 鎮上的霧到底只是自然氣候，還是某種被封存記憶的副產物？\n' +
        '• 主角是本來就住在這裡，還是坐錯最後一班渡輪才被留下來的人？',
      tone: 'sage',
      x: 60,
      y: 280,
      width: 308,
      height: 290,
      zIndex: 3,
      createdAt: now - 3600000 * 14,
      updatedAt: now - 3600000 * 2,
    },
    {
      id: 'canvas_demo_image_2',
      type: 'image',
      title: '角色剪影：提星盤的人',
      content: '還沒命名，暫時覺得他/她不太善於解釋自己的動機，只會在關鍵時刻把壞掉的星盤遞出去。',
      fileName: 'character_silhouette_sketch.svg',
      mimeType: 'image/svg+xml',
      blob: svgStringToImageBlob(CHARACTER_SILHOUETTE_SVG),
      tone: 'paper',
      x: 710,
      y: 52,
      width: 245,
      height: 310,
      zIndex: 4,
      createdAt: now - 3600000 * 12,
      updatedAt: now - 3600000 * 3,
    },
    {
      id: 'canvas_demo_note_2',
      type: 'note',
      title: '聽完一首大提琴曲的筆記',
      content:
        '曲子中段突然停頓了兩秒，像有人在門外猶豫要不要敲門。這段空白很適合當成兩位角色久別重逢時的第一場戲。',
      tone: 'mist',
      x: 404,
      y: 344,
      width: 268,
      height: 184,
      zIndex: 5,
      createdAt: now - 3600000 * 10,
      updatedAt: now - 3600000 * 4,
    },
    {
      id: 'canvas_demo_doc_1',
      type: 'document',
      title: '世界觀零散備忘.txt',
      content: '從舊草稿本抄過來的三條片段',
      fileName: 'worldbuilding_fragments.txt',
      mimeType: 'text/plain',
      fileSize: sampleDocText.length,
      textPreview: sampleDocText,
      blob: new Blob([sampleDocText], { type: 'text/plain;charset=utf-8' }),
      tone: 'paper',
      x: 706,
      y: 390,
      width: 268,
      height: 188,
      zIndex: 6,
      createdAt: now - 3600000 * 8,
      updatedAt: now - 3600000,
    },
    {
      id: 'canvas_demo_url_1',
      type: 'url',
      title: '古典航海儀器圖鑑參考',
      content: '整理星盤與黃銅齒輪造型細節時想參考的博物館線上典藏頁。',
      url: 'https://www.rmg.co.uk/collections',
      tone: 'clay',
      x: 64,
      y: 598,
      width: 288,
      height: 148,
      zIndex: 7,
      createdAt: now - 3600000 * 6,
      updatedAt: now - 1800000,
    },
  ];
}

export function createDemoChatThreads(): ChatThread[] {
  const now = Date.now();
  return [
    {
      id: 'thread_demo_1',
      title: '關於「慢十七分鐘的修錶師」',
      createdAt: now - 3600000 * 3,
      updatedAt: now - 1200000,
      isArchived: false,
      messages: [
        {
          id: 'msg_1',
          role: 'user',
          content:
            '我目前只有一個很模糊的想法：有個住在霧港鎮的修錶師，他自己的懷錶永遠慢十七分鐘，但我想不到這件事背後的真正理由。',
          createdAt: now - 3600000 * 3,
        },
        {
          id: 'msg_2',
          role: 'assistant',
          isSimulated: true,
          responseMode: 'mock',
          modelLabel: '模擬模式（本地創作夥伴）',
          content:
            '這個時間差本身就已經帶有故事張力了，先不用急著給出「悲情又合理的官方解答」。\n\n我們可以反過來想：如果這十七分鐘不是「過去留下的傷痕」，而是一種「日常的逃避機制」呢？比方說，港口每天最後一班鳴笛響起後十七分鐘，渡輪才會真正離岸——只要他的錶還沒走到那個刻度，他就能假裝自己今天還有機會離開。\n\n或者你更喜歡這十七分鐘與「鎮上某個不能說的約定」有關？\n\n（模擬模式回覆：此回應由本地原型邏輯產生，尚未連接真實人工智慧服務。）',
          createdAt: now - 3600000 * 2.9,
        },
      ],
    },
    {
      id: 'thread_demo_2',
      title: '灰港鎮的氣候與氣味聯想',
      createdAt: now - 86400000,
      updatedAt: now - 82800000,
      isArchived: false,
      messages: [
        {
          id: 'msg_2_1',
          role: 'user',
          content: '想讓這個海港小鎮給人一點潮濕、舊木頭與暖黃燈光的反差感，但又不要變成太典型的蒸氣龐克。',
          createdAt: now - 86400000,
        },
        {
          id: 'msg_2_2',
          role: 'assistant',
          isSimulated: true,
          responseMode: 'mock',
          modelLabel: '模擬模式（本地創作夥伴）',
          content:
            '要避開太重的蒸氣龐克感，可以把視覺重心從「巨大機械與齒輪」移回「被海鹽侵蝕的生活物件」——例如門把上的銅綠、被霧氣弄皺的信紙、或是用油紙包好的乾草藥。\n\n這樣一來，整個空間會更安靜、更貼近人的呼吸節奏，而不只是展示世界觀設備。\n\n（模擬模式回覆：此回應由本地原型邏輯產生，尚未連接真實人工智慧服務。）',
          createdAt: now - 82800000,
        },
      ],
    },
  ];
}

export function createDemoArchiveRecords(): ArchiveRecord[] {
  const now = Date.now();
  return [
    {
      id: 'archive_demo_1',
      schemaVersion: 2,
      title: '海港小鎮的季節感與沉默規則（外部導入示範）',
      createdAt: now - 86400000 * 5,
      updatedAt: now - 86400000 * 5,
      importedAt: now - 86400000 * 4,
      sourcePlatform: 'claude',
      originalFormat: 'json',
      isStarred: true,
      isArchived: false,
      providerMeta: {
        category: 'commercial_api',
        providerName: 'Claude（外部平台匯入示範）',
        modelLabel: 'External Transcript Import',
      },
      readPermissions: {
        conn_local_slot: true,
      },
      buddyAccess: {
        allowWholeConversation: true,
        messagePermissions: {},
      },
      userNotes: '這段外部對話幫我抓到「不問彼此昨天去了哪裡」的社區氣氛，完整保留原始紀錄供日後查閱。',
      rawMessages: [
        {
          id: 'arch_1_m1',
          role: 'user',
          speakerName: '使用者',
          timestamp: now - 86400000 * 5,
          content: '我想寫一個常年起霧的海邊小鎮，但不想寫成恐怖懸疑，比較想寫人與人之間保持距離卻又互相照應的感覺。',
        },
        {
          id: 'arch_1_m2',
          role: 'assistant',
          speakerName: 'Claude',
          timestamp: now - 86400000 * 5 + 60000,
          content:
            '那種「隔著霧知道有人在，卻不越界打擾」的距離感非常迷人。你可以試著設計一個生活細節：比方說每戶人家門前都會掛一盞低瓦數的黃銅提燈，不是為了防賊，只是為了讓夜裡散步的人知道這裡還有人醒著。',
        },
        {
          id: 'arch_1_m3',
          role: 'user',
          speakerName: '使用者',
          timestamp: now - 86400000 * 5 + 180000,
          content: '對！而且當霧太濃的時候，大家會默契地不去打聽對方昨晚為什麼沒亮燈。',
        },
      ],
    },
    {
      id: 'archive_demo_2',
      schemaVersion: 2,
      title: '原創角色雛形：拿著壞掉星盤的旅人（外部導入示範）',
      createdAt: now - 86400000 * 2,
      updatedAt: now - 86400000 * 2,
      importedAt: now - 86400000 * 2,
      sourcePlatform: 'chatgpt',
      originalFormat: 'json',
      isStarred: false,
      isArchived: false,
      providerMeta: {
        category: 'commercial_api',
        providerName: 'ChatGPT（外部平台匯入示範）',
        modelLabel: 'ChatGPT Export',
      },
      readPermissions: {},
      buddyAccess: {
        allowWholeConversation: false,
        messagePermissions: {
          arch_2_m2: true,
        },
      },
      userNotes: '僅授權第二則 AI 回應給夥伴參考，原始提問保留不公開。',
      rawMessages: [
        {
          id: 'arch_2_m1',
          role: 'user',
          speakerName: '使用者',
          timestamp: now - 86400000 * 2,
          content: '如果一個旅人隨身帶著根本不能指路的壞掉星盤，他為什麼還一直收著？',
        },
        {
          id: 'arch_2_m2',
          role: 'assistant',
          speakerName: 'ChatGPT',
          timestamp: now - 86400000 * 2 + 45000,
          content:
            '也許那不是「用來找路」的儀器，而是某個特定夜晚天象的靜止切片——它壞掉的那一刻，剛好把某個地方的星空永遠鎖在刻度上了。',
        },
      ],
    },
    {
      id: 'archive_demo_3',
      schemaVersion: 2,
      title: '第一幕開場：大提琴停頓的兩秒鐘（外部導入示範）',
      createdAt: now - 3600000 * 14,
      updatedAt: now - 3600000 * 14,
      importedAt: now - 3600000 * 12,
      sourcePlatform: 'gemini',
      originalFormat: 'txt',
      isStarred: true,
      isArchived: false,
      providerMeta: {
        category: 'commercial_api',
        providerName: 'Gemini（外部平台匯入示範）',
        modelLabel: 'TXT Transcript Import',
      },
      readPermissions: {},
      buddyAccess: {
        allowWholeConversation: false,
        messagePermissions: {},
      },
      rawMessages: [
        {
          id: 'arch_3_m1',
          role: 'user',
          speakerName: '使用者',
          timestamp: now - 3600000 * 14,
          content: '剛聽了一首大提琴曲，中間突然安靜了兩秒。我在想故事第一幕能不能從這種安靜開始，而不是從對話或事件開始。',
        },
        {
          id: 'arch_3_m2',
          role: 'assistant',
          speakerName: 'Gemini',
          timestamp: now - 3600000 * 14 + 50000,
          content:
            '可以讓讀者先聽到「鐘樓原本應該響起卻沒響的那一秒」，或是水壺滾了卻沒人伸手去關火的那兩秒。當所有背景聲音同時退後時，角色微小的動作就會自然浮出來。',
        },
      ],
    },
  ];
}

export function createDemoCreativePreview(): CreativePreviewData {
  return {
    id: 'preview_main',
    conceptTitle: '灰港與慢了十七分鐘的時刻（構想草圖）',
    conceptSummary:
      '一個發生在常年被濃霧與海風包圍的港口小鎮的故事構想。重點不在宏大的冒險或複雜的奇幻制度，而是幾個帶著各自未完成過往的人，在模糊、未經整理的時間縫隙裡彼此擦肩與停留。',
    fragments: [
      {
        id: 'frag_1',
        kind: 'character',
        name: '修錶師（尚未命名）',
        summary: '習慣把自己的懷錶調慢十七分鐘。外表平靜、說話簡短，店裡總有舊木頭與機油的味道。',
      },
      {
        id: 'frag_2',
        kind: 'character',
        name: '提星盤的旅人',
        summary: '帶著一只不再轉動的黃銅星盤走進灰港鎮。性格尚待摸索，目前只有剪影與隨身物件的意象。',
      },
      {
        id: 'frag_3',
        kind: 'world',
        name: '灰港鎮（暫名）',
        summary: '一年有八個月被濕霧覆蓋的港灣。屋簷很深、門前習慣點低瓦數的黃銅燈，居民尊重彼此的沉默。',
      },
    ],
    establishedItems: [
      {
        id: 'est_1',
        text: '整體色調偏向霧灰、潮濕石板與暖黃燈光的對比，不走繁複的蒸氣龐克路線。',
      },
      {
        id: 'est_2',
        text: '居民之間有「濃霧天不追問他人去向」的默契。',
      },
    ],
    undecidedItems: [
      {
        id: 'und_1',
        text: '十七分鐘的時間差究竟是為了等待某班渡輪，還是某個舊約定？',
      },
      {
        id: 'und_2',
        text: '鎮底下是否真的沉著一座舊修道院，或是這只是一個不需要被證實的流言？',
      },
      {
        id: 'und_3',
        text: '兩位主要角色過去是否曾經見過面。',
      },
    ],
    openQuestions: [
      {
        id: 'q_1',
        text: '如果這個故事的第一幕沒有任何對白，只有兩秒鐘的停頓，那會發生在什麼聲音之後？',
      },
      {
        id: 'q_2',
        text: '星盤最後一次轉動時，指向的是哪一個季節的夜晚？',
      },
    ],
    linkedCanvasItemIds: ['canvas_demo_image_1', 'canvas_demo_image_2', 'canvas_demo_long_1'],
    updatedAt: Date.now() - 3600000,
  };
}
