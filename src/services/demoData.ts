import {
  AppLanguage,
  ArchiveRecord,
  CanvasItem,
  ChatThread,
  CreativeCanvasDoc,
  CreativePreviewData,
} from '../types/models';

function svgStringToImageBlob(svgMarkup: string): Blob {
  return new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
}

function buildHarborMoodboardSvg(caption: string): string {
  return `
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
  <rect x="24" y="24" width="320" height="32" rx="4" fill="#FFFFFF" opacity="0.72"/>
  <text x="36" y="45" font-family="sans-serif" font-size="13" fill="#2B302D">${caption}</text>
</svg>`.trim();
}

function buildCharacterSilhouetteSvg(caption: string): string {
  return `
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
  <text x="40" y="496" font-family="sans-serif" font-size="13" fill="#46443F">${caption}</text>
</svg>`.trim();
}

export function createDemoCanvasItems(language: AppLanguage = 'zh-TW'): CanvasItem[] {
  const now = Date.now();

  if (language === 'en') {
    const sampleDocTextEn =
      '[Unsorted Worldbuilding Fragments]\n' +
      '1. The tide bell tower rings only twice a day; time is measured not by the sun, but by barometric shifts inside the bay.\n' +
      '2. Locals fold forgotten, unaddressed letters into paper boats and release them into storm drains and sluice gates.\n' +
      '3. Still figuring out: does an older sunken abbey really lie beneath the town?';

    const harborSvgEn = buildHarborMoodboardSvg(
      'Mood Ref: Foggy Mooring Harbor &amp; Old Lighthouse'
    );
    const sketchSvgEn = buildCharacterSilhouetteSvg(
      'Character Sketch: Night Watchman with a Broken Astrolabe'
    );

    return [
      {
        id: 'canvas_demo_note_1',
        type: 'note',
        origin: 'demo',
        title: 'A Fleeting Image',
        content:
          'A watchmaker who always sets his pocket watch seventeen minutes slow. Not out of nostalgia for anyone—just because seventeen minutes is long enough to decide whether to tell the truth.',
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
        origin: 'demo',
        title: 'Mooring Harbor Fog Reference',
        content:
          'Dusk fog palette over the harbor and the lighthouse beam—keeping this as a color reference for Act One.',
        fileName: 'harbor_fog_reference.svg',
        mimeType: 'image/svg+xml',
        blob: svgStringToImageBlob(harborSvgEn),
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
        origin: 'demo',
        title: 'Unspoken Habits of Ashharbor (Working Name)',
        content:
          'The rainy season lasts eight months here, so the eaves are built unusually deep.\n\n' +
          'Residents share an unspoken rule: on days when the fog is too thick to see the streetlamps across the road, nobody asks where you went yesterday.\n\n' +
          'Still undecided:\n' +
          '• Is the town’s fog merely coastal weather, or a byproduct of sealed-away memories?\n' +
          '• Has the protagonist always lived here, or did they end up stranded after boarding the wrong last ferry?',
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
        origin: 'demo',
        title: 'Character Silhouette: Keeper of the Astrolabe',
        content:
          'Unnamed so far. They rarely explain their motives—they just hand over the broken astrolabe when the moment matters.',
        fileName: 'character_silhouette_sketch.svg',
        mimeType: 'image/svg+xml',
        blob: svgStringToImageBlob(sketchSvgEn),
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
        origin: 'demo',
        title: 'Note After a Cello Piece',
        content:
          'Halfway through, the music pauses abruptly for two seconds—like someone hesitating outside a door before knocking. That silence feels right for the first scene when two characters reunite after years apart.',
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
        origin: 'demo',
        title: 'worldbuilding_fragments.txt',
        content: 'Three fragments copied over from an old notebook',
        fileName: 'worldbuilding_fragments.txt',
        mimeType: 'text/plain',
        fileSize: sampleDocTextEn.length,
        textPreview: sampleDocTextEn,
        blob: new Blob([sampleDocTextEn], { type: 'text/plain;charset=utf-8' }),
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
        origin: 'demo',
        title: 'Antique Maritime Instruments Reference',
        content: 'Online museum collection for brass astrolabe and gear details.',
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

  const sampleDocText =
    '【未分類世界觀片段】\n' +
    '1. 潮汐鐘樓每天只響兩次，時間並非由太陽決定，而是依賴港灣內側的氣壓變化。\n' +
    '2. 城裡的人習慣把已經忘記寄給誰的信封折成小船，放進下水道或水門。\n' +
    '3. 還沒想清楚：這座城市底下是不是其實還沉著另一座更古老的修道院？';

  const harborSvgZh = buildHarborMoodboardSvg('參考氛圍：霧氣停泊港與舊燈塔');
  const sketchSvgZh = buildCharacterSilhouetteSvg(
    '角色剪影草圖：攜帶壞掉星盤的夜巡人'
  );

  return [
    {
      id: 'canvas_demo_note_1',
      type: 'note',
      origin: 'demo',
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
      origin: 'demo',
      title: '停泊港霧氣參考圖',
      content: '傍晚起霧時的港口顏色與燈塔光柱氛圍，先留著當作第一幕色調參考。',
      fileName: 'harbor_fog_reference.svg',
      mimeType: 'image/svg+xml',
      blob: svgStringToImageBlob(harborSvgZh),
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
      origin: 'demo',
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
      origin: 'demo',
      title: '角色剪影：提星盤的人',
      content: '還沒命名，暫時覺得他/她不太善於解釋自己的動機，只會在關鍵時刻把壞掉的星盤遞出去。',
      fileName: 'character_silhouette_sketch.svg',
      mimeType: 'image/svg+xml',
      blob: svgStringToImageBlob(sketchSvgZh),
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
      origin: 'demo',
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
      origin: 'demo',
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
      origin: 'demo',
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

export function createDemoChatThreads(language: AppLanguage = 'zh-TW'): ChatThread[] {
  const now = Date.now();

  if (language === 'en') {
    return [
      {
        id: 'thread_demo_1',
        origin: 'demo',
        title: 'About the Watchmaker 17 Minutes Slow',
        createdAt: now - 3600000 * 3,
        updatedAt: now - 1200000,
        isArchived: false,
        messages: [
          {
            id: 'msg_1',
            origin: 'demo',
            role: 'user',
            content:
              'I only have a vague spark right now: a watchmaker in a foggy harbor town whose own pocket watch always runs seventeen minutes slow, though I cannot figure out the real reason behind it yet.',
            createdAt: now - 3600000 * 3,
          },
          {
            id: 'msg_2',
            origin: 'demo',
            role: 'assistant',
            isSimulated: true,
            responseMode: 'mock',
            modelLabel: 'Mock Mode (Local Creative Buddy)',
            content:
              'That time offset already carries quiet narrative tension—there is no rush to invent a tragic, tidy explanation.\n\nWhat if those seventeen minutes are not a wound from the past, but an everyday coping ritual? For instance, maybe the last ferry only leaves the pier seventeen minutes after the harbor horn blows—so as long as his watch has not reached that mark, he can pretend he still has time to leave today.\n\nOr would you rather tie those seventeen minutes to an unspoken pact in town?\n\n(Mock Mode Reply: Generated locally by the prototype buddy responder — not connected to a live external AI model.)',
            createdAt: now - 3600000 * 2.9,
          },
        ],
      },
      {
        id: 'thread_demo_2',
        origin: 'demo',
        title: 'Weather & Sensory Mood of Ashharbor',
        createdAt: now - 86400000,
        updatedAt: now - 82800000,
        isArchived: false,
        messages: [
          {
            id: 'msg_2_1',
            origin: 'demo',
            role: 'user',
            content:
              'I want this coastal town to feel damp, full of weathered timber and warm amber lamps, without drifting into standard steampunk.',
            createdAt: now - 86400000,
          },
          {
            id: 'msg_2_2',
            origin: 'demo',
            role: 'assistant',
            isSimulated: true,
            responseMode: 'mock',
            modelLabel: 'Mock Mode (Local Creative Buddy)',
            content:
              'To steer clear of heavy steampunk tropes, shift focus from giant brass machinery to everyday objects worn down by sea salt—verdigris on doorknobs, stationery curled by damp fog, or dried herbs wrapped in waxed paper.\n\nThat keeps the setting quiet and human-scaled, rather than feeling like a showcase of gadgets.\n\n(Mock Mode Reply: Generated locally by the prototype buddy responder — not connected to a live external AI model.)',
            createdAt: now - 82800000,
          },
        ],
      },
    ];
  }

  return [
    {
      id: 'thread_demo_1',
      origin: 'demo',
      title: '關於「慢十七分鐘的修錶師」',
      createdAt: now - 3600000 * 3,
      updatedAt: now - 1200000,
      isArchived: false,
      messages: [
        {
          id: 'msg_1',
          origin: 'demo',
          role: 'user',
          content:
            '我目前只有一個很模糊的想法：有個住在霧港鎮的修錶師，他自己的懷錶永遠慢十七分鐘，但我想不到這件事背後的真正理由。',
          createdAt: now - 3600000 * 3,
        },
        {
          id: 'msg_2',
          origin: 'demo',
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
      origin: 'demo',
      title: '灰港鎮的氣候與氣味聯想',
      createdAt: now - 86400000,
      updatedAt: now - 82800000,
      isArchived: false,
      messages: [
        {
          id: 'msg_2_1',
          origin: 'demo',
          role: 'user',
          content:
            '想讓這個海港小鎮給人一點潮濕、舊木頭與暖黃燈光的反差感，但又不要變成太典型的蒸氣龐克。',
          createdAt: now - 86400000,
        },
        {
          id: 'msg_2_2',
          origin: 'demo',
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

export function createDemoArchiveRecords(
  language: AppLanguage = 'zh-TW'
): ArchiveRecord[] {
  const now = Date.now();

  if (language === 'en') {
    return [
      {
        id: 'archive_demo_1',
        schemaVersion: 2,
        origin: 'demo',
        title: 'Harbor Town Seasons & Unspoken Rules (Sample Import)',
        createdAt: now - 86400000 * 5,
        updatedAt: now - 86400000 * 5,
        importedAt: now - 86400000 * 4,
        sourcePlatform: 'claude',
        originalFormat: 'json',
        isStarred: true,
        isArchived: false,
        providerMeta: {
          category: 'commercial_api',
          providerName: 'Claude (Sample External Import)',
          modelLabel: 'External Transcript Import',
        },
        readPermissions: {
          conn_local_slot: true,
        },
        buddyAccess: {
          allowWholeConversation: true,
          messagePermissions: {},
        },
        userNotes:
          'This external conversation helped capture the town’s quiet distance—not asking where anyone went yesterday. Preserved intact as reference.',
        rawMessages: [
          {
            id: 'arch_1_m1',
            role: 'user',
            speakerName: 'User',
            timestamp: now - 86400000 * 5,
            content:
              'I want to write a fog-bound seaside town—not as a horror mystery, more about people keeping respectful distance while still looking out for one another.',
          },
          {
            id: 'arch_1_m2',
            role: 'assistant',
            speakerName: 'Claude',
            timestamp: now - 86400000 * 5 + 60000,
            content:
              'That feeling of "knowing someone is there through the mist without intruding" is compelling. You could anchor it in a daily habit: every household hangs a dim brass lantern by the door—not to ward off thieves, just to let late walkers know someone is still awake.',
          },
          {
            id: 'arch_1_m3',
            role: 'user',
            speakerName: 'User',
            timestamp: now - 86400000 * 5 + 180000,
            content:
              'Yes! And whenever the fog gets too thick, everyone quietly agrees not to ask why a neighbor’s lantern stayed dark the night before.',
          },
        ],
      },
      {
        id: 'archive_demo_2',
        schemaVersion: 2,
        origin: 'demo',
        title: 'Character Sketch: Traveler with a Broken Astrolabe (Sample Import)',
        createdAt: now - 86400000 * 2,
        updatedAt: now - 86400000 * 2,
        importedAt: now - 86400000 * 2,
        sourcePlatform: 'chatgpt',
        originalFormat: 'json',
        isStarred: false,
        isArchived: false,
        providerMeta: {
          category: 'commercial_api',
          providerName: 'ChatGPT (Sample External Import)',
          modelLabel: 'ChatGPT Export',
        },
        readPermissions: {},
        buddyAccess: {
          allowWholeConversation: false,
          messagePermissions: {
            arch_2_m2: true,
          },
        },
        userNotes:
          'Only the second AI reply is authorised for Buddy context; the original prompt stays private.',
        rawMessages: [
          {
            id: 'arch_2_m1',
            role: 'user',
            speakerName: 'User',
            timestamp: now - 86400000 * 2,
            content:
              'If a traveler carries a broken astrolabe that can no longer point the way, why keep it with them everywhere?',
          },
          {
            id: 'arch_2_m2',
            role: 'assistant',
            speakerName: 'ChatGPT',
            timestamp: now - 86400000 * 2 + 45000,
            content:
              'Perhaps it is not meant for navigation anymore, but as a frozen slice of a single night sky—the moment it jammed, it locked the stars above one specific place onto its dial forever.',
          },
        ],
      },
      {
        id: 'archive_demo_3',
        schemaVersion: 2,
        origin: 'demo',
        title: 'Act One Opening: Two Seconds of Silence in a Cello Piece (Sample Import)',
        createdAt: now - 3600000 * 14,
        updatedAt: now - 3600000 * 14,
        importedAt: now - 3600000 * 12,
        sourcePlatform: 'gemini',
        originalFormat: 'txt',
        isStarred: true,
        isArchived: false,
        providerMeta: {
          category: 'commercial_api',
          providerName: 'Gemini (Sample External Import)',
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
            speakerName: 'User',
            timestamp: now - 3600000 * 14,
            content:
              'I just listened to a cello piece that drops into complete silence for two seconds mid-phrase. Could Act One open with that kind of stillness instead of dialogue or action?',
          },
          {
            id: 'arch_3_m2',
            role: 'assistant',
            speakerName: 'Gemini',
            timestamp: now - 3600000 * 14 + 50000,
            content:
              'You could let the reader notice the second when the bell tower should have chimed but didn’t, or two seconds of a whistling kettle nobody reaches out to lift. When background noise drops away, the smallest gesture stands out.',
          },
        ],
      },
    ];
  }

  return [
    {
      id: 'archive_demo_1',
      schemaVersion: 2,
      origin: 'demo',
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
      origin: 'demo',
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
      origin: 'demo',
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

export function createDemoCreativePreview(
  language: AppLanguage = 'zh-TW'
): CreativePreviewData {
  if (language === 'en') {
    return {
      id: 'preview_main',
      origin: 'demo',
      conceptTitle: 'Ashharbor & the Seventeen-Minute Delay (Concept Sketch)',
      conceptSummary:
        'A story concept set in a harbor town wrapped in mist and sea wind most of the year. Rather than grand adventures or rigid magic systems, it follows people carrying unfinished pasts as they cross paths in the quiet, unhurried gaps of time.',
      fragments: [
        {
          id: 'frag_1',
          origin: 'demo',
          kind: 'character',
          name: 'The Watchmaker (Unnamed)',
          summary:
            'Keeps his pocket watch seventeen minutes slow. Calm demeanor, brief in speech, with a workshop smelling of old timber and machine oil.',
        },
        {
          id: 'frag_2',
          origin: 'demo',
          kind: 'character',
          name: 'Traveler with the Astrolabe',
          summary:
            'Arrives in Ashharbor carrying a jammed brass astrolabe. Personality still open—so far only a silhouette and the object they carry.',
        },
        {
          id: 'frag_3',
          origin: 'demo',
          kind: 'world',
          name: 'Ashharbor (Working Name)',
          summary:
            'A bay blanketed in damp fog eight months a year. Deep eaves, low-wattage brass porch lanterns, and neighbors who respect each other’s silence.',
        },
      ],
      establishedItems: [
        {
          id: 'est_1',
          origin: 'demo',
          text: 'Muted palette of mist gray, rain-slicked slate, and warm amber lantern light—no heavy steampunk ornament.',
        },
        {
          id: 'est_2',
          origin: 'demo',
          text: 'Shared local custom of never asking where someone went on thick-fog days.',
        },
      ],
      undecidedItems: [
        {
          id: 'und_1',
          origin: 'demo',
          text: 'Is the seventeen-minute offset tied to catching a ferry, or an old promise?',
        },
        {
          id: 'und_2',
          origin: 'demo',
          text: 'Does a sunken abbey truly rest beneath the town, or is it just an unverified rumor?',
        },
        {
          id: 'und_3',
          origin: 'demo',
          text: 'Whether the two main characters have ever met before.',
        },
      ],
      openQuestions: [
        {
          id: 'q_1',
          origin: 'demo',
          text: 'If Act One opens without dialogue—just two seconds of stillness—what sound comes right before the silence?',
        },
        {
          id: 'q_2',
          origin: 'demo',
          text: 'Which season’s night sky was the astrolabe pointing to the last time its dial turned?',
        },
      ],
      linkedCanvasItemIds: [
        'canvas_demo_image_1',
        'canvas_demo_image_2',
        'canvas_demo_long_1',
      ],
      updatedAt: Date.now() - 3600000,
    };
  }

  return {
    id: 'preview_main',
    origin: 'demo',
    conceptTitle: '灰港與慢了十七分鐘的時刻（構想草圖）',
    conceptSummary:
      '一個發生在常年被濃霧與海風包圍的港口小鎮的故事構想。重點不在宏大的冒險或複雜的奇幻制度，而是幾個帶著各自未完成過往的人，在模糊、未經整理的時間縫隙裡彼此擦肩與停留。',
    fragments: [
      {
        id: 'frag_1',
        origin: 'demo',
        kind: 'character',
        name: '修錶師（尚未命名）',
        summary: '習慣把自己的懷錶調慢十七分鐘。外表平靜、說話簡短，店裡總有舊木頭與機油的味道。',
      },
      {
        id: 'frag_2',
        origin: 'demo',
        kind: 'character',
        name: '提星盤的旅人',
        summary: '帶著一只不再轉動的黃銅星盤走進灰港鎮。性格尚待摸索，目前只有剪影與隨身物件的意象。',
      },
      {
        id: 'frag_3',
        origin: 'demo',
        kind: 'world',
        name: '灰港鎮（暫名）',
        summary: '一年有八個月被濕霧覆蓋的港灣。屋簷很深、門前習慣點低瓦數的黃銅燈，居民尊重彼此的沉默。',
      },
    ],
    establishedItems: [
      {
        id: 'est_1',
        origin: 'demo',
        text: '整體色調偏向霧灰、潮濕石板與暖黃燈光的對比，不走繁複的蒸氣龐克路線。',
      },
      {
        id: 'est_2',
        origin: 'demo',
        text: '居民之間有「濃霧天不追問他人去向」的默契。',
      },
    ],
    undecidedItems: [
      {
        id: 'und_1',
        origin: 'demo',
        text: '十七分鐘的時間差究竟是為了等待某班渡輪，還是某個舊約定？',
      },
      {
        id: 'und_2',
        origin: 'demo',
        text: '鎮底下是否真的沉著一座舊修道院，或是這只是一個不需要被證實的流言？',
      },
      {
        id: 'und_3',
        origin: 'demo',
        text: '兩位主要角色過去是否曾經見過面。',
      },
    ],
    openQuestions: [
      {
        id: 'q_1',
        origin: 'demo',
        text: '如果這個故事的第一幕沒有任何對白，只有兩秒鐘的停頓，那會發生在什麼聲音之後？',
      },
      {
        id: 'q_2',
        origin: 'demo',
        text: '星盤最後一次轉動時，指向的是哪一個季節的夜晚？',
      },
    ],
    linkedCanvasItemIds: ['canvas_demo_image_1', 'canvas_demo_image_2', 'canvas_demo_long_1'],
    updatedAt: Date.now() - 3600000,
  };
}

/**
 * Non-destructive localization reconcilers:
 * Only unmodified application-provided demo fields adapt to the interface language.
 * User-created, user-edited, and externally imported records are NEVER altered or overwritten.
 */

export function localizeDemoCanvasItems(
  items: CanvasItem[],
  language: AppLanguage
): CanvasItem[] {
  const zhMap = new Map(createDemoCanvasItems('zh-TW').map((it) => [it.id, it]));
  const enMap = new Map(createDemoCanvasItems('en').map((it) => [it.id, it]));
  const targetMap = language === 'en' ? enMap : zhMap;

  return items.map((item) => {
    if (item.origin === 'user' || item.origin === 'imported') {
      return item;
    }

    const zhTpl = zhMap.get(item.id);
    const enTpl = enMap.get(item.id);
    const targetTpl = targetMap.get(item.id);

    if (!zhTpl || !enTpl || !targetTpl) {
      return item.origin ? item : { ...item, origin: 'user' };
    }

    const matchesZh =
      item.title === zhTpl.title &&
      item.content === zhTpl.content &&
      (item.url ?? '') === (zhTpl.url ?? '') &&
      (item.textPreview ?? '') === (zhTpl.textPreview ?? '');
    const matchesEn =
      item.title === enTpl.title &&
      item.content === enTpl.content &&
      (item.url ?? '') === (enTpl.url ?? '') &&
      (item.textPreview ?? '') === (enTpl.textPreview ?? '');

    if (!matchesZh && !matchesEn) {
      // User already modified this demo item's text — preserve as user content
      return { ...item, origin: 'user' };
    }

    return {
      ...item,
      origin: 'demo',
      title: targetTpl.title,
      content: targetTpl.content,
      fileName: targetTpl.fileName ?? item.fileName,
      mimeType: targetTpl.mimeType ?? item.mimeType,
      fileSize: targetTpl.fileSize ?? item.fileSize,
      textPreview: targetTpl.textPreview ?? item.textPreview,
      blob: targetTpl.blob ?? item.blob,
      url: targetTpl.url ?? item.url,
    };
  });
}

export function localizeDemoChatThreads(
  threads: ChatThread[],
  language: AppLanguage
): ChatThread[] {
  const zhMap = new Map(createDemoChatThreads('zh-TW').map((t) => [t.id, t]));
  const enMap = new Map(createDemoChatThreads('en').map((t) => [t.id, t]));
  const targetMap = language === 'en' ? enMap : zhMap;

  return threads.map((thread) => {
    if (thread.origin === 'user') {
      return thread;
    }

    const zhTpl = zhMap.get(thread.id);
    const enTpl = enMap.get(thread.id);
    const targetTpl = targetMap.get(thread.id);

    if (!zhTpl || !enTpl || !targetTpl) {
      return thread.origin ? thread : { ...thread, origin: 'user' };
    }

    const isDefaultTitle =
      !thread.isTitleEdited &&
      (thread.title === zhTpl.title || thread.title === enTpl.title);
    const nextTitle = isDefaultTitle ? targetTpl.title : thread.title;

    const zhMsgMap = new Map(zhTpl.messages.map((m) => [m.id, m]));
    const enMsgMap = new Map(enTpl.messages.map((m) => [m.id, m]));
    const targetMsgMap = new Map(targetTpl.messages.map((m) => [m.id, m]));

    const nextMessages = thread.messages.map((msg) => {
      if (msg.origin === 'user') return msg;
      const zhMsg = zhMsgMap.get(msg.id);
      const enMsg = enMsgMap.get(msg.id);
      const targetMsg = targetMsgMap.get(msg.id);
      if (!zhMsg || !enMsg || !targetMsg) {
        return msg.origin ? msg : { ...msg, origin: 'user' as const };
      }

      if (msg.content === zhMsg.content || msg.content === enMsg.content) {
        return {
          ...msg,
          origin: 'demo' as const,
          content: targetMsg.content,
          modelLabel: targetMsg.modelLabel ?? msg.modelLabel,
        };
      }
      return { ...msg, origin: 'user' as const };
    });

    return {
      ...thread,
      origin: 'demo',
      isTitleEdited: thread.isTitleEdited || !isDefaultTitle,
      title: nextTitle,
      messages: nextMessages,
    };
  });
}

export function localizeDemoArchiveRecords(
  records: ArchiveRecord[],
  language: AppLanguage
): ArchiveRecord[] {
  const zhMap = new Map(createDemoArchiveRecords('zh-TW').map((r) => [r.id, r]));
  const enMap = new Map(createDemoArchiveRecords('en').map((r) => [r.id, r]));
  const targetMap = language === 'en' ? enMap : zhMap;

  return records.map((rec) => {
    if (rec.origin === 'imported' || rec.origin === 'user') {
      return rec;
    }

    const zhTpl = zhMap.get(rec.id);
    const enTpl = enMap.get(rec.id);
    const targetTpl = targetMap.get(rec.id);

    if (!zhTpl || !enTpl || !targetTpl) {
      return rec.origin ? rec : { ...rec, origin: 'imported' };
    }

    const nextTitle =
      rec.title === zhTpl.title || rec.title === enTpl.title
        ? targetTpl.title
        : rec.title;

    const nextProviderName =
      rec.providerMeta.providerName === zhTpl.providerMeta.providerName ||
      rec.providerMeta.providerName === enTpl.providerMeta.providerName
        ? targetTpl.providerMeta.providerName
        : rec.providerMeta.providerName;

    const currentNotes = rec.userNotes ?? '';
    const nextUserNotes =
      currentNotes === (zhTpl.userNotes ?? '') ||
      currentNotes === (enTpl.userNotes ?? '')
        ? targetTpl.userNotes
        : rec.userNotes;

    const zhMsgMap = new Map(zhTpl.rawMessages.map((m) => [m.id, m]));
    const enMsgMap = new Map(enTpl.rawMessages.map((m) => [m.id, m]));
    const targetMsgMap = new Map(targetTpl.rawMessages.map((m) => [m.id, m]));

    const nextRawMessages = rec.rawMessages.map((msg) => {
      const zhMsg = zhMsgMap.get(msg.id);
      const enMsg = enMsgMap.get(msg.id);
      const targetMsg = targetMsgMap.get(msg.id);
      if (!zhMsg || !enMsg || !targetMsg) return msg;

      if (msg.content !== zhMsg.content && msg.content !== enMsg.content) {
        return msg;
      }

      const nextSpeaker =
        (msg.speakerName ?? '') === (zhMsg.speakerName ?? '') ||
        (msg.speakerName ?? '') === (enMsg.speakerName ?? '')
          ? targetMsg.speakerName
          : msg.speakerName;

      return {
        ...msg,
        speakerName: nextSpeaker,
        content: targetMsg.content,
      };
    });

    return {
      ...rec,
      origin: 'demo',
      title: nextTitle,
      providerMeta: {
        ...rec.providerMeta,
        providerName: nextProviderName,
      },
      userNotes: nextUserNotes,
      rawMessages: nextRawMessages,
    };
  });
}

export function localizeDemoCreativePreview(
  preview: CreativePreviewData,
  language: AppLanguage
): CreativePreviewData {
  if (preview.origin === 'user') {
    return preview;
  }

  const zhTpl = createDemoCreativePreview('zh-TW');
  const enTpl = createDemoCreativePreview('en');
  const targetTpl = language === 'en' ? enTpl : zhTpl;
  const editedFields = preview.userEditedFields ?? [];

  const nextConceptTitle =
    !editedFields.includes('conceptTitle') &&
    (preview.conceptTitle === zhTpl.conceptTitle ||
      preview.conceptTitle === enTpl.conceptTitle)
      ? targetTpl.conceptTitle
      : preview.conceptTitle;

  const nextConceptSummary =
    !editedFields.includes('conceptSummary') &&
    (preview.conceptSummary === zhTpl.conceptSummary ||
      preview.conceptSummary === enTpl.conceptSummary)
      ? targetTpl.conceptSummary
      : preview.conceptSummary;

  const zhFragMap = new Map(zhTpl.fragments.map((f) => [f.id, f]));
  const enFragMap = new Map(enTpl.fragments.map((f) => [f.id, f]));
  const targetFragMap = new Map(targetTpl.fragments.map((f) => [f.id, f]));

  const nextFragments = preview.fragments.map((frag) => {
    if (frag.origin === 'user') return frag;
    const zhF = zhFragMap.get(frag.id);
    const enF = enFragMap.get(frag.id);
    const targetF = targetFragMap.get(frag.id);
    if (!zhF || !enF || !targetF) {
      return frag.origin ? frag : { ...frag, origin: 'user' as const };
    }

    const nameMatchesDemo = frag.name === zhF.name || frag.name === enF.name;
    const summaryMatchesDemo =
      frag.summary === zhF.summary || frag.summary === enF.summary;

    return {
      ...frag,
      origin:
        !nameMatchesDemo && !summaryMatchesDemo
          ? ('user' as const)
          : ('demo' as const),
      name: nameMatchesDemo ? targetF.name : frag.name,
      summary: summaryMatchesDemo ? targetF.summary : frag.summary,
    };
  });

  const localizeItemList = (
    items: CreativePreviewData['establishedItems'],
    zhList: CreativePreviewData['establishedItems'],
    enList: CreativePreviewData['establishedItems'],
    targetList: CreativePreviewData['establishedItems']
  ) => {
    const zhMap = new Map(zhList.map((i) => [i.id, i]));
    const enMap = new Map(enList.map((i) => [i.id, i]));
    const targetMap = new Map(targetList.map((i) => [i.id, i]));

    return items.map((item) => {
      if (item.origin === 'user') return item;
      const zhIt = zhMap.get(item.id);
      const enIt = enMap.get(item.id);
      const targetIt = targetMap.get(item.id);
      if (!zhIt || !enIt || !targetIt) {
        return item.origin ? item : { ...item, origin: 'user' as const };
      }
      if (item.text === zhIt.text || item.text === enIt.text) {
        return { ...item, origin: 'demo' as const, text: targetIt.text };
      }
      return { ...item, origin: 'user' as const };
    });
  };

  return {
    ...preview,
    conceptTitle: nextConceptTitle,
    conceptSummary: nextConceptSummary,
    fragments: nextFragments,
    establishedItems: localizeItemList(
      preview.establishedItems,
      zhTpl.establishedItems,
      enTpl.establishedItems,
      targetTpl.establishedItems
    ),
    undecidedItems: localizeItemList(
      preview.undecidedItems,
      zhTpl.undecidedItems,
      enTpl.undecidedItems,
      targetTpl.undecidedItems
    ),
    openQuestions: localizeItemList(
      preview.openQuestions,
      zhTpl.openQuestions,
      enTpl.openQuestions,
      targetTpl.openQuestions
    ),
  };
}

export function createDemoCreativeCanvases(
  language: AppLanguage = 'zh-TW'
): CreativeCanvasDoc[] {
  const now = Date.now();

  if (language === 'en') {
    return [
      {
        id: 'cc_demo_harbor',
        origin: 'demo',
        title: 'Grayharbor Visual Sketchboard',
        background: 'dotted',
        viewport: { x: 40, y: 30, zoom: 1 },
        createdAt: now - 86400000 * 2,
        updatedAt: now - 3600000 * 4,
        elements: [
          {
            id: 'cc_el_frame_1',
            kind: 'frame',
            title: 'Act One Atmosphere & Landmarks',
            x: 60,
            y: 60,
            width: 680,
            height: 410,
            rotation: 0,
            zIndex: 1,
            backgroundColor: 'rgba(255,255,255,0.45)',
            borderColor: '#9AA59F',
          },
          {
            id: 'cc_el_sticky_1',
            kind: 'sticky_note',
            text: 'Watchmaker’s small brass lamp stays lit until 2 AM whenever fog locks down the pier.',
            x: 96,
            y: 120,
            width: 220,
            height: 150,
            rotation: -2,
            zIndex: 2,
            fontSize: 14,
            textColor: '#1E1F1C',
            backgroundColor: '#F3E7C9',
            textAlign: 'left',
          },
          {
            id: 'cc_el_shape_1',
            kind: 'shape',
            shapeType: 'rounded_rect',
            text: 'Broken Brass Astrolabe\n(Locked to an unknown night sky)',
            x: 410,
            y: 135,
            width: 240,
            height: 120,
            rotation: 0,
            zIndex: 3,
            fontSize: 13,
            textColor: '#1E1F1C',
            backgroundColor: '#DCE6DF',
            borderColor: '#2F5E4E',
            textAlign: 'center',
          },
          {
            id: 'cc_el_linked_1',
            kind: 'linked_material',
            linkedCanvasItemId: 'demo_note_1',
            title: 'From Messy Space',
            text: 'Every watch in the harbor town runs 17 minutes slow — nobody knows if it waits for a ferry or hides something.',
            x: 110,
            y: 305,
            width: 270,
            height: 135,
            rotation: 0,
            zIndex: 4,
            fontSize: 13,
            textColor: '#1E1F1C',
            backgroundColor: '#FAF9F5',
            borderColor: '#4C6473',
          },
          {
            id: 'cc_el_text_1',
            kind: 'text_box',
            text: 'Unfinished note: let sound lead before dialogue — a kettle whistle, then two seconds of harbor silence.',
            x: 420,
            y: 315,
            width: 280,
            height: 95,
            rotation: 0,
            zIndex: 5,
            fontSize: 14,
            textColor: '#3E423E',
            textAlign: 'left',
          },
        ],
        strokes: [
          {
            id: 'cc_stroke_1',
            tool: 'pen',
            color: '#2F5E4E',
            width: 3,
            opacity: 0.9,
            zIndex: 6,
            points: [
              { x: 430, y: 275, pressure: 0.5 },
              { x: 465, y: 288, pressure: 0.6 },
              { x: 515, y: 286, pressure: 0.6 },
              { x: 560, y: 278, pressure: 0.5 },
              { x: 610, y: 284, pressure: 0.45 },
            ],
          },
        ],
        connections: [
          {
            id: 'cc_conn_1',
            kind: 'arrow',
            fromElementId: 'cc_el_sticky_1',
            toElementId: 'cc_el_shape_1',
            startPoint: { x: 316, y: 195 },
            endPoint: { x: 410, y: 195 },
            color: '#4F5D55',
            strokeWidth: 2,
            label: 'shared night',
            zIndex: 2,
          },
        ],
      },
    ];
  }

  return [
    {
      id: 'cc_demo_harbor',
      origin: 'demo',
      title: '灰港視覺草圖板',
      background: 'dotted',
      viewport: { x: 40, y: 30, zoom: 1 },
      createdAt: now - 86400000 * 2,
      updatedAt: now - 3600000 * 4,
      elements: [
        {
          id: 'cc_el_frame_1',
          kind: 'frame',
          title: '第一幕氣氛與地標拼貼',
          x: 60,
          y: 60,
          width: 680,
          height: 410,
          rotation: 0,
          zIndex: 1,
          backgroundColor: 'rgba(255,255,255,0.45)',
          borderColor: '#9AA59F',
        },
        {
          id: 'cc_el_sticky_1',
          kind: 'sticky_note',
          text: '只要海霧鎖住碼頭，修錶店的小黃銅燈就會一直亮到凌晨兩點。',
          x: 96,
          y: 120,
          width: 220,
          height: 150,
          rotation: -2,
          zIndex: 2,
          fontSize: 14,
          textColor: '#1E1F1C',
          backgroundColor: '#F3E7C9',
          textAlign: 'left',
        },
        {
          id: 'cc_el_shape_1',
          kind: 'shape',
          shapeType: 'rounded_rect',
          text: '壞掉的黃銅星盤\n（刻度停在某個未知的夜空）',
          x: 410,
          y: 135,
          width: 240,
          height: 120,
          rotation: 0,
          zIndex: 3,
          fontSize: 13,
          textColor: '#1E1F1C',
          backgroundColor: '#DCE6DF',
          borderColor: '#2F5E4E',
          textAlign: 'center',
        },
        {
          id: 'cc_el_linked_1',
          kind: 'linked_material',
          linkedCanvasItemId: 'demo_note_1',
          title: '連結自 Messy Space',
          text: '港口小鎮上的每一座鐘都比外面的世界慢了十七分鐘。沒有人說得清是在等哪一班船，還是為了遮掩什麼。',
          x: 110,
          y: 305,
          width: 270,
          height: 135,
          rotation: 0,
          zIndex: 4,
          fontSize: 13,
          textColor: '#1E1F1C',
          backgroundColor: '#FAF9F5',
          borderColor: '#4C6473',
        },
        {
          id: 'cc_el_text_1',
          kind: 'text_box',
          text: '未完筆記：先讓聲音走在對白前面——水壺微鳴，接著兩秒港口般的寂靜。',
          x: 420,
          y: 315,
          width: 280,
          height: 95,
          rotation: 0,
          zIndex: 5,
          fontSize: 14,
          textColor: '#3E423E',
          textAlign: 'left',
        },
      ],
      strokes: [
        {
          id: 'cc_stroke_1',
          tool: 'pen',
          color: '#2F5E4E',
          width: 3,
          opacity: 0.9,
          zIndex: 6,
          points: [
            { x: 430, y: 275, pressure: 0.5 },
            { x: 465, y: 288, pressure: 0.6 },
            { x: 515, y: 286, pressure: 0.6 },
            { x: 560, y: 278, pressure: 0.5 },
            { x: 610, y: 284, pressure: 0.45 },
          ],
        },
      ],
      connections: [
        {
          id: 'cc_conn_1',
          kind: 'arrow',
          fromElementId: 'cc_el_sticky_1',
          toElementId: 'cc_el_shape_1',
          startPoint: { x: 316, y: 195 },
          endPoint: { x: 410, y: 195 },
          color: '#4F5D55',
          strokeWidth: 2,
          label: '同一個夜晚',
          zIndex: 2,
        },
      ],
    },
  ];
}

export function localizeDemoCreativeCanvases(
  canvases: CreativeCanvasDoc[],
  language: AppLanguage
): CreativeCanvasDoc[] {
  const zhMap = new Map(createDemoCreativeCanvases('zh-TW').map((c) => [c.id, c]));
  const enMap = new Map(createDemoCreativeCanvases('en').map((c) => [c.id, c]));
  const targetMap = language === 'en' ? enMap : zhMap;

  return canvases.map((canvas) => {
    if (canvas.origin === 'user' || canvas.origin === 'imported') {
      return canvas;
    }

    const zhTpl = zhMap.get(canvas.id);
    const enTpl = enMap.get(canvas.id);
    const targetTpl = targetMap.get(canvas.id);

    if (!zhTpl || !enTpl || !targetTpl) {
      return canvas.origin ? canvas : { ...canvas, origin: 'user' };
    }

    const titleMatchesDemo =
      canvas.title === zhTpl.title || canvas.title === enTpl.title;
    const nextTitle = titleMatchesDemo ? targetTpl.title : canvas.title;

    const zhElMap = new Map(zhTpl.elements.map((e) => [e.id, e]));
    const enElMap = new Map(enTpl.elements.map((e) => [e.id, e]));
    const targetElMap = new Map(targetTpl.elements.map((e) => [e.id, e]));

    const nextElements = canvas.elements.map((el) => {
      const zhEl = zhElMap.get(el.id);
      const enEl = enElMap.get(el.id);
      const targetEl = targetElMap.get(el.id);
      if (!zhEl || !enEl || !targetEl) return el;

      const textMatches =
        (el.text ?? '') === (zhEl.text ?? '') ||
        (el.text ?? '') === (enEl.text ?? '');
      const titleMatches =
        (el.title ?? '') === (zhEl.title ?? '') ||
        (el.title ?? '') === (enEl.title ?? '');

      if (!textMatches && !titleMatches) return el;

      return {
        ...el,
        text: textMatches ? targetEl.text : el.text,
        title: titleMatches ? targetEl.title : el.title,
      };
    });

    const zhConnMap = new Map(zhTpl.connections.map((c) => [c.id, c]));
    const enConnMap = new Map(enTpl.connections.map((c) => [c.id, c]));
    const targetConnMap = new Map(targetTpl.connections.map((c) => [c.id, c]));

    const nextConnections = canvas.connections.map((conn) => {
      const zhC = zhConnMap.get(conn.id);
      const enC = enConnMap.get(conn.id);
      const targetC = targetConnMap.get(conn.id);
      if (!zhC || !enC || !targetC) return conn;

      const labelMatches =
        (conn.label ?? '') === (zhC.label ?? '') ||
        (conn.label ?? '') === (enC.label ?? '');
      return labelMatches ? { ...conn, label: targetC.label } : conn;
    });

    return {
      ...canvas,
      origin: 'demo',
      title: nextTitle,
      elements: nextElements,
      connections: nextConnections,
    };
  });
}
