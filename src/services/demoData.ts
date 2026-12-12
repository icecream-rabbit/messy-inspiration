import {
  AppLanguage,
  ArchiveRecord,
  CanvasItem,
  ChatThread,
  CreativeCanvasDoc,
  CreativePreviewData,
  MessySpaceDoc,
} from '../types/models';

export const DEFAULT_SPACE_ID = 'space_default';
const ALL_LANGUAGES: AppLanguage[] = ['zh-TW', 'zh-CN', 'en', 'ja', 'ko'];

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

interface DemoPack {
  canvas: {
    sampleDocText: string;
    harborSvgCaption: string;
    sketchSvgCaption: string;
    note1Title: string;
    note1Content: string;
    img1Title: string;
    img1Content: string;
    long1Title: string;
    long1Content: string;
    img2Title: string;
    img2Content: string;
    note2Title: string;
    note2Content: string;
    doc1Title: string;
    doc1Content: string;
    url1Title: string;
    url1Content: string;
  };
  chat: {
    mockModelLabel: string;
    t1Title: string;
    t1m1: string;
    t1m2: string;
    t2Title: string;
    t2m1: string;
    t2m2: string;
  };
  archive: {
    userSpeaker: string;
    a1Title: string;
    a1Provider: string;
    a1Notes: string;
    a1m1: string;
    a1m2: string;
    a1m3: string;
    a2Title: string;
    a2Provider: string;
    a2Notes: string;
    a2m1: string;
    a2m2: string;
    a3Title: string;
    a3Provider: string;
    a3m1: string;
    a3m2: string;
  };
  preview: {
    conceptTitle: string;
    conceptSummary: string;
    frag1Name: string;
    frag1Summary: string;
    frag2Name: string;
    frag2Summary: string;
    frag3Name: string;
    frag3Summary: string;
    est1: string;
    est2: string;
    und1: string;
    und2: string;
    und3: string;
    q1: string;
    q2: string;
  };
  cc: {
    title: string;
    frameTitle: string;
    stickyText: string;
    shapeText: string;
    linkedTitle: string;
    linkedText: string;
    textBoxText: string;
    connLabel: string;
  };
}

const DEMO_PACKS: Record<AppLanguage, DemoPack> = {
  en: {
    canvas: {
      sampleDocText:
        '[Unsorted Worldbuilding Fragments]\n' +
        '1. The tide bell tower rings only twice a day; time is measured not by the sun, but by barometric shifts inside the bay.\n' +
        '2. Locals fold forgotten, unaddressed letters into paper boats and release them into storm drains and sluice gates.\n' +
        '3. Still figuring out: does an older sunken abbey really lie beneath the town?',
      harborSvgCaption: 'Mood Ref: Foggy Mooring Harbor &amp; Old Lighthouse',
      sketchSvgCaption: 'Character Sketch: Night Watchman with a Broken Astrolabe',
      note1Title: 'A Fleeting Image',
      note1Content:
        'A watchmaker who always sets his pocket watch seventeen minutes slow. Not out of nostalgia for anyone—just because seventeen minutes is long enough to decide whether to tell the truth.',
      img1Title: 'Mooring Harbor Fog Reference',
      img1Content:
        'Dusk fog palette over the harbor and the lighthouse beam—keeping this as a color reference for Act One.',
      long1Title: 'Unspoken Habits of Ashharbor (Working Name)',
      long1Content:
        'The rainy season lasts eight months here, so the eaves are built unusually deep.\n\n' +
        'Residents share an unspoken rule: on days when the fog is too thick to see the streetlamps across the road, nobody asks where you went yesterday.\n\n' +
        'Still undecided:\n' +
        '• Is the town’s fog merely coastal weather, or a byproduct of sealed-away memories?\n' +
        '• Has the protagonist always lived here, or did they end up stranded after boarding the wrong last ferry?',
      img2Title: 'Character Silhouette: Keeper of the Astrolabe',
      img2Content:
        'Unnamed so far. They rarely explain their motives—they just hand over the broken astrolabe when the moment matters.',
      note2Title: 'Note After a Cello Piece',
      note2Content:
        'Halfway through, the music pauses abruptly for two seconds—like someone hesitating outside a door before knocking. That silence feels right for the first scene when two characters reunite after years apart.',
      doc1Title: 'worldbuilding_fragments.txt',
      doc1Content: 'Three fragments copied over from an old notebook',
      url1Title: 'Antique Maritime Instruments Reference',
      url1Content: 'Online museum collection for brass astrolabe and gear details.',
    },
    chat: {
      mockModelLabel: 'Mock Mode (Local Creative Buddy)',
      t1Title: 'About the Watchmaker 17 Minutes Slow',
      t1m1: 'I only have a vague spark right now: a watchmaker in a foggy harbor town whose own pocket watch always runs seventeen minutes slow, though I cannot figure out the real reason behind it yet.',
      t1m2:
        'That time offset already carries quiet narrative tension—there is no rush to invent a tragic, tidy explanation.\n\nWhat if those seventeen minutes are not a wound from the past, but an everyday coping ritual? For instance, maybe the last ferry only leaves the pier seventeen minutes after the harbor horn blows—so as long as his watch has not reached that mark, he can pretend he still has time to leave today.\n\nOr would you rather tie those seventeen minutes to an unspoken pact in town?\n\n(Mock Mode Reply: Generated locally by the prototype buddy responder — not connected to a live external AI model.)',
      t2Title: 'Weather & Sensory Mood of Ashharbor',
      t2m1: 'I want this coastal town to feel damp, full of weathered timber and warm amber lamps, without drifting into standard steampunk.',
      t2m2:
        'To steer clear of heavy steampunk tropes, shift focus from giant brass machinery to everyday objects worn down by sea salt—verdigris on doorknobs, stationery curled by damp fog, or dried herbs wrapped in waxed paper.\n\nThat keeps the setting quiet and human-scaled, rather than feeling like a showcase of gadgets.\n\n(Mock Mode Reply: Generated locally by the prototype buddy responder — not connected to a live external AI model.)',
    },
    archive: {
      userSpeaker: 'User',
      a1Title: 'Harbor Town Seasons & Unspoken Rules (Sample Import)',
      a1Provider: 'Claude (Sample External Import)',
      a1Notes:
        'This external conversation helped capture the town’s quiet distance—not asking where anyone went yesterday. Preserved intact as reference.',
      a1m1: 'I want to write a fog-bound seaside town—not as a horror mystery, more about people keeping respectful distance while still looking out for one another.',
      a1m2: 'That feeling of "knowing someone is there through the mist without intruding" is compelling. You could anchor it in a daily habit: every household hangs a dim brass lantern by the door—not to ward off thieves, just to let late walkers know someone is still awake.',
      a1m3: 'Yes! And whenever the fog gets too thick, everyone quietly agrees not to ask why a neighbor’s lantern stayed dark the night before.',
      a2Title: 'Character Sketch: Traveler with a Broken Astrolabe (Sample Import)',
      a2Provider: 'ChatGPT (Sample External Import)',
      a2Notes: 'Only the second AI reply is authorised for Buddy context; the original prompt stays private.',
      a2m1: 'If a traveler carries a broken astrolabe that can no longer point the way, why keep it with them everywhere?',
      a2m2: 'Perhaps it is not meant for navigation anymore, but as a frozen slice of a single night sky—the moment it jammed, it locked the stars above one specific place onto its dial forever.',
      a3Title: 'Act One Opening: Two Seconds of Silence in a Cello Piece (Sample Import)',
      a3Provider: 'Gemini (Sample External Import)',
      a3m1: 'I just listened to a cello piece that drops into complete silence for two seconds mid-phrase. Could Act One open with that kind of stillness instead of dialogue or action?',
      a3m2: 'You could let the reader notice the second when the bell tower should have chimed but didn’t, or two seconds of a whistling kettle nobody reaches out to lift. When background noise drops away, the smallest gesture stands out.',
    },
    preview: {
      conceptTitle: 'Ashharbor & the Seventeen-Minute Delay (Concept Sketch)',
      conceptSummary:
        'A story concept set in a harbor town wrapped in mist and sea wind most of the year. Rather than grand adventures or rigid magic systems, it follows people carrying unfinished pasts as they cross paths in the quiet, unhurried gaps of time.',
      frag1Name: 'The Watchmaker (Unnamed)',
      frag1Summary:
        'Keeps his pocket watch seventeen minutes slow. Calm demeanor, brief in speech, with a workshop smelling of old timber and machine oil.',
      frag2Name: 'Traveler with the Astrolabe',
      frag2Summary:
        'Arrives in Ashharbor carrying a jammed brass astrolabe. Personality still open—so far only a silhouette and the object they carry.',
      frag3Name: 'Ashharbor (Working Name)',
      frag3Summary:
        'A bay blanketed in damp fog eight months a year. Deep eaves, low-wattage brass porch lanterns, and neighbors who respect each other’s silence.',
      est1: 'Muted palette of mist gray, rain-slicked slate, and warm amber lantern light—no heavy steampunk ornament.',
      est2: 'Shared local custom of never asking where someone went on thick-fog days.',
      und1: 'Is the seventeen-minute offset tied to catching a ferry, or an old promise?',
      und2: 'Does a sunken abbey truly rest beneath the town, or is it just an unverified rumor?',
      und3: 'Whether the two main characters have ever met before.',
      q1: 'If Act One opens without dialogue—just two seconds of stillness—what sound comes right before the silence?',
      q2: 'Which season’s night sky was the astrolabe pointing to the last time its dial turned?',
    },
    cc: {
      title: 'Grayharbor Visual Sketchboard',
      frameTitle: 'Act One Atmosphere & Landmarks',
      stickyText: 'Watchmaker’s small brass lamp stays lit until 2 AM whenever fog locks down the pier.',
      shapeText: 'Broken Brass Astrolabe\n(Locked to an unknown night sky)',
      linkedTitle: 'From Messy Space',
      linkedText: 'Every watch in the harbor town runs 17 minutes slow — nobody knows if it waits for a ferry or hides something.',
      textBoxText: 'Unfinished note: let sound lead before dialogue — a kettle whistle, then two seconds of harbor silence.',
      connLabel: 'shared night',
    },
  },
  'zh-TW': {
    canvas: {
      sampleDocText:
        '【未分類世界觀片段】\n' +
        '1. 潮汐鐘樓每天只響兩次，時間並非由太陽決定，而是依賴港灣內側的氣壓變化。\n' +
        '2. 城裡的人習慣把已經忘記寄給誰的信封折成小船，放進下水道或水門。\n' +
        '3. 還沒想清楚：這座城市底下是不是其實還沉著另一座更古老的修道院？',
      harborSvgCaption: '參考氛圍：霧氣停泊港與舊燈塔',
      sketchSvgCaption: '角色剪影草圖：攜帶壞掉星盤的夜巡人',
      note1Title: '剛閃過的畫面',
      note1Content:
        '一個總是把懷錶調慢十七分鐘的修錶師。不是為了懷念誰，而是因為十七分鐘剛好夠他決定要不要說真話。',
      img1Title: '停泊港霧氣參考圖',
      img1Content: '傍晚起霧時的港口顏色與燈塔光柱氛圍，先留著當作第一幕色調參考。',
      long1Title: '灰港鎮（暫名）不成文的生活習慣',
      long1Content:
        '這裡的雨季長達八個月，所以屋簷都造得特別深。\n\n' +
        '居民之間有個不成文的默契：在霧濃到看不見對街路燈的日子裡，不問彼此昨天去了哪裡。\n\n' +
        '尚未決定的事：\n' +
        '• 鎮上的霧到底只是自然氣候，還是某種被封存記憶的副產物？\n' +
        '• 主角是本來就住在這裡，還是坐錯最後一班渡輪才被留下來的人？',
      img2Title: '角色剪影：提星盤的人',
      img2Content: '還沒命名，暫時覺得他/她不太善於解釋自己的動機，只會在關鍵時刻把壞掉的星盤遞出去。',
      note2Title: '聽完一首大提琴曲的筆記',
      note2Content:
        '曲子中段突然停頓了兩秒，像有人在門外猶豫要不要敲門。這段空白很適合當成兩位角色久別重逢時的第一場戲。',
      doc1Title: '世界觀零散備忘.txt',
      doc1Content: '從舊草稿本抄過來的三條片段',
      url1Title: '古典航海儀器圖鑑參考',
      url1Content: '整理星盤與黃銅齒輪造型細節時想參考的博物館線上典藏頁。',
    },
    chat: {
      mockModelLabel: '模擬模式（本地創作夥伴）',
      t1Title: '關於「慢十七分鐘的修錶師」',
      t1m1: '我目前只有一個很模糊的想法：有個住在霧港鎮的修錶師，他自己的懷錶永遠慢十七分鐘，但我想不到這件事背後的真正理由。',
      t1m2:
        '這個時間差本身就已經帶有故事張力了，先不用急著給出「悲情又合理的官方解答」。\n\n我們可以反過來想：如果這十七分鐘不是「過去留下的傷痕」，而是一種「日常的逃避機制」呢？比方說，港口每天最後一班鳴笛響起後十七分鐘，渡輪才會真正離岸——只要他的錶還沒走到那個刻度，他就能假裝自己今天還有機會離開。\n\n或者你更喜歡這十七分鐘與「鎮上某個不能說的約定」有關？\n\n（模擬模式回覆：此回應由本地原型邏輯產生，尚未連接真實人工智慧服務。）',
      t2Title: '灰港鎮的氣候與氣味聯想',
      t2m1: '想讓這個海港小鎮給人一點潮濕、舊木頭與暖黃燈光的反差感，但又不要變成太典型的蒸氣龐克。',
      t2m2:
        '要避開太重的蒸氣龐克感，可以把視覺重心從「巨大機械與齒輪」移回「被海鹽侵蝕的生活物件」——例如門把上的銅綠、被霧氣弄皺的信紙、或是用油紙包好的乾草藥。\n\n這樣一來，整個空間會更安靜、更貼近人的呼吸節奏，而不只是展示世界觀設備。\n\n（模擬模式回覆：此回應由本地原型邏輯產生，尚未連接真實人工智慧服務。）',
    },
    archive: {
      userSpeaker: '使用者',
      a1Title: '海港小鎮的季節感與沉默規則（外部導入示範）',
      a1Provider: 'Claude（外部平台匯入示範）',
      a1Notes: '這段外部對話幫我抓到「不問彼此昨天去了哪裡」的社區氣氛，完整保留原始紀錄供日後查閱。',
      a1m1: '我想寫一個常年起霧的海邊小鎮，但不想寫成恐怖懸疑，比較想寫人與人之間保持距離卻又互相照應的感覺。',
      a1m2: '那種「隔著霧知道有人在，卻不越界打擾」的距離感非常迷人。你可以試著設計一個生活細節：比方說每戶人家門前都會掛一盞低瓦數的黃銅提燈，不是為了防賊，只是為了讓夜裡散步的人知道這裡還有人醒著。',
      a1m3: '對！而且當霧太濃的時候，大家會默契地不去打聽對方昨晚為什麼沒亮燈。',
      a2Title: '原創角色雛形：拿著壞掉星盤的旅人（外部導入示範）',
      a2Provider: 'ChatGPT（外部平台匯入示範）',
      a2Notes: '僅授權第二則 AI 回應給夥伴參考，原始提問保留不公開。',
      a2m1: '如果一個旅人隨身帶著根本不能指路的壞掉星盤，他為什麼還一直收著？',
      a2m2: '也許那不是「用來找路」的儀器，而是某個特定夜晚天象的靜止切片——它壞掉的那一刻，剛好把某個地方的星空永遠鎖在刻度上了。',
      a3Title: '第一幕開場：大提琴停頓的兩秒鐘（外部導入示範）',
      a3Provider: 'Gemini（外部平台匯入示範）',
      a3m1: '剛聽了一首大提琴曲，中間突然安靜了兩秒。我在想故事第一幕能不能從這種安靜開始，而不是從對話或事件開始。',
      a3m2: '可以讓讀者先聽到「鐘樓原本應該響起卻沒響的那一秒」，或是水壺滾了卻沒人伸手去關火的那兩秒。當所有背景聲音同時退後時，角色微小的動作就會自然浮出來。',
    },
    preview: {
      conceptTitle: '灰港與慢了十七分鐘的時刻（構想草圖）',
      conceptSummary:
        '一個發生在常年被濃霧與海風包圍的港口小鎮的故事構想。重點不在宏大的冒險或複雜的奇幻制度，而是幾個帶著各自未完成過往的人，在模糊、未經整理的時間縫隙裡彼此擦肩與停留。',
      frag1Name: '修錶師（尚未命名）',
      frag1Summary: '習慣把自己的懷錶調慢十七分鐘。外表平靜、說話簡短，店裡總有舊木頭與機油的味道。',
      frag2Name: '提星盤的旅人',
      frag2Summary: '帶著一只不再轉動的黃銅星盤走進灰港鎮。性格尚待摸索，目前只有剪影與隨身物件的意象。',
      frag3Name: '灰港鎮（暫名）',
      frag3Summary: '一年有八個月被濕霧覆蓋的港灣。屋簷很深、門前習慣點低瓦數的黃銅燈，居民尊重彼此的沉默。',
      est1: '整體色調偏向霧灰、潮濕石板與暖黃燈光的對比，不走繁複的蒸氣龐克路線。',
      est2: '居民之間有「濃霧天不追問他人去向」的默契。',
      und1: '十七分鐘的時間差究竟是為了等待某班渡輪，還是某個舊約定？',
      und2: '鎮底下是否真的沉著一座舊修道院，或是這只是一個不需要被證實的流言？',
      und3: '兩位主要角色過去是否曾經見過面。',
      q1: '如果這個故事的第一幕沒有任何對白，只有兩秒鐘的停頓，那會發生在什麼聲音之後？',
      q2: '星盤最後一次轉動時，指向的是哪一個季節的夜晚？',
    },
    cc: {
      title: '灰港視覺草圖板',
      frameTitle: '第一幕氣氛與地標拼貼',
      stickyText: '只要海霧鎖住碼頭，修錶店的小黃銅燈就會一直亮到凌晨兩點。',
      shapeText: '壞掉的黃銅星盤\n（刻度停在某個未知的夜空）',
      linkedTitle: '連結自 Messy Space',
      linkedText: '港口小鎮上的每一座鐘都比外面的世界慢了十七分鐘。沒有人說得清是在等哪一班船，還是為了遮掩什麼。',
      textBoxText: '未完筆記：先讓聲音走在對白前面——水壺微鳴，接著兩秒港口般的寂靜。',
      connLabel: '同一個夜晚',
    },
  },
  'zh-CN': {
    canvas: {
      sampleDocText:
        '【未分类世界观片段】\n' +
        '1. 潮汐钟楼每天只响两次，时间并非由太阳决定，而是依赖港湾内侧的气压变化。\n' +
        '2. 城里的人习惯把已经忘记寄给谁的信封折成小船，放进下水道或水门。\n' +
        '3. 还没想清楚：这座城市底下是不是其实还沉着另一座更古老的修道院？',
      harborSvgCaption: '参考氛围：雾气停泊港与旧灯塔',
      sketchSvgCaption: '角色剪影草图：携带坏掉星盘的夜巡人',
      note1Title: '刚闪过的画面',
      note1Content:
        '一个总是把怀表调慢十七分钟的修表师。不是为了怀念谁，而是因为十七分钟刚好够他决定要不要说真话。',
      img1Title: '停泊港雾气参考图',
      img1Content: '傍晚起雾时的港口颜色与灯塔光柱氛围，先留着当作第一幕色调参考。',
      long1Title: '灰港镇（暂名）不成文的生活习惯',
      long1Content:
        '这里的雨季长达八个月，所以屋檐都造得特别深。\n\n' +
        '居民之间有个不成文的默契：在雾浓到看不见对街路灯的日子里，不问彼此昨天去了哪里。\n\n' +
        '尚未决定的事：\n' +
        '• 镇上的雾到底只是自然气候，还是某种被封存记忆的副产物？\n' +
        '• 主角是本来就住在这里，还是坐错最后一班渡轮才被留下来的人？',
      img2Title: '角色剪影：提星盘的人',
      img2Content: '还没命名，暂时觉得他/她不太善于解释自己的动机，只会在关键时刻把坏掉的星盘递出去。',
      note2Title: '听完一首大提琴曲的笔记',
      note2Content:
        '曲子中段突然停顿了两秒，像有人在门外犹豫要不要敲门。这段空白很适合当成两位角色久别重逢时的第一场戏。',
      doc1Title: '世界观零散备忘.txt',
      doc1Content: '从旧草稿本抄过来的三条片段',
      url1Title: '古典航海仪器图鉴参考',
      url1Content: '整理星盘与黄铜齿轮造型细节时想参考的博物馆线上典藏页。',
    },
    chat: {
      mockModelLabel: '模拟模式（本地创作伙伴）',
      t1Title: '关于“慢十七分钟的修表师”',
      t1m1: '我目前只有一个很模糊的想法：有个住在雾港镇的修表师，他自己的怀表永远慢十七分钟，但我想不到这件事背后的真正理由。',
      t1m2:
        '这个时间差本身就已经带有故事张力了，先不用急着给出“悲情又合理的官方解答”。\n\n我们可以反过来想：如果这十七分钟不是“过去留下的伤痕”，而是一种“日常的逃避机制”呢？比方说，港口每天最后一班鸣笛响起后十七分钟，渡轮才会真正离岸——只要他的表还没走到那个刻度，他就能假装自己今天还有机会离开。\n\n或者你更喜欢这十七分钟与“镇上某个不能说的约定”有关？\n\n（模拟模式回复：此回复由本地原型逻辑生成，尚未连接真实人工智能服务。）',
      t2Title: '灰港镇的气候与气味联想',
      t2m1: '想让这个海港小镇给人一点潮湿、旧木头与暖黄灯光的反差感，但又不要变成太典型的蒸汽朋克。',
      t2m2:
        '要避开太重的蒸汽朋克感，可以把视觉重心从“巨大机械与齿轮”移回“被海盐侵蚀的生活物件”——例如门把上的铜绿、被雾气弄皱的信纸、或是用油纸包好的干草药。\n\n这样一来，整个空间会更安静、更贴近人的呼吸节奏，而不只是展示世界观设备。\n\n（模拟模式回复：此回复由本地原型逻辑生成，尚未连接真实人工智能服务。）',
    },
    archive: {
      userSpeaker: '用户',
      a1Title: '海港小镇的季节感与沉默规则（外部导入示例）',
      a1Provider: 'Claude（外部平台导入示例）',
      a1Notes: '这段外部对话帮我抓到“不问彼此昨天去了哪里”的社区气氛，完整保留原始记录供日后查阅。',
      a1m1: '我想写一个常年起雾的海边小镇，但不想写成恐怖悬疑，比较想写人与人之间保持距离却又互相照应的感觉。',
      a1m2: '那种“隔着雾知道有人在，却不越界打扰”的距离感非常迷人。你可以试着设计一个生活细节：比方说每户人家门前都会挂一盏低瓦数的黄铜提灯，不是为了防贼，只是为了让夜里散步的人知道这里还有人醒着。',
      a1m3: '对！而且当雾太浓的时候，大家会默契地不去打听对方昨晚为什么没亮灯。',
      a2Title: '原创角色雏形：拿着坏掉星盘的旅人（外部导入示例）',
      a2Provider: 'ChatGPT（外部平台导入示例）',
      a2Notes: '仅授权第二条 AI 回复给伙伴参考，原始提问保留不公开。',
      a2m1: '如果一个旅人随身带着根本不能指路的坏掉星盘，他为什么还一直收着？',
      a2m2: '也许那不是“用来找路”的仪器，而是某个特定夜晚天象的静止切片——它坏掉的那一刻，刚好把某个地方的星空永远锁在刻度上了。',
      a3Title: '第一幕开场：大提琴停顿的两秒钟（外部导入示例）',
      a3Provider: 'Gemini（外部平台导入示例）',
      a3m1: '刚听了一首大提琴曲，中间突然安静了两秒。我在想故事第一幕能不能从这种安静开始，而不是从对话或事件开始。',
      a3m2: '可以让读者先听到“钟楼原本应该响起却没响的那一秒”，或是水壶滚了却没人伸手去关火的那两秒。当所有背景声音同时退后时，角色微小的动作就会自然浮出来。',
    },
    preview: {
      conceptTitle: '灰港与慢了十七分钟的时刻（构想草图）',
      conceptSummary:
        '一个发生在常年被浓雾与海风包围的港口小镇的故事构想。重点不在宏大的冒险或复杂的奇幻制度，而是几个带着各自未完成过往的人，在模糊、未经整理的时间缝隙里彼此擦肩与停留。',
      frag1Name: '修表师（尚未命名）',
      frag1Summary: '习惯把自己的怀表调慢十七分钟。外表平静、说话简短，店里总有旧木头与机油的味道。',
      frag2Name: '提星盘的旅人',
      frag2Summary: '带着一只不再转动的黄铜星盘走进灰港镇。性格尚待摸索，目前只有剪影与随身物件的意象。',
      frag3Name: '灰港镇（暂名）',
      frag3Summary: '一年有八个月被湿雾覆盖的港湾。屋檐很深、门前习惯点低瓦数的黄铜灯，居民尊重彼此的沉默。',
      est1: '整体色调偏向雾灰、潮湿石板与暖黄灯光的对比，不走繁复的蒸汽朋克路线。',
      est2: '居民之间有“浓雾天不追问他人去向”的默契。',
      und1: '十七分钟的时间差究竟是为了等待某班渡轮，还是某个旧约定？',
      und2: '镇底下是否真的沉着一座旧修道院，或是这只是一个不需要被证实的流言？',
      und3: '两位主要角色过去是否曾经见过面。',
      q1: '如果这个故事的第一幕没有任何对白，只有两秒钟的停顿，那会发生在什么声音之后？',
      q2: '星盘最后一次转动时，指向的是哪一个季节的夜晚？',
    },
    cc: {
      title: '灰港视觉草图板',
      frameTitle: '第一幕气氛与地标拼贴',
      stickyText: '只要海雾锁住码头，修表店的小黄铜灯就会一直亮到凌晨两点。',
      shapeText: '坏掉的黄铜星盘\n（刻度停在某个未知的夜空）',
      linkedTitle: '关联自 Messy Space',
      linkedText: '港口小镇上的每一座钟都比外面的世界慢了十七分钟。没有人说得清是在等哪一班船，还是为了遮掩什么。',
      textBoxText: '未完笔记：先让声音走在对白前面——水壶微鸣，接着两秒港口般的寂静。',
      connLabel: '同一个夜晚',
    },
  },
  ja: {
    canvas: {
      sampleDocText:
        '【未整理の世界観メモ】\n' +
        '1. 潮汐時計台は一日に二度しか鳴らない。時刻は太陽ではなく、湾内の気圧変化で測られる。\n' +
        '2. 住民は宛先を忘れた手紙を紙の小舟に折り、排水溝や水門から流す習慣がある。\n' +
        '3. まだ未定：この街の地下には、さらに古い修道院が本当に沈んでいるのか？',
      harborSvgCaption: '雰囲気参照：霧の停泊港と古い灯台',
      sketchSvgCaption: '人物シルエット：壊れたアストロラーベを持つ夜警',
      note1Title: 'ふと浮かんだ光景',
      note1Content:
        '自分の懐中時計をいつも17分遅らせておく時計修理工。誰かを懐かしむためではなく、「本当のことを言うか黙っておくか決める」のにちょうど17分かかるから。',
      img1Title: '停泊港の霧リファレンス',
      img1Content: '夕暮れの霧と灯台の光を収めた配色メモ。第一幕の空気感の基準として残しておく。',
      long1Title: '灰港町（仮）の不文律と暮らし',
      long1Content:
        'ここは一年のうち八か月が雨季なので、家の軒がどれも深い。\n\n' +
        '住民の間には暗黙のルールがある。向かいの街灯が見えないほど霧が濃い日は、「昨日どこへ行っていたか」を決して尋ねない。\n\n' +
        'まだ決まっていないこと：\n' +
        '• 町の霧は単なる海辺の気象なのか、封印された記憶の副産物なのか？\n' +
        '• 主人公はもともとここの住人なのか、最終便の連絡船を乗り間違えて取り残されたのか？',
      img2Title: '人物シルエット：星盤を携える者',
      img2Content: '名前はまだ未定。自分の動機を説明することはほとんどなく、必要な瞬間にだけ壊れた真鍮の星盤を差し出す。',
      note2Title: 'チェロ曲のあとに残したメモ',
      note2Content:
        '曲の中盤で突然二秒間の完全な無音が入る。まるで誰かがドアの前でノックをためらっているような間合い。再会シーンの冒頭に使いたい。',
      doc1Title: 'worldbuilding_fragments.txt',
      doc1Content: '古いノートから書き写した3つの断片',
      url1Title: '古典航海計器コレクション参照',
      url1Content: '真鍮製アストロラーベと歯車の造形確認用の博物館アーカイブページ。',
    },
    chat: {
      mockModelLabel: 'モックモード（ローカル創作パートナー）',
      t1Title: '「17分遅れの時計修理工」について',
      t1m1: 'まだ漠然とした種だけなのですが、霧の港町に住む時計職人の懐中時計がいつも17分遅れていて、その本当の理由がまだ掴めずにいます。',
      t1m2:
        'その「17分のずれ」だけで十分に静かな緊張感がありますね。最初から悲劇的で整った理由を急いで用意しなくて大丈夫です。\n\nたとえば過去の傷ではなく「日常をやり過ごすための習慣」だとしたらどうでしょう？ 港の最終汽笛が鳴ってから17分後に本当に連絡船が出航する——だから彼の時計がその目盛りを指すまでは、「まだ今日のうちに発つ余地がある」と思い込めるのかもしれません。\n\nそれとも、町全体の暗黙の約束事に結びつけてみたいですか？\n\n（モックモード返信：外部の AI モデルには接続せず、ローカルの簡易ロジックで生成されています。）',
      t2Title: '灰港町の気候と五感の空気感',
      t2m1: '湿った潮風、古い木材、温かな琥珀色のランプの対比を出しつつ、ありきたりなスチームパンクには寄せたくありません。',
      t2m2:
        '重厚なスチームパンク色を避けるなら、巨大な歯車よりも「潮風にさらされた暮らしの道具」に視線を移すのがおすすめです。ドアノブの緑青、湿気で波打った便箋、蝋引き紙に包んだ乾燥ハーブのような細部です。\n\nそうすることで装置の展示ではなく、人の呼吸が聞こえる静かな舞台になります。\n\n（モックモード返信：外部の AI モデルには接続せず、ローカルの簡易ロジックで生成されています。）',
    },
    archive: {
      userSpeaker: 'ユーザー',
      a1Title: '港町の季節感と沈黙のルール（外部インポート例）',
      a1Provider: 'Claude（外部インポート例）',
      a1Notes: '「昨日どこにいたかを尋ねない」空気感を掴む助けになった外部会話。元記録をそのまま保管。',
      a1m1: '一年中霧が立ち込める海辺の町を書きたいのですが、ホラーではなく、互いの距離を保ちながら気遣う空気を描きたいです。',
      a1m2: '「霧の向こうに誰かがいると分かりながら踏み込まない」距離感は魅力的ですね。各家の軒先に低いワット数の真鍮ランタンを吊るし、夜道を歩く人に誰かが起きていることをそっと知らせる習慣などを置けます。',
      a1m3: 'いいですね！ そして霧が濃い朝は、昨夜隣のランタンが消えていた理由をあえて聞かない暗黙の了解があるんです。',
      a2Title: 'キャラクター案：壊れた星盤を持つ旅人（外部インポート例）',
      a2Provider: 'ChatGPT（外部インポート例）',
      a2Notes: '2番目の AI 応答のみパートナーに参照を許可。元の質問は非公開のまま。',
      a2m1: 'もう方角を指せない壊れた星盤を、なぜその旅人は肌身離さず持ち歩いているのでしょう？',
      a2m2: '道を示すためではなく、ある一夜の星空をそのまま凍らせた記録だからかもしれません。壊れた瞬間、特定の場所の上空の星配置が文字盤に固定されたのです。',
      a3Title: '第一幕の冒頭：チェロの2秒の沈黙（外部インポート例）',
      a3Provider: 'Gemini（外部インポート例）',
      a3m1: '途中で2秒だけ完全に音が途切れるチェロ曲を聴きました。セリフや事件ではなく、その静寂から第一幕を始められないでしょうか。',
      a3m2: '鳴るはずだった時計台の鐘が鳴らなかった1秒や、湯沸かしが鳴っているのに誰も手を伸ばさない2秒から始めるのも効果的です。背景音が引いた瞬間、小さな仕草が際立ちます。',
    },
    preview: {
      conceptTitle: '灰港と17分遅れの刻（構想スケッチ）',
      conceptSummary:
        '一年の多くを霧と海風に包まれた港町を舞台にした物語の構想。壮大な冒険や厳密な魔法体系ではなく、未完の過去を抱えた人々がいそがない時間の隙間で交差する静かなドラマ。',
      frag1Name: '時計修理工（名前未定）',
      frag1Summary: '自分の懐中時計を17分遅らせている。穏やかで口数が少なく、工房には古い木と機械油の匂いが漂う。',
      frag2Name: '星盤を持つ旅人',
      frag2Summary: '動かなくなった真鍮の星盤を抱えて灰港町に現れる。性格はこれから模索中で、今はシルエットと小道具のみ。',
      frag3Name: '灰港町（仮称）',
      frag3Summary: '一年の八か月を湿った霧に覆われる港湾。深い軒先、控えめな真鍮の軒灯、互いの沈黙を尊重する暮らし。',
      est1: '霧のグレー、雨に濡れた石畳、暖色のランタンによる抑えた色調。派手なスチームパンク装飾は避ける。',
      est2: '濃霧の日に他人の行方を詮索しないという町の不文律。',
      und1: '17分の遅れは連絡船の時刻に合わせるためか、それとも古い約束のためか。',
      und2: '町の地下に本当に古い修道院が沈んでいるのか、確かめる必要のない噂なのか。',
      und3: '二人の主要人物が過去に面識があったかどうか。',
      q1: '第一幕がセリフなしの2秒の静寂から始まるなら、その直前にはどんな音が鳴っていたか？',
      q2: '星盤の文字盤が最後に動いたとき、どの季節の夜空を指していたか？',
    },
    cc: {
      title: '灰港ビジュアル・ボード',
      frameTitle: '第一幕の雰囲気とランドマーク',
      stickyText: '霧が桟橋を閉ざす夜は、時計修理店の小さな真鍮ランプが午前2時まで灯っている。',
      shapeText: '壊れた真鍮の星盤\n（未知の夜空で止まったまま）',
      linkedTitle: 'Messy Space から参照',
      linkedText: '港町の時計はどれも外の時刻より17分遅れている——船を待っているのか、何かを隠しているのかは誰も言わない。',
      textBoxText: '未完メモ：セリフより先に音を置く——やかんの微かな笛音、そのあと港のような2秒の静寂。',
      connLabel: '同じ夜',
    },
  },
  ko: {
    canvas: {
      sampleDocText:
        '[미분류 세계관 조각]\n' +
        '1. 조수 시계탑은 하루에 두 번만 울린다. 시간은 해가 아니라 만 안쪽의 기압 변화로 가늠한다.\n' +
        '2. 마을 사람들은 주인을 잊은 편지를 종이배로 접어 배수로와 수문에 띄워 보내곤 한다.\n' +
        '3. 아직 미정: 이 도시 아래에는 정말 더 오래된 수도원이 가라앉아 있는 걸까?',
      harborSvgCaption: '분위기 참조: 안개 낀 정박항과 낡은 등대',
      sketchSvgCaption: '인물 실루엣: 고장 난 성반을 든 야경꾼',
      note1Title: '방금 스친 장면',
      note1Content:
        '자기 회중시계를 늘 17분 느리게 맞춰 두는 시계 수리공. 누군가를 그리워해서가 아니라, 진실을 말할지 망설이기에 딱 17분이면 충분하기 때문이다.',
      img1Title: '정박항 안개 참고 이미지',
      img1Content: '해 질 녘 안개가 낀 항구 색감과 등대 불빛의 분위기. 1막 색조 기준으로 남겨둠.',
      long1Title: '잿빛항구(가칭)의 말없는 생활 습관',
      long1Content:
        '이곳은 일 년 중 여덟 달이 장마라 집집마다 처마가 유독 깊다.\n\n' +
        '주민들 사이에는 암묵적인 규칙이 있다. 길 건너 가로등이 보이지 않을 만큼 안개가 짙은 날에는 어제 어디에 갔었는지 서로 묻지 않는다.\n\n' +
        '아직 정하지 못한 점:\n' +
        '• 마을의 안개는 단순한 해안 기후일까, 봉인된 기억의 부산물일까?\n' +
        '• 주인공은 원래 여기 살던 사람일까, 마지막 연락선을 잘못 타고 발이 묶인 이방인일까?',
      img2Title: '인물 실루엣: 성반을 든 사람',
      img2Content: '이름은 아직 미정. 자신의 속내를 설명하기보다 결정적인 순간에 고장 난 황동 성반을 건넨다.',
      note2Title: '첼로 곡을 듣고 남긴 메모',
      note2Content:
        '곡 중간에 갑자기 2초 동안 완전히 정적이 흐르는데, 누군가 문밖에서 노크할지 망설이는 것 같다. 오랜만에 재회하는 첫 장면에 어울리는 공백이다.',
      doc1Title: 'worldbuilding_fragments.txt',
      doc1Content: '낡은 노트에서 옮겨 적은 세 가지 단편',
      url1Title: '고전 항해 기구 도감 참고',
      url1Content: '황동 성반과 톱니바퀴 조형 디테일을 참고하기 위한 박물관 온라인 소장품 페이지.',
    },
    chat: {
      mockModelLabel: '모의 모드 (로컬 창작 버디)',
      t1Title: '「17분 느린 시계 수리공」에 대하여',
      t1m1: '아직 흐릿한 씨앗만 있어요. 안개 낀 항구 마을의 시계 수리공이 자기 시계를 늘 17분 느리게 두는데, 그 진짜 이유가 아직 떠오르지 않네요.',
      t1m2:
        '그 17분의 시차 자체만으로도 이미 조용한 서사적 긴장이 느껴집니다. 서둘러 비극적이고 깔끔한 정답을 만들 필요는 없어요.\n\n만약 과거의 상처가 아니라 "일상을 버티기 위한 작은 습관"이라면 어떨까요? 예를 들어 항구의 마지막 뱃고동이 울리고 17분 뒤에야 실제로 배가 떠난다면, 시계가 그 눈금에 닿기 전까지는 "오늘도 아직 떠날 시간이 남아 있다"고 스스로를 속일 수 있으니까요.\n\n아니면 마을 전체의 말없는 약속과 이어 보고 싶으신가요?\n\n(모의 모드 응답: 외부 실시간 AI 모델에 연결되지 않고 로컬 프로토타입 로직으로 생성되었습니다.)',
      t2Title: '잿빛항구의 날씨와 감각적 분위기',
      t2m1: '축축한 바다 내음, 낡은 목재와 따뜻한 호박색 등불의 대비는 살리면서도 전형적인 스팀펑크 느낌은 피하고 싶어요.',
      t2m2:
        '무거운 스팀펑크 색채를 덜어내려면 거대한 톱니바퀴 대신 "바닷바람에 닳아가는 일상 물건"으로 시선을 옮겨 보세요. 문손잡이의 푸른 녹, 안개에 눅눅해진 편지지, 기름종이에 싼 말린 약초 같은 것들이요.\n\n그러면 기기 전시장처럼 보이지 않고 사람의 숨결이 닿는 고요한 공간으로 살아납니다.\n\n(모의 모드 응답: 외부 실시간 AI 모델에 연결되지 않고 로컬 프로토타입 로직으로 생성되었습니다.)',
    },
    archive: {
      userSpeaker: '사용자',
      a1Title: '항구 마을의 계절감과 침묵의 규칙 (외부 가져오기 예시)',
      a1Provider: 'Claude (외부 플랫폼 가져오기 예시)',
      a1Notes: '「어제 어디 갔는지 묻지 않는」 동네 분위기를 잡는 데 도움이 된 외부 대화. 원본 그대로 보존.',
      a1m1: '일 년 내내 안개가 끼는 바닷가 마을을 쓰고 싶은데, 공포 미스터리보다는 사람들이 적당한 거리를 지키며 서로를 살피는 느낌을 담고 싶어요.',
      a1m2: '안개 너머에 사람이 있다는 걸 알면서도 선을 넘지 않는 거리감이 참 매력적이네요. 밤늦게 걷는 사람을 위해 집집마다 문 앞에 은은한 황동 랜턴을 켜 두는 일상 습관을 넣을 수 있겠어요.',
      a1m3: '좋아요! 그리고 안개가 너무 짙은 날엔 어젯밤 이웃집 랜턴이 왜 꺼져 있었는지 묻지 않기로 하는 암묵적 규칙이 있는 거죠.',
      a2Title: '인물 스케치: 고장 난 성반을 지닌 여행자 (외부 가져오기 예시)',
      a2Provider: 'ChatGPT (외부 플랫폼 가져오기 예시)',
      a2Notes: '두 번째 AI 답변만 버디 참고용으로 읽기 허용함. 원래 질문은 비공개 유지.',
      a2m1: '더는 길을 가리킬 수 없는 고장 난 성반을 왜 그 여행자는 어디든 들고 다닐까요?',
      a2m2: '길잡이용이 아니라 특정한 밤하늘의 모습을 그대로 얼려 둔 조각이기 때문일지도 모릅니다. 멈춰 버린 순간, 어느 장소의 별자리가 눈금 위에 영원히 잠긴 셈이죠.',
      a3Title: '1막 오프닝: 첼로 곡의 2초 정적 (외부 가져오기 예시)',
      a3Provider: 'Gemini (외부 플랫폼 가져오기 예시)',
      a3m1: '방금 중간에 2초 동안 완전히 소리가 끊기는 첼로 곡을 들었어요. 대사나 사건 대신 그런 고요함으로 1막을 열 수 있을까요?',
      a3m2: '울려야 할 종탑이 울리지 않은 1초나, 주전자 물이 끓는데도 아무도 손을 뻗지 않는 2초로 시작해도 좋습니다. 배경 소음이 잦아들면 아주 작은 동작도 또렷하게 드러납니다.',
    },
    preview: {
      conceptTitle: '잿빛항구와 17분 늦은 시각 (구상 초안)',
      conceptSummary:
        '일 년 중 대부분을 짙은 안개와 바닷바람이 감싸는 항구 마을을 배경으로 한 이야기 구상. 거대한 모험이나 복잡한 마법 체계보다, 각자 끝맺지 못한 과거를 지닌 인물들이 느슨한 시간의 틈에서 스치고 머무는 순간을 다룬다.',
      frag1Name: '시계 수리공 (이름 미정)',
      frag1Summary: '자기 회중시계를 17분 느리게 둔다. 차분하고 말수가 적으며 작업실에는 오래된 나무와 기계 기름 냄새가 밴다.',
      frag2Name: '성반을 든 여행자',
      frag2Summary: '멈춰 선 황동 성반을 안고 잿빛항구에 들어온다. 성격은 아직 탐색 중이며 실루엣과 소지품 이미지만 잡혀 있다.',
      frag3Name: '잿빛항구 (가칭)',
      frag3Summary: '일 년 중 여덟 달이 습한 안개로 덮이는 만. 깊은 처마와 낮은 밝기의 황동 등불, 서로의 침묵을 존중하는 이웃들.',
      est1: '안개 회색, 빗물에 젖은 석판, 따뜻한 호박색 불빛의 절제된 색감. 요란한 스팀펑크 장식은 배제.',
      est2: '안개 짙은 날 서로의 행선지를 묻지 않는 마을의 불문율.',
      und1: '17분의 시차는 마지막 연락선을 기다리기 위함일까, 오래된 약속 때문일까?',
      und2: '마을 아래에 정말 가라앉은 옛 수도원이 있을까, 아니면 확인되지 않은 소문일 뿐일까?',
      und3: '두 주요 인물이 과거에 서로 만난 적이 있는지 여부.',
      q1: '1막이 대사 없이 2초의 정적으로 열린다면, 그 고요함 직전에는 어떤 소리가 울리고 있었을까?',
      q2: '성반이 마지막으로 회전했을 때 눈금은 어느 계절의 밤하늘을 가리키고 있었을까?',
    },
    cc: {
      title: '잿빛항구 비주얼 스케치보드',
      frameTitle: '1막 분위기 및 주요 장소',
      stickyText: '해무가 부두를 덮는 날이면 시계방의 작은 황동 램프가 새벽 두 시까지 켜져 있다.',
      shapeText: '고장 난 황동 성반\n(알 수 없는 밤하늘에 멈춰 있음)',
      linkedTitle: 'Messy Space에서 연결됨',
      linkedText: '항구 마을의 시계는 모두 바깥세상보다 17분 느리게 간다. 배를 기다리는 건지 무언가를 숨기는 건지 아무도 말하지 않는다.',
      textBoxText: '미완 메모: 대사보다 소리를 먼저 두기 — 주전자의 희미한 휘파람 소리, 그 뒤로 항구 같은 2초의 정적.',
      connLabel: '같은 밤',
    },
  },
};

const DEMO_SPACE_TEXT: Record<AppLanguage, { title: string; description: string }> = {
  en: {
    title: 'Ashharbor Inspiration Space',
    description: 'Rough sparks, mood images, and unsorted notes.',
  },
  'zh-TW': {
    title: '灰港靈感空間',
    description: '隨手記下的點子、氛圍圖與尚未整理的零散片段。',
  },
  'zh-CN': {
    title: '灰港靈感空間',
    description: '隨手記下的點子、氛圍圖與尚未整理的零散片段。',
  },
  ja: {
    title: '灰港インスピレーション空間',
    description: '思いついた断片、雰囲気画像、未整理のメモ。',
  },
  ko: {
    title: '잿빛항구 영감 공간',
    description: '떠오른 조각, 분위기 이미지, 정리되지 않은 메모.',
  },
};

export function createDemoMessySpaces(language: AppLanguage = 'zh-TW'): MessySpaceDoc[] {
  const now = Date.now();
  const pack = DEMO_SPACE_TEXT[language] ?? DEMO_SPACE_TEXT['zh-TW'];
  return [
    {
      id: DEFAULT_SPACE_ID,
      title: pack.title,
      description: pack.description,
      createdAt: now - 86400000 * 3,
      updatedAt: now - 3600000,
      origin: 'demo',
    },
  ];
}

export function localizeDemoMessySpaces(
  spaces: MessySpaceDoc[],
  language: AppLanguage
): MessySpaceDoc[] {
  const target = DEMO_SPACE_TEXT[language] ?? DEMO_SPACE_TEXT['zh-TW'];
  const allTitles = Object.values(DEMO_SPACE_TEXT).map((d) => d.title);
  const allDescs = Object.values(DEMO_SPACE_TEXT).map((d) => d.description);
  return spaces.map((sp) => {
    if (sp.origin === 'user' || sp.origin === 'imported' || sp.id !== DEFAULT_SPACE_ID) {
      return sp;
    }
    const titleMatches = allTitles.includes(sp.title);
    const descMatches = !sp.description || allDescs.includes(sp.description);
    if (!titleMatches && !descMatches) {
      return { ...sp, origin: 'user' };
    }
    return {
      ...sp,
      origin: 'demo',
      title: titleMatches ? target.title : sp.title,
      description: descMatches ? target.description : sp.description,
    };
  });
}

export function createDemoCanvasItems(language: AppLanguage = 'zh-TW'): CanvasItem[] {
  const now = Date.now();
  const pack = (DEMO_PACKS[language] ?? DEMO_PACKS['zh-TW']).canvas;
  const harborSvg = buildHarborMoodboardSvg(pack.harborSvgCaption);
  const sketchSvg = buildCharacterSilhouetteSvg(pack.sketchSvgCaption);

  return [
    {
      id: 'canvas_demo_note_1',
      spaceId: DEFAULT_SPACE_ID,
      type: 'note',
      origin: 'demo',
      title: pack.note1Title,
      content: pack.note1Content,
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
      spaceId: DEFAULT_SPACE_ID,
      type: 'image',
      origin: 'demo',
      title: pack.img1Title,
      content: pack.img1Content,
      fileName: 'harbor_fog_reference.svg',
      mimeType: 'image/svg+xml',
      blob: svgStringToImageBlob(harborSvg),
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
      spaceId: DEFAULT_SPACE_ID,
      type: 'long_note',
      origin: 'demo',
      title: pack.long1Title,
      content: pack.long1Content,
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
      spaceId: DEFAULT_SPACE_ID,
      type: 'image',
      origin: 'demo',
      title: pack.img2Title,
      content: pack.img2Content,
      fileName: 'character_silhouette_sketch.svg',
      mimeType: 'image/svg+xml',
      blob: svgStringToImageBlob(sketchSvg),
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
      spaceId: DEFAULT_SPACE_ID,
      type: 'note',
      origin: 'demo',
      title: pack.note2Title,
      content: pack.note2Content,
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
      spaceId: DEFAULT_SPACE_ID,
      type: 'document',
      origin: 'demo',
      title: pack.doc1Title,
      content: pack.doc1Content,
      fileName: 'worldbuilding_fragments.txt',
      mimeType: 'text/plain',
      fileSize: pack.sampleDocText.length,
      textPreview: pack.sampleDocText,
      blob: new Blob([pack.sampleDocText], { type: 'text/plain;charset=utf-8' }),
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
      spaceId: DEFAULT_SPACE_ID,
      type: 'url',
      origin: 'demo',
      title: pack.url1Title,
      content: pack.url1Content,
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
  const pack = (DEMO_PACKS[language] ?? DEMO_PACKS['zh-TW']).chat;

  return [
    {
      id: 'thread_demo_1',
      origin: 'demo',
      title: pack.t1Title,
      createdAt: now - 3600000 * 3,
      updatedAt: now - 1200000,
      isArchived: false,
      messages: [
        {
          id: 'msg_1',
          origin: 'demo',
          role: 'user',
          content: pack.t1m1,
          createdAt: now - 3600000 * 3,
        },
        {
          id: 'msg_2',
          origin: 'demo',
          role: 'assistant',
          isSimulated: true,
          responseMode: 'mock',
          modelLabel: pack.mockModelLabel,
          content: pack.t1m2,
          createdAt: now - 3600000 * 2.9,
        },
      ],
    },
    {
      id: 'thread_demo_2',
      origin: 'demo',
      title: pack.t2Title,
      createdAt: now - 86400000,
      updatedAt: now - 82800000,
      isArchived: false,
      messages: [
        {
          id: 'msg_2_1',
          origin: 'demo',
          role: 'user',
          content: pack.t2m1,
          createdAt: now - 86400000,
        },
        {
          id: 'msg_2_2',
          origin: 'demo',
          role: 'assistant',
          isSimulated: true,
          responseMode: 'mock',
          modelLabel: pack.mockModelLabel,
          content: pack.t2m2,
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
  const pack = (DEMO_PACKS[language] ?? DEMO_PACKS['zh-TW']).archive;

  return [
    {
      id: 'archive_demo_1',
      schemaVersion: 2,
      origin: 'demo',
      title: pack.a1Title,
      createdAt: now - 86400000 * 5,
      updatedAt: now - 86400000 * 5,
      importedAt: now - 86400000 * 4,
      sourcePlatform: 'claude',
      originalFormat: 'json',
      isStarred: true,
      isArchived: false,
      providerMeta: {
        category: 'commercial_api',
        providerName: pack.a1Provider,
        modelLabel: 'External Transcript Import',
      },
      readPermissions: {
        conn_local_slot: true,
      },
      buddyAccess: {
        allowWholeConversation: true,
        messagePermissions: {},
      },
      userNotes: pack.a1Notes,
      rawMessages: [
        {
          id: 'arch_1_m1',
          role: 'user',
          speakerName: pack.userSpeaker,
          timestamp: now - 86400000 * 5,
          content: pack.a1m1,
        },
        {
          id: 'arch_1_m2',
          role: 'assistant',
          speakerName: 'Claude',
          timestamp: now - 86400000 * 5 + 60000,
          content: pack.a1m2,
        },
        {
          id: 'arch_1_m3',
          role: 'user',
          speakerName: pack.userSpeaker,
          timestamp: now - 86400000 * 5 + 180000,
          content: pack.a1m3,
        },
      ],
    },
    {
      id: 'archive_demo_2',
      schemaVersion: 2,
      origin: 'demo',
      title: pack.a2Title,
      createdAt: now - 86400000 * 2,
      updatedAt: now - 86400000 * 2,
      importedAt: now - 86400000 * 2,
      sourcePlatform: 'chatgpt',
      originalFormat: 'json',
      isStarred: false,
      isArchived: false,
      providerMeta: {
        category: 'commercial_api',
        providerName: pack.a2Provider,
        modelLabel: 'ChatGPT Export',
      },
      readPermissions: {},
      buddyAccess: {
        allowWholeConversation: false,
        messagePermissions: {
          arch_2_m2: true,
        },
      },
      userNotes: pack.a2Notes,
      rawMessages: [
        {
          id: 'arch_2_m1',
          role: 'user',
          speakerName: pack.userSpeaker,
          timestamp: now - 86400000 * 2,
          content: pack.a2m1,
        },
        {
          id: 'arch_2_m2',
          role: 'assistant',
          speakerName: 'ChatGPT',
          timestamp: now - 86400000 * 2 + 45000,
          content: pack.a2m2,
        },
      ],
    },
    {
      id: 'archive_demo_3',
      schemaVersion: 2,
      origin: 'demo',
      title: pack.a3Title,
      createdAt: now - 3600000 * 14,
      updatedAt: now - 3600000 * 14,
      importedAt: now - 3600000 * 12,
      sourcePlatform: 'gemini',
      originalFormat: 'txt',
      isStarred: true,
      isArchived: false,
      providerMeta: {
        category: 'commercial_api',
        providerName: pack.a3Provider,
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
          speakerName: pack.userSpeaker,
          timestamp: now - 3600000 * 14,
          content: pack.a3m1,
        },
        {
          id: 'arch_3_m2',
          role: 'assistant',
          speakerName: 'Gemini',
          timestamp: now - 3600000 * 14 + 50000,
          content: pack.a3m2,
        },
      ],
    },
  ];
}

export function createDemoCreativePreview(
  language: AppLanguage = 'zh-TW'
): CreativePreviewData {
  const pack = (DEMO_PACKS[language] ?? DEMO_PACKS['zh-TW']).preview;
  return {
    id: 'preview_main',
    origin: 'demo',
    templateKind: 'story_showcase',
    canonKind: 'main_canon',
    conceptTitle: pack.conceptTitle,
    conceptSummary: pack.conceptSummary,
    fragments: [
      {
        id: 'frag_1',
        origin: 'demo',
        kind: 'character',
        name: pack.frag1Name,
        summary: pack.frag1Summary,
      },
      {
        id: 'frag_2',
        origin: 'demo',
        kind: 'character',
        name: pack.frag2Name,
        summary: pack.frag2Summary,
      },
      {
        id: 'frag_3',
        origin: 'demo',
        kind: 'world',
        name: pack.frag3Name,
        summary: pack.frag3Summary,
      },
    ],
    establishedItems: [
      { id: 'est_1', origin: 'demo', text: pack.est1 },
      { id: 'est_2', origin: 'demo', text: pack.est2 },
    ],
    undecidedItems: [
      { id: 'und_1', origin: 'demo', text: pack.und1 },
      { id: 'und_2', origin: 'demo', text: pack.und2 },
      { id: 'und_3', origin: 'demo', text: pack.und3 },
    ],
    openQuestions: [
      { id: 'q_1', origin: 'demo', text: pack.q1 },
      { id: 'q_2', origin: 'demo', text: pack.q2 },
    ],
    linkedCanvasItemIds: ['canvas_demo_image_1', 'canvas_demo_image_2', 'canvas_demo_long_1'],
    updatedAt: Date.now() - 3600000,
  };
}

export function createDemoCreativeCanvases(
  language: AppLanguage = 'zh-TW'
): CreativeCanvasDoc[] {
  const now = Date.now();
  const pack = (DEMO_PACKS[language] ?? DEMO_PACKS['zh-TW']).cc;

  return [
    {
      id: 'cc_demo_harbor',
      origin: 'demo',
      title: pack.title,
      background: 'dotted',
      viewport: { x: 40, y: 30, zoom: 1 },
      createdAt: now - 86400000 * 2,
      updatedAt: now - 3600000 * 4,
      elements: [
        {
          id: 'cc_el_frame_1',
          kind: 'frame',
          title: pack.frameTitle,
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
          text: pack.stickyText,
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
          text: pack.shapeText,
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
          title: pack.linkedTitle,
          text: pack.linkedText,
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
          text: pack.textBoxText,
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
          label: pack.connLabel,
          zIndex: 2,
        },
      ],
    },
  ];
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
  const mapsByLang = ALL_LANGUAGES.map((lang) => ({
    lang,
    map: new Map(createDemoCanvasItems(lang).map((it) => [it.id, it])),
  }));
  const targetMap = (mapsByLang.find((m) => m.lang === language) ?? mapsByLang[0]).map;

  return items.map((item) => {
    if (item.origin === 'user' || item.origin === 'imported') {
      return item;
    }

    const targetTpl = targetMap.get(item.id);
    if (!targetTpl) {
      return item.origin ? item : { ...item, origin: 'user' };
    }

    const knownTpls = mapsByLang
      .map((m) => m.map.get(item.id))
      .filter((t): t is CanvasItem => Boolean(t));

    const matchesAnyDemo = knownTpls.some(
      (tpl) =>
        item.title === tpl.title &&
        item.content === tpl.content &&
        (item.url ?? '') === (tpl.url ?? '') &&
        (item.textPreview ?? '') === (tpl.textPreview ?? '')
    );

    if (!matchesAnyDemo) {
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
  const mapsByLang = ALL_LANGUAGES.map((lang) => ({
    lang,
    map: new Map(createDemoChatThreads(lang).map((t) => [t.id, t])),
  }));
  const targetMap = (mapsByLang.find((m) => m.lang === language) ?? mapsByLang[0]).map;

  return threads.map((thread) => {
    if (thread.origin === 'user') {
      return thread;
    }

    const targetTpl = targetMap.get(thread.id);
    if (!targetTpl) {
      return thread.origin ? thread : { ...thread, origin: 'user' };
    }

    const knownTpls = mapsByLang
      .map((m) => m.map.get(thread.id))
      .filter((t): t is ChatThread => Boolean(t));

    const isDefaultTitle =
      !thread.isTitleEdited && knownTpls.some((tpl) => thread.title === tpl.title);
    const nextTitle = isDefaultTitle ? targetTpl.title : thread.title;

    const targetMsgMap = new Map(targetTpl.messages.map((m) => [m.id, m]));

    const nextMessages = thread.messages.map((msg) => {
      if (msg.origin === 'user') return msg;
      const targetMsg = targetMsgMap.get(msg.id);
      if (!targetMsg) {
        return msg.origin ? msg : { ...msg, origin: 'user' as const };
      }

      const matchesAnyDemoMsg = knownTpls.some((tpl) =>
        tpl.messages.some((m) => m.id === msg.id && m.content === msg.content)
      );

      if (matchesAnyDemoMsg) {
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
  const mapsByLang = ALL_LANGUAGES.map((lang) => ({
    lang,
    map: new Map(createDemoArchiveRecords(lang).map((r) => [r.id, r])),
  }));
  const targetMap = (mapsByLang.find((m) => m.lang === language) ?? mapsByLang[0]).map;

  return records.map((rec) => {
    if (rec.origin === 'imported' || rec.origin === 'user') {
      return rec;
    }

    const targetTpl = targetMap.get(rec.id);
    if (!targetTpl) {
      return rec.origin ? rec : { ...rec, origin: 'imported' };
    }

    const knownTpls = mapsByLang
      .map((m) => m.map.get(rec.id))
      .filter((r): r is ArchiveRecord => Boolean(r));

    const nextTitle = knownTpls.some((tpl) => rec.title === tpl.title)
      ? targetTpl.title
      : rec.title;

    const nextProviderName = knownTpls.some(
      (tpl) => rec.providerMeta.providerName === tpl.providerMeta.providerName
    )
      ? targetTpl.providerMeta.providerName
      : rec.providerMeta.providerName;

    const currentNotes = rec.userNotes ?? '';
    const nextUserNotes = knownTpls.some((tpl) => currentNotes === (tpl.userNotes ?? ''))
      ? targetTpl.userNotes
      : rec.userNotes;

    const targetMsgMap = new Map(targetTpl.rawMessages.map((m) => [m.id, m]));

    const nextRawMessages = rec.rawMessages.map((msg) => {
      const targetMsg = targetMsgMap.get(msg.id);
      if (!targetMsg) return msg;

      const knownMsgs = knownTpls
        .map((tpl) => tpl.rawMessages.find((m) => m.id === msg.id))
        .filter((m): m is NonNullable<typeof m> => Boolean(m));

      if (!knownMsgs.some((km) => km.content === msg.content)) {
        return msg;
      }

      const nextSpeaker = knownMsgs.some(
        (km) => (msg.speakerName ?? '') === (km.speakerName ?? '')
      )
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

  const allTpls = ALL_LANGUAGES.map((lang) => ({
    lang,
    tpl: createDemoCreativePreview(lang),
  }));
  const targetTpl = (allTpls.find((t) => t.lang === language) ?? allTpls[0]).tpl;
  const editedFields = preview.userEditedFields ?? [];

  const nextConceptTitle =
    !editedFields.includes('conceptTitle') &&
    allTpls.some((t) => preview.conceptTitle === t.tpl.conceptTitle)
      ? targetTpl.conceptTitle
      : preview.conceptTitle;

  const nextConceptSummary =
    !editedFields.includes('conceptSummary') &&
    allTpls.some((t) => preview.conceptSummary === t.tpl.conceptSummary)
      ? targetTpl.conceptSummary
      : preview.conceptSummary;

  const targetFragMap = new Map(targetTpl.fragments.map((f) => [f.id, f]));

  const nextFragments = preview.fragments.map((frag) => {
    if (frag.origin === 'user') return frag;
    const targetF = targetFragMap.get(frag.id);
    if (!targetF) {
      return frag.origin ? frag : { ...frag, origin: 'user' as const };
    }

    const knownFrags = allTpls
      .map((t) => t.tpl.fragments.find((f) => f.id === frag.id))
      .filter((f): f is NonNullable<typeof f> => Boolean(f));

    const nameMatchesDemo = knownFrags.some((f) => frag.name === f.name);
    const summaryMatchesDemo = knownFrags.some((f) => frag.summary === f.summary);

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
    key: 'establishedItems' | 'undecidedItems' | 'openQuestions'
  ) => {
    const targetMap = new Map(targetTpl[key].map((i) => [i.id, i]));

    return items.map((item) => {
      if (item.origin === 'user') return item;
      const targetIt = targetMap.get(item.id);
      if (!targetIt) {
        return item.origin ? item : { ...item, origin: 'user' as const };
      }
      const matchesAny = allTpls.some((t) =>
        t.tpl[key].some((x) => x.id === item.id && x.text === item.text)
      );
      if (matchesAny) {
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
    establishedItems: localizeItemList(preview.establishedItems, 'establishedItems'),
    undecidedItems: localizeItemList(preview.undecidedItems, 'undecidedItems'),
    openQuestions: localizeItemList(preview.openQuestions, 'openQuestions'),
  };
}

export function localizeDemoCreativeCanvases(
  canvases: CreativeCanvasDoc[],
  language: AppLanguage
): CreativeCanvasDoc[] {
  const mapsByLang = ALL_LANGUAGES.map((lang) => ({
    lang,
    map: new Map(createDemoCreativeCanvases(lang).map((c) => [c.id, c])),
  }));
  const targetMap = (mapsByLang.find((m) => m.lang === language) ?? mapsByLang[0]).map;

  return canvases.map((canvas) => {
    if (canvas.origin === 'user' || canvas.origin === 'imported') {
      return canvas;
    }

    const targetTpl = targetMap.get(canvas.id);
    if (!targetTpl) {
      return canvas.origin ? canvas : { ...canvas, origin: 'user' };
    }

    const knownTpls = mapsByLang
      .map((m) => m.map.get(canvas.id))
      .filter((c): c is CreativeCanvasDoc => Boolean(c));

    const titleMatchesDemo = knownTpls.some((tpl) => canvas.title === tpl.title);
    const nextTitle = titleMatchesDemo ? targetTpl.title : canvas.title;

    const targetElMap = new Map(targetTpl.elements.map((e) => [e.id, e]));
    const nextElements = canvas.elements.map((el) => {
      const targetEl = targetElMap.get(el.id);
      if (!targetEl) return el;

      const knownEls = knownTpls
        .map((tpl) => tpl.elements.find((e) => e.id === el.id))
        .filter((e): e is NonNullable<typeof e> => Boolean(e));

      const textMatches = knownEls.some((ke) => (el.text ?? '') === (ke.text ?? ''));
      const titleMatches = knownEls.some((ke) => (el.title ?? '') === (ke.title ?? ''));

      if (!textMatches && !titleMatches) return el;

      return {
        ...el,
        text: textMatches ? targetEl.text : el.text,
        title: titleMatches ? targetEl.title : el.title,
      };
    });

    const targetConnMap = new Map(targetTpl.connections.map((c) => [c.id, c]));
    const nextConnections = canvas.connections.map((conn) => {
      const targetC = targetConnMap.get(conn.id);
      if (!targetC) return conn;

      const knownConns = knownTpls
        .map((tpl) => tpl.connections.find((c) => c.id === conn.id))
        .filter((c): c is NonNullable<typeof c> => Boolean(c));

      const labelMatches = knownConns.some((kc) => (conn.label ?? '') === (kc.label ?? ''));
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
