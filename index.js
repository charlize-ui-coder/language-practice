// Language Practice extension for SillyTavern (v0.1)
// Injects a "language practice" instruction into every prompt so the character
// talks to you in your target language at your target level (e.g. HSK4).

const MODULE = 'lang_practice';

const LANGS = {
    zh: { name: 'Chinese (中文)', aid: 'pinyin', levels: ['HSK1', 'HSK2', 'HSK3', 'HSK4', 'HSK5', 'HSK6'] },
    en: { name: 'English', aid: 'none', levels: ['CEFR A1', 'CEFR A2', 'CEFR B1', 'CEFR B2', 'CEFR C1', 'IELTS 5.5', 'IELTS 6.5', 'IELTS 7.5'] },
    ja: { name: 'Japanese (日本語)', aid: 'furigana in brackets', levels: ['JLPT N5', 'JLPT N4', 'JLPT N3', 'JLPT N2', 'JLPT N1'] },
    ko: { name: 'Korean (한국어)', aid: 'romanization', levels: ['TOPIK 1', 'TOPIK 2', 'TOPIK 3', 'TOPIK 4', 'TOPIK 5', 'TOPIK 6'] },
};

const DEFAULTS = {
    enabled: true,
    lang: 'zh',
    level: 'HSK4',
    reading: true,   // pinyin / furigana / romanization
    thai: true,      // Thai translation under each reply
    correct: true,   // correct the user's mistakes
    vocab: true,     // list new words at the end
};

function getSettings() {
    const { extensionSettings } = SillyTavern.getContext();
    if (!extensionSettings[MODULE]) extensionSettings[MODULE] = structuredClone(DEFAULTS);
    for (const key of Object.keys(DEFAULTS)) {
        if (!(key in extensionSettings[MODULE])) extensionSettings[MODULE][key] = DEFAULTS[key];
    }
    return extensionSettings[MODULE];
}

function save() {
    SillyTavern.getContext().saveSettingsDebounced();
}

function buildPrompt(s) {
    const lang = LANGS[s.lang];
    const lines = [
        '[Language practice mode]',
        `The user is learning ${lang.name} and preparing for ${s.level}.`,
        `- Reply in ${lang.name}. Keep vocabulary and grammar at ${s.level} level or below. If a harder word is truly needed, add a very short explanation in parentheses.`,
        '- Stay in character and keep the conversation natural and fun. Use short sentences and ask the user simple follow-up questions so they keep practicing.',
    ];
    if (s.reading && lang.aid !== 'none') lines.push(`- Add ${lang.aid} for the ${lang.name} text.`);
    if (s.thai) lines.push('- After the reply, add a Thai translation on a separate line starting with "TH:".');
    if (s.correct) lines.push(`- If the user's last message has mistakes, add a "Correction:" line with the corrected sentence and a one-line Thai explanation. If it was correct, skip this.`);
    if (s.vocab) lines.push('- End with a "New words:" line listing 2-3 useful words from your reply with Thai meanings.');
    return lines.join('\n');
}

function applyPrompt() {
    const s = getSettings();
    const { setExtensionPrompt } = SillyTavern.getContext();
    // position 1 = in chat, depth 1, role 0 = system
    setExtensionPrompt(MODULE, s.enabled ? buildPrompt(s) : '', 1, 1, false, 0);
}

function fillLevels() {
    const s = getSettings();
    const levels = LANGS[s.lang].levels;
    if (!levels.includes(s.level)) s.level = levels[0];
    $('#lp_level').empty();
    levels.forEach(l => $('#lp_level').append(new Option(l, l, false, l === s.level)));
}

function sendQuiz() {
    const s = getSettings();
    const lang = LANGS[s.lang].name;
    const text = `(OOC: Quiz me with 3 short ${s.level} questions in ${lang}: vocabulary or fill-in-the-blank. Ask one at a time and wait for my answer before giving the next.)`;
    $('#send_textarea').val(text).trigger('input');
    $('#send_but').trigger('click');
}

function buildUI() {
    const s = getSettings();
    const langOptions = Object.entries(LANGS)
        .map(([k, v]) => `<option value="${k}" ${k === s.lang ? 'selected' : ''}>${v.name}</option>`)
        .join('');

    const html = `
    <div class="lp-settings">
      <div class="inline-drawer">
        <div class="inline-drawer-toggle inline-drawer-header">
          <b>Language Practice</b>
          <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
        </div>
        <div class="inline-drawer-content">
          <label class="checkbox_label"><input type="checkbox" id="lp_enabled" ${s.enabled ? 'checked' : ''}><span>Enable</span></label>

          <label for="lp_lang">Language</label>
          <select id="lp_lang" class="text_pole">${langOptions}</select>

          <label for="lp_level">Level / Exam</label>
          <select id="lp_level" class="text_pole"></select>

          <label class="checkbox_label"><input type="checkbox" id="lp_reading" ${s.reading ? 'checked' : ''}><span>Show pinyin / furigana / romanization</span></label>
          <label class="checkbox_label"><input type="checkbox" id="lp_thai" ${s.thai ? 'checked' : ''}><span>Thai translation</span></label>
          <label class="checkbox_label"><input type="checkbox" id="lp_correct" ${s.correct ? 'checked' : ''}><span>Correct my mistakes</span></label>
          <label class="checkbox_label"><input type="checkbox" id="lp_vocab" ${s.vocab ? 'checked' : ''}><span>List new words</span></label>

          <div id="lp_quiz" class="menu_button">Quiz me</div>
        </div>
      </div>
    </div>`;

    $('#extensions_settings2').append(html);
    fillLevels();

    $('#lp_enabled').on('change', function () { getSettings().enabled = this.checked; save(); applyPrompt(); });
    $('#lp_lang').on('change', function () { getSettings().lang = this.value; fillLevels(); save(); applyPrompt(); });
    $('#lp_level').on('change', function () { getSettings().level = this.value; save(); applyPrompt(); });
    $('#lp_reading').on('change', function () { getSettings().reading = this.checked; save(); applyPrompt(); });
    $('#lp_thai').on('change', function () { getSettings().thai = this.checked; save(); applyPrompt(); });
    $('#lp_correct').on('change', function () { getSettings().correct = this.checked; save(); applyPrompt(); });
    $('#lp_vocab').on('change', function () { getSettings().vocab = this.checked; save(); applyPrompt(); });
    $('#lp_quiz').on('click', sendQuiz);
}

jQuery(() => {
    buildUI();
    applyPrompt();
    const { eventSource, event_types } = SillyTavern.getContext();
    eventSource.on(event_types.CHAT_CHANGED, applyPrompt);
});
