// Parse a vocabulary CSV (e.g. the per-level .csv from studycli.org's HSK 3.0 pages)
// into [hanzi, pinyin, meaning] rows. Header-agnostic: columns are detected by content.

const HAN = /[\u3400-\u9fff]/;
const THAI = /[\u0E00-\u0E7F]/;
const LATIN = /[a-zA-Zāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜü]/;
const PY_ONLY = /^[a-zA-Zāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜü0-9'’\s/\-·]+$/;
const PY_TONED = /[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]|[a-z]\d/;
const POS_TH = new Set(['คำนาม', 'คำกริยา', 'คำคุณศัพท์', 'คำวิเศษณ์', 'ลักษณนาม', 'คำสรรพนาม', 'คำบุพบท', 'คำสันธาน',
    'คำช่วย', 'คำต่อท้าย', 'คำนำหน้า', 'คำบอกจำนวน', 'คำอุทาน', 'สำนวน', 'วลี', 'ชนิดอื่นๆ']);
const POS_EN = /^(n|v|adj|adv|noun|verb|adjective|adverb|pronoun|particle|measure word|classifier|preposition|conjunction|numeral|idiom|phrase|interjection|suffix|prefix|auxiliary|modal verb)\.?$/i;

function isPos(x) {
    const parts = x.split(/[;,/]/).map(p => p.trim()).filter(Boolean);
    return parts.length > 0 && parts.every(p => POS_TH.has(p) || POS_EN.test(p));
}

export function parseCsv(text) {
    text = String(text).replace(/^\uFEFF/, '');
    const sample = text.split(/\r?\n/).slice(0, 5).join('\n');
    const delim = [',', '\t', ';']
        .map(d => [d, sample.split(d).length])
        .sort((a, b) => b[1] - a[1])[0][0];

    const rows = [];
    let row = [], cell = '', quoted = false;
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (quoted) {
            if (c === '"') {
                if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
            } else cell += c;
        } else if (c === '"') quoted = true;
        else if (c === delim) { row.push(cell); cell = ''; }
        else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
        else if (c !== '\r') cell += c;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows;
}

export function rowToWord(cells) {
    const c = cells.map(x => x.trim()).filter(Boolean);
    const zhIdx = c.findIndex(x => HAN.test(x) && x.length <= 12 && !/\s/.test(x));
    if (zhIdx < 0) return null;
    const zh = c[zhIdx];
    const rest = c.filter((_, i) => i !== zhIdx);

    let py = rest.find(x => !HAN.test(x) && !THAI.test(x) && PY_ONLY.test(x) && PY_TONED.test(x));
    if (!py) {
        const next = c[zhIdx + 1];
        if (next && !HAN.test(next) && !THAI.test(next) && PY_ONLY.test(next) && !isPos(next)) py = next;
    }
    const cands = rest.filter(x => x !== py && !HAN.test(x) && (THAI.test(x) || LATIN.test(x)) && !isPos(x));
    const meaning = cands[0] ?? '';
    if (!py) return null; // also skips header rows
    return [zh, py || '', meaning];
}

export function parseWordFile(text) {
    const seen = new Set();
    const out = [];
    for (const r of parseCsv(text)) {
        const w = rowToWord(r);
        if (!w) continue;
        const key = w[0] + '|' + w[1];
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(w);
    }
    return out;
}
