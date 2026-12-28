export interface OcrWord {
  text: string;
  score: number;
}

const hangul = '[가-힣]';
const beginsHangul = new RegExp('^' + hangul);
const endsHangul = new RegExp(hangul + '$');
const koreanLine = /^[가-힣\s.,!?…]+$/u;

export function koreanSpacing(words: OcrWord[], native: string | undefined) {
  const raw = words.map(word => word.text).join(' ');
  if (!koreanLine.test(raw)) return { raw, text: raw, removed: 0, review: false };
  const engineText = native?.trim().replace(/\s+/gu, ' ');
  const sameCharacters = engineText?.replace(/ /g, '') === raw.replace(/ /g, '');
  if (engineText === raw) return {raw,text:raw,removed:0,review:false};
  if (!engineText || !sameCharacters || engineText.split(' ').length > words.length ||
      words.some(word=>word.score<55)) return {raw,text:raw,removed:0,review:true};
  const breaks=new Set<number>();
  let offset=0;
  for(const token of engineText.split(' ')){
    offset+=token.length;
    breaks.add(offset);
  }
  let text = words[0]?.text ?? '';
  offset=text.length;
  let removed = 0;
  for (let index = 1; index < words.length; index++) {
    const left = words[index - 1], right = words[index];
    const adjacent = endsHangul.test(left.text) && beginsHangul.test(right.text);
    const merge = adjacent && !breaks.has(offset);
    text += (merge ? '' : ' ') + right.text;
    offset+=right.text.length;
    if (merge) removed++;
  }
  // A new boundary inside an existing token is a disagreement, not evidence for a merge.
  if(text!==engineText)return {raw,text:raw,removed:0,review:true};
  return { raw, text, removed, review:false };
}
