import { AppLanguage, ChatAttachment, ChatMessage } from '../types/models';

/**
 * Simulated creative buddy responder for v1 prototype.
 * Does NOT call any external AI API and clearly identifies itself as simulated.
 */

interface MockBuddyPack {
  joiner: string;
  reflectivePrompts: string[];
  imageNote: (names: string) => string;
  docNote: (names: string) => string;
  characterRegex: RegExp;
  characterReply: string;
  worldRegex: RegExp;
  worldReply: string;
  musicRegex: RegExp;
  musicReply: string;
  messyRegex: RegExp;
  messyReply: string;
  aboutPrefix: (snippet: string) => string;
  mediaOnlyReply: string;
  footer: string;
}

const PACKS: Record<AppLanguage, MockBuddyPack> = {
  en: {
    joiner: ', ',
    reflectivePrompts: [
      'There is a vivid atmosphere here. Before turning it into fixed lore, what comes to mind first — its scent, the light, or the silence of someone standing there?',
      'This idea still carries an intentional blur, which is a great place to start. What is the one thing this character (or place) least wants anyone else to know right now?',
      'No need to decide whether it makes logical sense yet. Inside this world, does this fragment feel more like an old legend or an ordinary street corner people pass every day?',
      'We can stay right here where things are still unanswered. If you lingered on one tiny detail for three more seconds, where would you move the camera?',
      'This thought subtly echoes the scattered notes you already have. Do they share a cause-and-effect link, or just the same kind of solitude?',
    ],
    imageNote: (names) =>
      `I see you attached image reference(s) (${names}). Visual cues like this work great sitting on the canvas as mood references without rushing to turn them into structured entries.`,
    docNote: (names) => `I also received your attached document(s) (${names}).`,
    characterRegex: /character|protagonist|person|hero|name|personality/i,
    characterReply:
      'Early on, what makes a character memorable is rarely their biography — it is the small habit they keep when nobody is watching.\n\n' +
      'Does this person carry a contradiction they cannot quite explain themselves? For instance, claiming not to care while still keeping a worn keepsake.',
    worldRegex: /world|city|map|port|weather|climate|time|history|rule|setting|lore/i,
    worldReply:
      'When building a world, you do not have to fill in the whole map or timeline at once. Often, knowing what weather people dread most or what sound fills the street at 6 PM is enough for the place to come alive.\n\n' +
      'What is one thing locals take completely for granted here that would immediately feel uncanny to an outsider?',
    musicRegex: /music|song|melody|rhythm|sound|audio/i,
    musicReply:
      'Inspiration sparked by sound or music is usually very honest because it sets the emotional temperature before plot details catch up.\n\n' +
      'If this melody were playing behind a scene right now, is the person in frame arriving, waiting, or about to leave?',
    messyRegex: /messy|confused|stuck|lost|scatter|don't know|idk/i,
    messyReply:
      'Being messy is completely fine — nothing needs to be tidy before you begin.\n\n' +
      'Keep just one line you would refuse to delete right now. Let the other fragments collide in Messy Space, and we can look at whichever corner makes you curious.',
    aboutPrefix: (snippet) => `About "${snippet}":`,
    mediaOnlyReply:
      'This material already carries a distinct mood. Would you like to sketch a scene around it, trace a character silhouette, or just talk through your first impression?',
    footer:
      '(Mock Mode Reply: Generated locally by the prototype buddy responder — not connected to a live external AI model.)',
  },
  'zh-TW': {
    joiner: '、',
    reflectivePrompts: [
      '這個畫面感很有意思。如果先不急著把它定義成正式設定，你最先想到的是它的氣味、光線，還是某個人站在那裡時的沉默？',
      '聽起來這段想法還帶著一點刻意留下的模糊感——這其實很好。這個角色（或場景）現在最不想讓別人知道的事情是什麼？',
      '先不用急著決定它合不合理。如果把這個片段放進同一個世界裡，它比較像是「很久以前發生過的傳說」，還是「每天都會經過的街角」？',
      '我們可以就停在這個還沒有答案的地方。若要你挑一個細節再往深處看三秒鐘，你會把鏡頭拉近到哪裡？',
      '這個念頭跟前面那些散落的筆記好像有一點微妙的呼應。你覺得它們之間是「因果關係」，還是只是剛好共享同一種孤獨感？',
    ],
    imageNote: (names) =>
      `我看到你附上了圖片參考（${names}）。這類視覺線索很適合先留在畫布上慢慢發酵，不用急著翻譯成文字條目。`,
    docNote: (names) => `我也收到你附加的文件（${names}）。`,
    characterRegex: /角色|主角|人物|他|她|名字|性格/,
    characterReply:
      '在角色剛成形的階段，往往不是履歷表最吸引人，而是他「在沒人看著的時候會怎麼做」的小習慣。\n\n' +
      '你覺得這個人身上有沒有一個連他自己都解釋不清楚的矛盾？例如嘴上說不在乎，手裡卻一直留著某樣舊東西。',
    worldRegex: /世界|城市|地圖|港|氣候|時間|歷史|規則|設定/,
    worldReply:
      '建構世界觀時，不必一次把地圖跟編年史都填滿。有時候只要確定「這裡的人最怕什麼天氣」或「傍晚六點鐘街上會發生什麼聲音」，整個地方就會自己站起來。\n\n' +
      '在這個地方裡，有沒有什麼是居民已經習以為常、但外來者第一眼會覺得不對勁的事？',
    musicRegex: /音樂|歌|旋律|節奏|聲音/,
    musicReply:
      '從聲音或音樂抓出來的靈感通常很誠實，因為它先決定了情緒溫度，才輪到情節跟上。\n\n' +
      '如果把你現在想到的這段旋律當成某個場景的背景音，畫面裡的人正在移動，還是正準備離開？',
    messyRegex: /不知道|混亂|卡住|好亂|沒頭緒|散/,
    messyReply:
      '混亂完全沒關係，本來就不需要先整理好才能開始。\n\n' +
      '你現在手邊只要留下一句「最捨不得刪掉的話」就夠了。剩下的碎片就先讓它們留在 Messy Space 裡互相碰撞，我們挑其中最讓你好奇的那一角聊聊就好。',
    aboutPrefix: (snippet) => `關於你提到的「${snippet}」：`,
    mediaOnlyReply:
      '這份素材本身就帶有很強的氛圍。你想先從這裡延伸出一段場景草稿、一個角色的剪影，還是單純聊聊它給你的第一感覺？',
    footer: '（模擬模式回覆：此回應由本地原型邏輯產生，尚未連接真實人工智慧服務。）',
  },
  'zh-CN': {
    joiner: '、',
    reflectivePrompts: [
      '这个画面感很有意思。如果先不急着把它定义成正式设定，你最先想到的是它的气味、光线，还是某个人站在那里时的沉默？',
      '听起来这段想法还带着一点刻意留下的模糊感——这其实很好。这个角色（或场景）现在最不想让别人知道的事情是什么？',
      '先不用急着决定它合不合理。如果把这个片段放进同一个世界里，它比较像是“很久以前发生过的传说”，还是“每天都会经过的街角”？',
      '我们可以就停在这个还没有答案的地方。如果要你挑一个细节再往深处看三秒钟，你会把镜头拉近到哪里？',
      '这个念头跟前面那些散落的笔记好像有一点微妙的呼应。你觉得它们之间是“因果关系”，还是只是刚好共享同一种孤独感？',
    ],
    imageNote: (names) =>
      `我看到你附上了图片参考（${names}）。这类视觉线索很适合先留在画布上慢慢发酵，不用急着翻译成文字条目。`,
    docNote: (names) => `我也收到你附加的文档（${names}）。`,
    characterRegex: /角色|主角|人物|他|她|名字|性格/,
    characterReply:
      '在角色刚成形的阶段，往往不是履历表最吸引人，而是他“在没人看着的时候会怎么做”的小习惯。\n\n' +
      '你觉得这个人身上有没有一个连他自己都解释不清楚的矛盾？例如嘴上说不在乎，手里却一直留着某样旧东西。',
    worldRegex: /世界|城市|地图|港|气候|时间|历史|规则|设定/,
    worldReply:
      '构建世界观时，不必一次把地图和编年史都填满。有时候只要确定“这里的人最怕什么天气”或“傍晚六点钟街上会发生什么声音”，整个地方就会自己立起来。\n\n' +
      '在这个地方里，有没有什么是居民已经习以为常、但外来者第一眼会觉得不对劲的事？',
    musicRegex: /音乐|歌|旋律|节奏|声音/,
    musicReply:
      '从声音或音乐抓出来的灵感通常很诚实，因为它先决定了情绪温度，才轮到情节跟上。\n\n' +
      '如果把你现在想到的这段旋律当成某个场景的背景音，画面里的人正在移动，还是正准备离开？',
    messyRegex: /不知道|混乱|卡住|好乱|没头绪|散/,
    messyReply:
      '混乱完全没关系，本来就不需要先整理好才能开始。\n\n' +
      '你现在手边只要留下一句“最舍不得删掉的话”就够了。剩下的碎片就先让它们留在 Messy Space 里互相碰撞，我们挑其中最让你好奇的那一角聊聊就好。',
    aboutPrefix: (snippet) => `关于你提到的“${snippet}”：`,
    mediaOnlyReply:
      '这份素材本身就带有很强的氛围。你想先从这里延伸出一段场景草稿、一个角色的剪影，还是单纯聊聊它给你的第一感觉？',
    footer: '（模拟模式回复：此回复由本地原型逻辑生成，尚未连接真实人工智能服务。）',
  },
  ja: {
    joiner: '・',
    reflectivePrompts: [
      'とても情景が浮かぶアイデアですね。正式な設定として固める前に、まず思い浮かぶのは香りでしょうか、光でしょうか、それともそこに立つ誰かの沈黙でしょうか？',
      'まだ意図的に曖昧な余白が残っていて、とても良い出発点だと思います。このキャラクター（または場所）が今いちばん他人に知られたくないことは何でしょう？',
      'まだ辻褄が合うかどうかは決めなくて大丈夫です。この断片は同じ世界の中で「昔から語られる伝説」と「毎日通り過ぎる街角」のどちらに近いと感じますか？',
      '答えがまだ出ていないこの場所にとどまってみましょう。細部をあと3秒だけ覗き込むとしたら、カメラをどこに寄せますか？',
      'この発想は先ほどの散らばったメモとも微妙に響き合っていますね。それらの間にあるのは因果関係でしょうか、それとも同じ孤独感の共有でしょうか？',
    ],
    imageNote: (names) =>
      `画像リファレンス（${names}）を確認しました。こうした視覚的な手がかりは、無理に文章化せずキャンバスに置いたまま発酵させるのが効果的です。`,
    docNote: (names) => `添付されたドキュメント（${names}）も受け取りました。`,
    characterRegex: /キャラ|キャラクター|人物|主人公|名前|性格/,
    characterReply:
      'キャラクターが形になり始めたばかりの時期は、立派な経歴よりも「誰も見ていないときに無意識にしてしまう小さな癖」がいちばん印象に残ります。\n\n' +
      'この人物には、本人にもうまく説明できない矛盾があるでしょうか？ たとえば口では気にしないと言いながら、古い品物を手放せない、といったようなことです。',
    worldRegex: /世界|街|都市|地図|港|天気|気候|時間|歴史|ルール|設定/,
    worldReply:
      '世界観を組み立てるとき、最初から地図や年表をすべて埋める必要はありません。「そこの住人が一番苦手とする天気」や「夕方6時に通りで聞こえる音」が決まるだけでも、場所の空気は立ち上がってきます。\n\n' +
      'この土地では住民にとって当たり前なのに、よそ者が最初に見たら思わず違和感を覚える習慣はありますか？',
    musicRegex: /音楽|曲|メロディ|リズム|音|声/,
    musicReply:
      '音や音楽から立ち上がる着想は、物語の展開より先に感情の温度を決めてくれるので、とても正直な手掛かりになります。\n\n' +
      'いま思い浮かべた旋律が場面の背景に流れているとしたら、画面の中の人物は到着したところですか、待っているところですか、それとも去ろうとしていますか？',
    messyRegex: /わからない|混乱|詰まっ|散らかっ|まとまら/,
    messyReply:
      '散らかっていてまったく問題ありません。始める前にすべてを整頓する必要はないのです。\n\n' +
      '今はいちばん消したくない一文だけ手元に残してみてください。ほかの断片は Messy Space の中で自由にぶつけ合いながら、いちばん気になる角から話してみましょう。',
    aboutPrefix: (snippet) => `「${snippet}」について：`,
    mediaOnlyReply:
      'この素材そのものがすでに強い空気をまとっていますね。ここから短い場面の草稿を広げてみますか？ それとも人物のシルエットや第一印象を話してみましょうか？',
    footer: '（モックモード返信：外部の AI モデルには接続せず、ローカルの簡易ロジックで生成されています。）',
  },
  ko: {
    joiner: ', ',
    reflectivePrompts: [
      '분위기가 생생하게 느껴지네요. 공식 설정으로 굳히기 전에 가장 먼저 떠오르는 것은 냄새인가요, 빛의 결인가요, 아니면 그 자리에 서 있는 누군가의 침묵인가요?',
      '아직 의도적인 흐릿함이 남아 있어서 아주 좋은 출발점이에요. 이 인물(또는 장소)이 지금 다른 사람에게 가장 들키고 싶지 않은 한 가지는 무엇일까요?',
      '앞뒤가 맞는지부터 따질 필요는 없어요. 이 세계 안에서 이 조각은 "오래된 전설"에 가깝나요, 아니면 사람들이 매일 지나치는 평범한 골목에 가깝나요?',
      '아직 답이 정해지지 않은 이 지점에 잠시 머물러 보죠. 아주 작은 디테일 하나를 3초만 더 바라본다면 카메라를 어디로 가까이 당기시겠어요?',
      '이 생각이 아까 적어 두신 흩어진 메모들과 미묘하게 울림을 주고 있네요. 둘 사이는 인과관계일까요, 아니면 같은 결의 고독을 나누고 있을 뿐일까요?',
    ],
    imageNote: (names) =>
      `이미지 참고 자료(${names})를 함께 올려주셨네요. 이런 시각적 단서는 성급히 글로 정리하기보다 캔버스 위에 그대로 올려두고 천천히 익히는 편이 좋습니다.`,
    docNote: (names) => `첨부해 주신 문서(${names})도 함께 확인했습니다.`,
    characterRegex: /인물|캐릭터|주인공|사람|이름|성격/,
    characterReply:
      '인물이 막 형태를 잡기 시작할 때는 거창한 이력서보다 "아무도 보지 않을 때 무심코 하는 작은 버릇"이 훨씬 오래 기억에 남습니다.\n\n' +
      '이 인물에게는 스스로도 설명하기 어려운 모순이 있을까요? 예를 들어 말로는 신경 쓰지 않는다고 하면서 낡은 물건을 계속 간직하고 있는 것처럼요.',
    worldRegex: /세계|도시|마을|지도|항구|날씨|기후|시간|역사|규칙|설정/,
    worldReply:
      '세계관을 만들 때 지도와 연표를 한 번에 다 채울 필요는 없습니다. 그곳 사람들이 가장 꺼리는 날씨나 저녁 6시 거리를 채우는 소리 한 가지만 정해져도 장소가 살아납니다.\n\n' +
      '이곳 주민들에게는 너무나 당연하지만 외부인이 처음 보면 곧바로 위화감을 느낄 만한 습관이 하나 있다면 무엇일까요?',
    musicRegex: /음악|노래|멜로디|리듬|소리|선율/,
    musicReply:
      '소리나 음악에서 얻은 영감은 줄거리보다 먼저 감정의 온도를 정해 주기 때문에 무척 솔직한 단서가 됩니다.\n\n' +
      '지금 떠올리신 그 선율이 한 장면의 배경으로 흐르고 있다면, 화면 속 인물은 막 도착한 참일까요, 기다리는 중일까요, 아니면 막 떠나려는 순간일까요?',
    messyRegex: /모르겠|혼란|막혔|정리가 안|어지럽|흩어/,
    messyReply:
      '어지러워도 전혀 괜찮습니다. 시작하기 전에 먼저 깔끔하게 정리할 필요는 없으니까요.\n\n' +
      '지금 당장은 절대 지우고 싶지 않은 문장 한 줄만 남겨 두세요. 나머지 조각들은 Messy Space에서 서로 부딪히게 두고, 가장 호기심이 가는 모서리부터 이야기해 보죠.',
    aboutPrefix: (snippet) => `「${snippet}」에 대해:`,
    mediaOnlyReply:
      '이 자료 자체에 이미 뚜렷한 분위기가 담겨 있네요. 여기서 짧은 장면 초안을 그려 볼까요, 인물의 실루엣을 잡아 볼까요, 아니면 첫인상부터 이야기해 볼까요?',
    footer: '(모의 모드 응답: 외부 실시간 AI 모델에 연결되지 않고 로컬 프로토타입 로직으로 생성되었습니다.)',
  },
};

export function generateSimulatedBuddyReply(
  userText: string,
  attachments: ChatAttachment[],
  history: ChatMessage[],
  language: AppLanguage = 'zh-TW'
): string {
  const pack = PACKS[language] ?? PACKS['zh-TW'];
  const normalized = userText.trim();
  const hasImage = attachments.some((att) => att.kind === 'image');
  const hasDoc = attachments.some((att) => att.kind === 'document');

  const prefixParts: string[] = [];
  if (hasImage) {
    const imageNames = attachments
      .filter((a) => a.kind === 'image')
      .map((a) => a.name)
      .join(pack.joiner);
    prefixParts.push(pack.imageNote(imageNames));
  }
  if (hasDoc) {
    const docNames = attachments
      .filter((a) => a.kind === 'document')
      .map((a) => a.name)
      .join(pack.joiner);
    prefixParts.push(pack.docNote(docNames));
  }

  let body = '';
  if (pack.characterRegex.test(normalized)) {
    body = pack.characterReply;
  } else if (pack.worldRegex.test(normalized)) {
    body = pack.worldReply;
  } else if (pack.musicRegex.test(normalized)) {
    body = pack.musicReply;
  } else if (pack.messyRegex.test(normalized)) {
    body = pack.messyReply;
  } else if (normalized.length > 0) {
    const index = (history.length + normalized.length) % pack.reflectivePrompts.length;
    const maxLen = language === 'en' ? 48 : 32;
    const ellipsis = language === 'en' || language === 'ko' ? '...' : language === 'ja' ? '…' : '⋯';
    const snippet = normalized.length > maxLen ? `${normalized.slice(0, maxLen)}${ellipsis}` : normalized;
    body = `${pack.aboutPrefix(snippet)}\n\n${pack.reflectivePrompts[index]}`;
  } else if (hasImage || hasDoc) {
    body = pack.mediaOnlyReply;
  } else {
    body = pack.reflectivePrompts[0];
  }

  const combined = [...prefixParts, body].filter(Boolean).join('\n\n');
  return `${combined}\n\n${pack.footer}`;
}
