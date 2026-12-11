// Language Practice extension for SillyTavern (v0.2)
// - pick language/level (or "general"), choose which parts are in the target language
// - roleplay format: text / reading (pinyin) / Thai, each on its own line
// - floating, searchable word window + AI phrase helper
// - funny teacher mascot at the end of each reply

import { WORDS } from './words.js';

const MODULE = 'lang_practice';
const TEACHER_MARK = '🎓';

const LANGS = {
    zh: { name: 'Chinese (中文)', aid: 'pinyin', levels: ['HSK1', 'HSK2', 'HSK3', 'HSK4', 'HSK5', 'HSK6'] },
    en: { name: 'English', aid: 'none', levels: ['CEFR A1', 'CEFR A2', 'CEFR B1', 'CEFR B2', 'CEFR C1', 'IELTS 5.5', 'IELTS 6.5', 'IELTS 7.5'] },
    ja: { name: 'Japanese (日本語)', aid: 'furigana in brackets', levels: ['JLPT N5', 'JLPT N4', 'JLPT N3', 'JLPT N2', 'JLPT N1'] },
    ko: { name: 'Korean (한국어)', aid: 'romanization', levels: ['TOPIK 1', 'TOPIK 2', 'TOPIK 3', 'TOPIK 4', 'TOPIK 5', 'TOPIK 6'] },
};

const DEFAULTS = {
    enabled: true,
    lang: 'zh',
    level: 'general',
    narrTarget: true,   // narration in the target language (unticked = Thai)
    dialogTarget: true, // dialogue in the target language (unticked = Thai)
    reading: true,      // pinyin / furigana / romanization line
    thai: true,         // Thai translation line
    teacher: true,
    teacherName: 'ครูเหมียว',
    teacherStyle: 'funny', // soft | funny | strict
    teacherScore: true,
    opacity: 95,
    fabPos: null,
    panelPos: null,
    saved: [],          // [[text, reading, thai, 'ของฉัน'], ...]
};

const ctx = () => SillyTavern.getContext();
const save = () => ctx().saveSettingsDebounced();
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, '');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const toast = (m) => window.toastr?.success(m);

function getSettings() {
    const { extensionSettings } = ctx();
    if (!extensionSettings[MODULE]) extensionSettings[MODULE] = structuredClone(DEFAULTS);
    for (const key of Object.keys(DEFAULTS)) {
        if (!(key in extensionSettings[MODULE])) extensionSettings[MODULE][key] = structuredClone(DEFAULTS[key]);
    }
    return extensionSettings[MODULE];
}

/* ------------------------------------------------------------------ */
/* Prompt                                                              */
/* ------------------------------------------------------------------ */

function buildPrompt(s) {
    const lang = LANGS[s.lang];
    const target = lang.name;
    const narr = s.narrTarget ? target : 'Thai';
    const talk = s.dialogTarget ? target : 'Thai';
    const L = [];

    L.push('[Language practice mode - follow these rules strictly]');
    L.push(`The user is a Thai speaker learning ${target}.`);
    L.push('');
    L.push('LANGUAGE');
    L.push(`- Narration / actions / descriptions: write in ${narr}.`);
    L.push(`- Character speech / dialogue: write in ${talk}.`);
    if (s.level === 'general') {
        L.push(`- Level: everyday, commonly used ${target}. Natural, not tied to any exam, but keep sentences short and clear.`);
    } else {
        L.push(`- Level: ${s.level}. Keep vocabulary and grammar at ${s.level} level or below. If a harder word is truly needed, explain it briefly in the Thai line.`);
    }
    L.push('');

    if (s.narrTarget || s.dialogTarget) {
        L.push(`FORMAT for every paragraph written in ${target} (each item on its OWN line, never merged onto one line):`);
        L.push(`Line 1: the ${target} text`);
        let n = 2;
        if (s.reading && lang.aid !== 'none') L.push(`Line ${n++}: the ${lang.aid}`);
        if (s.thai) L.push(`Line ${n++}: the Thai translation`);
        L.push('Leave a blank line between one group and the next. A paragraph written in Thai is just a single Thai line with no extra lines.');
        L.push('Put narration lines inside *asterisks* (on every line of that group). Write speech lines as plain text.');
    } else {
        L.push('Write the whole reply in Thai.');
    }

    if (s.teacher) {
        const styles = {
            soft: 'gentle and encouraging, like a kind older sibling.',
            funny: 'playful and dramatic, with jokes, exaggerated reactions and light teasing.',
            strict: 'a comically strict teacher who pretends to scold and hand out "extra homework" for mistakes, but is clearly caring underneath.',
        };
        L.push('');
        L.push('TEACHER MASCOT');
        L.push(`- After everything else, add a blank line and then ONE single-line paragraph that starts with "${TEACHER_MARK} ${s.teacherName}:".`);
        L.push(`- ${s.teacherName} is a cute mascot teacher and NOT a character in the story. ${s.teacherName} speaks Thai (with ${target} examples) and talks directly to the user about the user's latest message.`);
        L.push(`- Personality: ${styles[s.teacherStyle] || styles.funny}`);
        L.push(`- Content: praise what the user got right, point out mistakes with the corrected sentence, and give one tiny tip. If the user wrote in Thai instead of ${target}, tease them playfully and encourage them to try. Keep it to 2-3 short sentences. Always funny and warm, never harsh.`);
        if (s.teacherScore) L.push('- End with a score for the user\'s latest message, like "คะแนน 8/10".');
    }
    return L.join('\n');
}

function applyPrompt() {
    const s = getSettings();
    // position 1 = in chat, depth 1, role 0 = system
    ctx().setExtensionPrompt(MODULE, s.enabled ? buildPrompt(s) : '', 1, 1, false, 0);
}

/* ------------------------------------------------------------------ */
/* Helpers: insert into chat box, drag, quiz, AI suggestions          */
/* ------------------------------------------------------------------ */

function insertToChat(text) {
    const ta = document.getElementById('send_textarea');
    if (!ta) return;
    const start = ta.selectionStart ?? ta.value.length;
    const end = ta.selectionEnd ?? start;
    ta.value = ta.value.slice(0, start) + text + ta.value.slice(end);
    const pos = start + text.length;
    ta.setSelectionRange(pos, pos);
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    ta.focus();
}

function makeDraggable(handle, el, ignoreSel, onMove, onClick) {
    let dragging = false, moved = false, sx = 0, sy = 0, ox = 0, oy = 0;
    handle.addEventListener('pointerdown', e => {
        if (ignoreSel && e.target.closest(ignoreSel)) return;
        dragging = true; moved = false;
        sx = e.clientX; sy = e.clientY;
        const r = el.getBoundingClientRect(); ox = r.left; oy = r.top;
        handle.setPointerCapture(e.pointerId);
    });
    handle.addEventListener('pointermove', e => {
        if (!dragging) return;
        const dx = e.clientX - sx, dy = e.clientY - sy;
        if (Math.abs(dx) + Math.abs(dy) > 4) moved = true;
        if (!moved) return;
        el.style.left = clamp(ox + dx, 0, window.innerWidth - 40) + 'px';
        el.style.top = clamp(oy + dy, 0, window.innerHeight - 40) + 'px';
        el.style.right = 'auto'; el.style.bottom = 'auto';
    });
    handle.addEventListener('pointerup', () => {
        if (!dragging) return;
        dragging = false;
        if (moved) onMove?.({ x: parseInt(el.style.left), y: parseInt(el.style.top) });
        else onClick?.();
    });
}

function placeAt(el, pos) {
    if (!pos) return;
    el.style.left = clamp(pos.x, 0, window.innerWidth - 40) + 'px';
    el.style.top = clamp(pos.y, 0, window.innerHeight - 40) + 'px';
    el.style.right = 'auto'; el.style.bottom = 'auto';
}

function sendQuiz() {
    const s = getSettings();
    const lang = LANGS[s.lang].name;
    const lvl = s.level === 'general' ? 'everyday' : s.level;
    const text = `(OOC: Quiz me with 3 short ${lvl} questions in ${lang}: vocabulary or fill-in-the-blank. Ask one at a time and wait for my answer before giving the next.)`;
    $('#send_textarea').val(text).trigger('input');
    $('#send_but').trigger('click');
}

function parseSuggestions(raw) {
    return String(raw || '').split('\n')
        .map(l => l.replace(/^[\s\-*\d.)]+/, '').trim())
        .filter(l => l.includes('|'))
        .map(l => {
            const p = l.split('|').map(x => x.trim());
            return [p[0], p[1] || '', p[2] || '', 'ของฉัน'];
        })
        .filter(x => x[0])
        .slice(0, 5);
}

async function askSuggest(text) {
    const s = getSettings();
    const lang = LANGS[s.lang].name;
    const lvl = s.level === 'general' ? 'everyday natural' : `${s.level}-level`;
    const q = `(OOC: Pause the roleplay and ignore all roleplay and formatting rules for this one answer. Act as a ${lang} tutor. The user wants to say this (Thai or English): "${text}". Give 3 natural ways to say it in ${lang}, ${lvl}, from simplest to most natural. Output EXACTLY 3 lines and nothing else, each in the form: ${lang} text | reading (pinyin/furigana/romanization, empty if not needed) | Thai meaning)`;
    const { generateQuietPrompt } = ctx();
    // String object carrying a quietPrompt property so both the old (positional)
    // and new (options object) generateQuietPrompt signatures accept it.
    const arg = Object.assign(new String(q), { quietPrompt: q });
    const out = await generateQuietPrompt(arg, false, false);
    return String(out || '');
}

/* ------------------------------------------------------------------ */
/* Word window                                                         */
/* ------------------------------------------------------------------ */

function saveWord(e) {
    const s = getSettings();
    if (s.saved.some(w => w[0] === e[0])) return toast('มีคำนี้อยู่แล้ว');
    s.saved.push([e[0], e[1], e[2], 'ของฉัน']);
    save();
    toast('บันทึกคำแล้ว');
}

function removeWord(zh) {
    const s = getSettings();
    s.saved = s.saved.filter(w => w[0] !== zh);
    save();
    renderList();
}

function itemEl(e, mode) {
    const [zh, py, th, tag] = e;
    const $it = $('<div class="lp-item"><div class="lp-row"><span class="lp-zh"></span><span class="lp-py"></span><span class="lp-act"></span></div><div class="lp-th"></div></div>');
    $it.find('.lp-zh').text(zh);
    $it.find('.lp-py').text(py);
    const $th = $it.find('.lp-th').text(th);
    if (tag) $th.append($('<span class="lp-tag"></span>').text(tag));
    const $act = $it.find('.lp-act');
    if (mode === 'star') $act.text('☆').attr('title', 'บันทึกไว้ในคลังของฉัน').on('click', ev => { ev.stopPropagation(); saveWord(e); $act.text('★'); });
    else if (mode === 'del') $act.text('✕').attr('title', 'ลบ').on('click', ev => { ev.stopPropagation(); removeWord(zh); });
    $it.on('click', () => insertToChat(zh));
    return $it;
}

function renderList() {
    const s = getSettings();
    const q = norm($('#lp_q').val() || '');
    const f = $('#lp_filter').val();
    const $box = $('#lp_list').empty();

    let pool;
    if (f === 'mine') {
        pool = s.saved;
    } else if (s.lang !== 'zh') {
        $box.append('<div class="lp-empty">คลังในตัวมีเฉพาะภาษาจีน<br>ลองใช้แท็บ "ช่วยคิดคำ" แทนได้เลย</div>');
        return;
    } else {
        pool = f === 'all' ? WORDS.concat(s.saved) : WORDS.filter(w => w[3] === f);
    }

    const res = pool.filter(w => !q || norm(w[0] + w[1] + w[2]).includes(q));
    if (!res.length) {
        $box.append(`<div class="lp-empty">${f === 'mine' ? 'ยังไม่มีคำที่บันทึก กด ☆ ในแท็บ "ช่วยคิดคำ" ได้เลย' : 'ไม่เจอคำที่ค้นหา'}</div>`);
        return;
    }
    res.slice(0, 100).forEach(w => $box.append(itemEl(w, f === 'mine' ? 'del' : null)));
}

async function runSuggest() {
    const text = ($('#lp_ask').val() || '').trim();
    if (!text) return;
    const $box = $('#lp_sugg').empty().append('<div class="lp-empty">ครูกำลังคิด...</div>');
    $('#lp_ask_btn').addClass('disabled');
    try {
        const raw = await askSuggest(text);
        const items = parseSuggestions(raw);
        $box.empty();
        if (items.length) items.forEach(w => $box.append(itemEl(w, 'star')));
        else $box.append($('<div class="lp-empty"></div>').text(raw.trim() || 'ไม่ได้คำตอบ ลองใหม่อีกครั้ง'));
    } catch (err) {
        console.error('[Language Practice]', err);
        $box.empty().append('<div class="lp-empty">ขอคำแนะนำไม่สำเร็จ ลองใหม่อีกครั้ง</div>');
    } finally {
        $('#lp_ask_btn').removeClass('disabled');
    }
}

function applyPanelLook() {
    const s = getSettings();
    $('#lp_panel').css('opacity', s.opacity / 100);
    $('#lp_fab').toggle(s.enabled);
    if (!s.enabled) $('#lp_panel').removeClass('lp-open');
}

function buildPanel() {
    const s = getSettings();
    $('body').append(`
      <button id="lp_fab" title="คลังคำศัพท์">📖</button>
      <div id="lp_panel">
        <div id="lp_head">
          <span>📖 คลังคำศัพท์</span>
          <span><button class="lp-hbtn" id="lp_min" title="ย่อ">–</button><button class="lp-hbtn" id="lp_close" title="ปิด">✕</button></span>
        </div>
        <div id="lp_body">
          <div class="lp-tabs">
            <div class="lp-tab active" data-page="lp_p1">คลังคำ</div>
            <div class="lp-tab" data-page="lp_p2">ช่วยคิดคำ</div>
          </div>
          <div class="lp-page active" id="lp_p1">
            <input id="lp_q" class="text_pole" placeholder="ค้นหา: ไทย / พินอิน / 汉字">
            <select id="lp_filter" class="text_pole">
              <option value="all">ทั้งหมด</option>
              <option value="HSK1">HSK1</option><option value="HSK2">HSK2</option>
              <option value="HSK3">HSK3</option><option value="HSK4">HSK4</option>
              <option value="ประโยค">ประโยคใช้บ่อย</option>
              <option value="mine">ของฉัน</option>
            </select>
            <div class="lp-list" id="lp_list"></div>
            <div class="lp-hint">กดที่คำเพื่อใส่ในช่องพิมพ์ · ระดับ HSK เป็นค่าโดยประมาณ</div>
          </div>
          <div class="lp-page" id="lp_p2">
            <textarea id="lp_ask" class="text_pole" rows="2" placeholder="อยากพูดว่าอะไร? พิมพ์เป็นไทยหรืออังกฤษ เช่น อย่าโกรธนะ"></textarea>
            <div class="menu_button" id="lp_ask_btn">ขอตัวช่วย</div>
            <div class="lp-list" id="lp_sugg"></div>
            <div class="lp-hint">กดที่ประโยคเพื่อใส่ในช่องพิมพ์ · กด ☆ เพื่อเก็บไว้ในคลังของฉัน</div>
          </div>
        </div>
      </div>`);

    const fab = document.getElementById('lp_fab');
    const panel = document.getElementById('lp_panel');
    placeAt(fab, s.fabPos);
    placeAt(panel, s.panelPos);

    makeDraggable(fab, fab, null, pos => { getSettings().fabPos = pos; save(); }, () => $('#lp_panel').toggleClass('lp-open'));
    makeDraggable(document.getElementById('lp_head'), panel, '.lp-hbtn', pos => { getSettings().panelPos = pos; save(); }, null);

    $('#lp_close').on('click', () => $('#lp_panel').removeClass('lp-open'));
    $('#lp_min').on('click', () => $('#lp_panel').toggleClass('lp-collapsed'));
    $('.lp-tab').on('click', function () {
        $('.lp-tab').removeClass('active'); $(this).addClass('active');
        $('.lp-page').removeClass('active'); $('#' + $(this).data('page')).addClass('active');
    });
    $('#lp_q').on('input', renderList);
    $('#lp_filter').on('change', renderList);
    $('#lp_ask_btn').on('click', runSuggest);
    $('#lp_ask').on('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); runSuggest(); } });

    renderList();
    applyPanelLook();
}

/* ------------------------------------------------------------------ */
/* Settings drawer                                                     */
/* ------------------------------------------------------------------ */

function fillLevels() {
    const s = getSettings();
    const levels = LANGS[s.lang].levels;
    if (s.level !== 'general' && !levels.includes(s.level)) s.level = 'general';
    const $sel = $('#lp_level').empty();
    $sel.append(new Option('ทั่วไป (ไม่อิงเลเวลสอบ)', 'general', false, s.level === 'general'));
    levels.forEach(l => $sel.append(new Option(l, l, false, l === s.level)));
}

function bindCheck(id, key, after) {
    $(id).on('change', function () { getSettings()[key] = this.checked; save(); applyPrompt(); after?.(); });
}

function buildSettings() {
    const s = getSettings();
    const langOptions = Object.entries(LANGS)
        .map(([k, v]) => `<option value="${k}" ${k === s.lang ? 'selected' : ''}>${esc(v.name)}</option>`).join('');
    const chk = (id, key, label) => `<label class="checkbox_label"><input type="checkbox" id="${id}" ${s[key] ? 'checked' : ''}><span>${label}</span></label>`;
    const sel = (v) => (s.teacherStyle === v ? 'selected' : '');

    $('#extensions_settings2').append(`
    <div class="lp-settings">
      <div class="inline-drawer">
        <div class="inline-drawer-toggle inline-drawer-header">
          <b>Language Practice</b>
          <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
        </div>
        <div class="inline-drawer-content">
          ${chk('lp_enabled', 'enabled', 'เปิดใช้งาน')}

          <label for="lp_lang">ภาษาที่ฝึก</label>
          <select id="lp_lang" class="text_pole">${langOptions}</select>

          <label for="lp_level">ระดับ / ข้อสอบ</label>
          <select id="lp_level" class="text_pole"></select>

          <h4>ภาษาในเนื้อเรื่อง</h4>
          ${chk('lp_narr', 'narrTarget', 'คำบรรยาย = ภาษาที่ฝึก (ไม่ติ๊ก = ภาษาไทย)')}
          ${chk('lp_dialog', 'dialogTarget', 'บทพูด = ภาษาที่ฝึก (ไม่ติ๊ก = ภาษาไทย)')}
          ${chk('lp_reading', 'reading', 'มีบรรทัดพินอิน / คำอ่าน')}
          ${chk('lp_thai', 'thai', 'มีบรรทัดคำแปลไทย')}

          <h4>ครูมาสคอต</h4>
          ${chk('lp_teacher', 'teacher', 'ให้ครูโผล่มาท้ายข้อความ')}
          <label for="lp_tname">ชื่อครู</label>
          <input id="lp_tname" class="text_pole" value="${esc(s.teacherName)}">
          <label for="lp_tstyle">นิสัยครู</label>
          <select id="lp_tstyle" class="text_pole">
            <option value="soft" ${sel('soft')}>ใจดี ให้กำลังใจ</option>
            <option value="funny" ${sel('funny')}>ตลก ขี้แซว</option>
            <option value="strict" ${sel('strict')}>ดุแบบตลกๆ</option>
          </select>
          ${chk('lp_tscore', 'teacherScore', 'ให้คะแนนทุกครั้ง')}

          <h4>หน้าต่างคำศัพท์</h4>
          <label for="lp_opacity">ความโปร่งใส (ยิ่งน้อยยิ่งใส)</label>
          <input type="range" id="lp_opacity" min="40" max="100" value="${s.opacity}">

          <div class="lp-btnrow">
            <div class="menu_button" id="lp_open_btn">เปิดคลังคำศัพท์</div>
            <div class="menu_button" id="lp_quiz">Quiz me</div>
          </div>
        </div>
      </div>
    </div>`);

    fillLevels();

    bindCheck('#lp_enabled', 'enabled', applyPanelLook);
    bindCheck('#lp_narr', 'narrTarget');
    bindCheck('#lp_dialog', 'dialogTarget');
    bindCheck('#lp_reading', 'reading');
    bindCheck('#lp_thai', 'thai');
    bindCheck('#lp_teacher', 'teacher');
    bindCheck('#lp_tscore', 'teacherScore');

    $('#lp_lang').on('change', function () { getSettings().lang = this.value; fillLevels(); save(); applyPrompt(); renderList(); });
    $('#lp_level').on('change', function () { getSettings().level = this.value; save(); applyPrompt(); });
    $('#lp_tname').on('input', function () { getSettings().teacherName = this.value.trim() || 'ครูเหมียว'; save(); applyPrompt(); });
    $('#lp_tstyle').on('change', function () { getSettings().teacherStyle = this.value; save(); applyPrompt(); });
    $('#lp_opacity').on('input', function () { getSettings().opacity = Number(this.value); save(); applyPanelLook(); });
    $('#lp_open_btn').on('click', () => $('#lp_panel').addClass('lp-open').removeClass('lp-collapsed'));
    $('#lp_quiz').on('click', sendQuiz);
}

/* ------------------------------------------------------------------ */
/* Style the teacher paragraph inside chat messages                    */
/* ------------------------------------------------------------------ */

function styleTeacher() {
    document.querySelectorAll('#chat .mes_text p').forEach(p => {
        if (p.textContent.trim().startsWith(TEACHER_MARK)) p.classList.add('lp-teacher');
    });
}

function watchChat() {
    const chat = document.getElementById('chat');
    if (!chat) return;
    let t;
    new MutationObserver(() => { clearTimeout(t); t = setTimeout(styleTeacher, 200); })
        .observe(chat, { childList: true, subtree: true });
    styleTeacher();
}

/* ------------------------------------------------------------------ */

jQuery(() => {
    buildSettings();
    buildPanel();
    applyPrompt();
    watchChat();
    const { eventSource, event_types } = ctx();
    eventSource.on(event_types.CHAT_CHANGED, () => { applyPrompt(); setTimeout(styleTeacher, 300); });
});
