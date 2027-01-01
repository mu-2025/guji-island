// Spoken copies only: turn standalone English numbers into words for TTS engines
// that would otherwise read digits in the system language. Display text is untouched.
const ONES = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const SCALES = ["", "thousand", "million", "billion", "trillion"];
const ORDINAL: Record<string, string> = {
  zero: "zeroth",
  one: "first",
  two: "second",
  three: "third",
  four: "fourth",
  five: "fifth",
  six: "sixth",
  seven: "seventh",
  eight: "eighth",
  nine: "ninth",
  ten: "tenth",
  eleven: "eleventh",
  twelve: "twelfth",
  thirteen: "thirteenth",
  fourteen: "fourteenth",
  fifteen: "fifteenth",
  sixteen: "sixteenth",
  seventeen: "seventeenth",
  eighteen: "eighteenth",
  nineteen: "nineteenth",
  twenty: "twentieth",
  thirty: "thirtieth",
  forty: "fortieth",
  fifty: "fiftieth",
  sixty: "sixtieth",
  seventy: "seventieth",
  eighty: "eightieth",
  ninety: "ninetieth",
  hundred: "hundredth",
  thousand: "thousandth",
  million: "millionth",
  billion: "billionth",
  trillion: "trillionth",
};
const TOKEN = /(-?)(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?(st|nd|rd|th)?/gi;
const EDGE = /[A-Za-z0-9_:/\\-]/;

function underThousand(n: number): string {
  const words: string[] = [];
  if (n >= 100) {
    words.push(ONES[Math.floor(n / 100)], "hundred");
    n %= 100;
  }
  if (n >= 20) {
    const tens = TENS[Math.floor(n / 10)];
    words.push(n % 10 ? tens + "-" + ONES[n % 10] : tens);
  } else if (n > 0) {
    words.push(ONES[n]);
  }
  return words.join(" ");
}

function cardinal(digits: string): string {
  let rest = BigInt(digits);
  if (rest === 0n) return "zero";
  const chunks: string[] = [];
  let scale = 0;
  while (rest > 0n) {
    const part = Number(rest % 1000n);
    if (part) chunks.unshift(underThousand(part) + (SCALES[scale] ? " " + SCALES[scale] : ""));
    rest /= 1000n;
    scale++;
  }
  return chunks.join(" ");
}

function ordinal(words: string): string {
  const parts = words.split(" ");
  const last = parts.pop()!.split("-");
  const end = last.length - 1;
  last[end] = ORDINAL[last[end]] ?? last[end] + "th";
  parts.push(last.join("-"));
  return parts.join(" ");
}

const digitsWord = (digits: string) =>
  [...digits].map((digit) => ONES[Number(digit)]).join(" ");

function convert(token: string, sign: string, whole: string, frac?: string, suffix?: string): string {
  const clean = whole.replace(/,/g, "");
  if (suffix && frac) return token;
  if (suffix && clean.length > 1 && clean.startsWith("0")) return token;
  if (clean.length > 15) return token;
  const lead = sign ? "minus " : "";
  if (clean.length > 1 && clean.startsWith("0")) {
    return lead + digitsWord(clean) + (frac ? " point " + digitsWord(frac) : "");
  }
  const words = suffix ? ordinal(cardinal(clean)) : cardinal(clean);
  return lead + words + (frac ? " point " + digitsWord(frac) : "");
}

export function speakable(text: string): string {
  if (!/\d/.test(text)) return text;
  let out = "";
  let last = 0;
  let matched = false;
  TOKEN.lastIndex = 0;
  for (let match = TOKEN.exec(text); match; match = TOKEN.exec(text)) {
    const start = match.index;
    const end = start + match[0].length;
    const before = start > 0 ? text[start - 1] : "";
    const after = end < text.length ? text[end] : "";
    if ((before && EDGE.test(before)) || (after && EDGE.test(after))) continue;
    out += text.slice(last, start) + convert(match[0], match[1], match[2], match[3], match[4]);
    last = end;
    matched = true;
  }
  return matched ? out + text.slice(last) : text;
}
