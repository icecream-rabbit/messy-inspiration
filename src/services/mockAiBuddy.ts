import { AppLanguage, ChatAttachment, ChatMessage } from '../types/models';

/**
 * Simulated creative buddy responder for v1 prototype.
 * Does NOT call any external AI API and clearly identifies itself as simulated.
 */

const REFLECTIVE_PROMPTS_ZH = [
  '這個畫面感很有意思。如果先不急著把它定義成正式設定，你最先想到的是它的氣味、光線，還是某個人站在那裡時的沉默？',
  '聽起來這段想法還帶著一點刻意留下的模糊感——這其實很好。這個角色（或場景）現在最不想讓別人知道的事情是什麼？',
  '先不用急著決定它合不合理。如果把這個片段放進同一個世界裡，它比較像是「很久以前發生過的傳說」，還是「每天都會經過的街角」？',
  '我們可以就停在這個還沒有答案的地方。若要你挑一個細節再往深處看三秒鐘，你會把鏡頭拉近到哪裡？',
  '這個念頭跟前面那些散落的筆記好像有一點微妙的呼應。你覺得它們之間是「因果關係」，還是只是剛好共享同一種孤獨感？',
];

const REFLECTIVE_PROMPTS_EN = [
  'There is a vivid atmosphere here. Before turning it into fixed lore, what comes to mind first — its scent, the light, or the silence of someone standing there?',
  'This idea still carries an intentional blur, which is a great place to start. What is the one thing this character (or place) least wants anyone else to know right now?',
  'No need to decide whether it makes logical sense yet. Inside this world, does this fragment feel more like an old legend or an ordinary street corner people pass every day?',
  'We can stay right here where things are still unanswered. If you lingered on one tiny detail for three more seconds, where would you move the camera?',
  'This thought subtly echoes the scattered notes you already have. Do they share a cause-and-effect link, or just the same kind of solitude?',
];

export function generateSimulatedBuddyReply(
  userText: string,
  attachments: ChatAttachment[],
  history: ChatMessage[],
  language: AppLanguage = 'zh-TW'
): string {
  const normalized = userText.trim();
  const hasImage = attachments.some((att) => att.kind === 'image');
  const hasDoc = attachments.some((att) => att.kind === 'document');

  if (language === 'en') {
    const prefixParts: string[] = [];

    if (hasImage) {
      const imageNames = attachments
        .filter((a) => a.kind === 'image')
        .map((a) => a.name)
        .join(', ');
      prefixParts.push(
        `I see you attached image reference(s) (${imageNames}). Visual cues like this work great sitting on the canvas as mood references without rushing to turn them into structured entries.`
      );
    }

    if (hasDoc) {
      const docNames = attachments
        .filter((a) => a.kind === 'document')
        .map((a) => a.name)
        .join(', ');
      prefixParts.push(`I also received your attached document(s) (${docNames}).`);
    }

    let body = '';
    const lower = normalized.toLowerCase();

    if (/character|protagonist|person|hero|name|personality/.test(lower)) {
      body =
        'Early on, what makes a character memorable is rarely their biography — it is the small habit they keep when nobody is watching.\n\n' +
        'Does this person carry a contradiction they cannot quite explain themselves? For instance, claiming not to care while still keeping a worn keepsake.';
    } else if (/world|city|map|port|weather|climate|time|history|rule|setting|lore/.test(lower)) {
      body =
        'When building a world, you do not have to fill in the whole map or timeline at once. Often, knowing what weather people dread most or what sound fills the street at 6 PM is enough for the place to come alive.\n\n' +
        'What is one thing locals take completely for granted here that would immediately feel uncanny to an outsider?';
    } else if (/music|song|melody|rhythm|sound|audio/.test(lower)) {
      body =
        'Inspiration sparked by sound or music is usually very honest because it sets the emotional temperature before plot details catch up.\n\n' +
        'If this melody were playing behind a scene right now, is the person in frame arriving, waiting, or about to leave?';
    } else if (/messy|confused|stuck|lost|scatter|don't know|idk/.test(lower)) {
      body =
        'Being messy is completely fine — nothing needs to be tidy before you begin.\n\n' +
        'Keep just one line you would refuse to delete right now. Let the other fragments collide in Messy Space, and we can look at whichever corner makes you curious.';
    } else if (normalized.length > 0) {
      const index = (history.length + normalized.length) % REFLECTIVE_PROMPTS_EN.length;
      const snippet = normalized.length > 48 ? `${normalized.slice(0, 48)}...` : normalized;
      body = `About "${snippet}":\n\n${REFLECTIVE_PROMPTS_EN[index]}`;
    } else if (hasImage || hasDoc) {
      body =
        'This material already carries a distinct mood. Would you like to sketch a scene around it, trace a character silhouette, or just talk through your first impression?';
    } else {
      body = REFLECTIVE_PROMPTS_EN[0];
    }

    const combined = [...prefixParts, body].filter(Boolean).join('\n\n');
    return `${combined}\n\n(Mock Mode Reply: Generated locally by the prototype buddy responder — not connected to a live external AI model.)`;
  }

  const prefixParts: string[] = [];

  if (hasImage) {
    const imageNames = attachments
      .filter((a) => a.kind === 'image')
      .map((a) => a.name)
      .join('、');
    prefixParts.push(
      `我看到你附上了圖片參考（${imageNames}）。這類視覺線索很適合先留在畫布上慢慢發酵，不用急著翻譯成文字條目。`
    );
  }

  if (hasDoc) {
    const docNames = attachments
      .filter((a) => a.kind === 'document')
      .map((a) => a.name)
      .join('、');
    prefixParts.push(`我也收到你附加的文件（${docNames}）。`);
  }

  let body = '';

  if (/角色|主角|人物|他|她|名字|性格/.test(normalized)) {
    body =
      '在角色剛成形的階段，往往不是履歷表最吸引人，而是他「在沒人看著的時候會怎麼做」的小習慣。\n\n' +
      '你覺得這個人身上有沒有一個連他自己都解釋不清楚的矛盾？例如嘴上說不在乎，手裡卻一直留著某樣舊東西。';
  } else if (/世界|城市|地圖|港|氣候|時間|歷史|規則|設定/.test(normalized)) {
    body =
      '建構世界觀時，不必一次把地圖跟編年史都填滿。有時候只要確定「這裡的人最怕什麼天氣」或「傍晚六點鐘街上會發生什麼聲音」，整個地方就會自己站起來。\n\n' +
      '在這個地方裡，有沒有什麼是居民已經習以為常、但外來者第一眼會覺得不對勁的事？';
  } else if (/音樂|歌|旋律|節奏|聲音/.test(normalized)) {
    body =
      '從聲音或音樂抓出來的靈感通常很誠實，因為它先決定了情緒溫度，才輪到情節跟上。\n\n' +
      '如果把你現在想到的這段旋律當成某個場景的背景音，畫面裡的人正在移動，還是正準備離開？';
  } else if (/不知道|混亂|卡住|好亂|沒頭緒|散/.test(normalized)) {
    body =
      '混亂完全沒關係，本來就不需要先整理好才能開始。\n\n' +
      '你現在手邊只要留下一句「最捨不得刪掉的話」就夠了。剩下的碎片就先讓它們留在 Messy Space 裡互相碰撞，我們挑其中最讓你好奇的那一角聊聊就好。';
  } else if (normalized.length > 0) {
    const index = (history.length + normalized.length) % REFLECTIVE_PROMPTS_ZH.length;
    const snippet = normalized.length > 32 ? `${normalized.slice(0, 32)}⋯` : normalized;
    body = `關於你提到的「${snippet}」：\n\n${REFLECTIVE_PROMPTS_ZH[index]}`;
  } else if (hasImage || hasDoc) {
    body =
      '這份素材本身就帶有很強的氛圍。你想先從這裡延伸出一段場景草稿、一個角色的剪影，還是單純聊聊它給你的第一感覺？';
  } else {
    body = REFLECTIVE_PROMPTS_ZH[0];
  }

  const combined = [...prefixParts, body].filter(Boolean).join('\n\n');
  return `${combined}\n\n（模擬模式回覆：此回應由本地原型邏輯產生，尚未連接真實人工智慧服務。）`;
}
