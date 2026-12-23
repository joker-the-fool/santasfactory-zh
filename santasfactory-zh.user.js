// ==UserScript==
// @name         Santa's Factory 繁體中文化
// @namespace    https://github.com/joker-the-fool/santasfactory-zh
// @version      0.1.0
// @description  將 Santa's Factory 的介面文字替換為繁體中文
// @match        https://play.bitshiftentertainment.com/santasfactory/*
// @updateURL    https://raw.githubusercontent.com/joker-the-fool/santasfactory-zh/main/santasfactory-zh.user.js
// @downloadURL  https://raw.githubusercontent.com/joker-the-fool/santasfactory-zh/main/santasfactory-zh.user.js
// @grant        GM_registerMenuCommand
// @grant        GM_setClipboard
// @run-at       document-idle
// ==/UserScript==

(function () {
    'use strict';

    const DICT_URL = 'https://raw.githubusercontent.com/joker-the-fool/santasfactory-zh/main/zh-TW.json';
    const CACHE_KEY = 'sfzh.dict';
    const INLINE = new Set(['B', 'I', 'EM', 'KBD', 'SPAN', 'U', 'STRONG']);
    const SKIP = new Set(['SCRIPT', 'STYLE', 'CANVAS', 'TEXTAREA', 'INPUT']);
    const SKIP_SELECTOR = '.cwin'; // 製作名單不翻

    const exact = new Map();
    const lower = new Map();
    const patterns = [];
    const cache = new Map();
    const missing = new Set();
    let observer = null;

    function normalize(text) {
        return text.replace(/\s+/g, ' ').trim();
    }

    function escapeRegExp(text) {
        return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }

    function loadDict(data) {
        exact.clear();
        lower.clear();
        patterns.length = 0;
        cache.clear();
        for (const [source, target] of Object.entries(data)) {
            const key = normalize(source);
            if (key.includes('{}') == false) {
                exact.set(key, target);
                lower.set(key.toLowerCase(), target);
                // 整句包在單一標籤內時，另外登錄不含外層標籤的版本
                const inner = key.match(/^<(\w+)>(.*)<\/\1>$/);
                const innerTarget = target.match(/^<(\w+)>(.*)<\/\1>$/);
                if (inner !== null && innerTarget !== null && isBalanced(inner[2]) == true) {
                    exact.set(inner[2], innerTarget[2]);
                }
                continue;
            }
            const literal = key.replace(/\{\}|<[^>]*>/g, '');
            const weight = (literal.match(/[A-Za-z]/g) || []).length;
            if (weight < 3) {
                continue;
            }
            const regex = new RegExp('^' + key.split('{}').map(escapeRegExp).join('(.*?)') + '$');
            patterns.push({ regex, target, weight });
        }
        patterns.sort((a, b) => b.weight - a.weight);
    }

    function isBalanced(text) {
        const open = (text.match(/<\w+>/g) || []).length;
        const close = (text.match(/<\/\w+>/g) || []).length;
        return open === close;
    }

    function lookupNoun(text) {
        const key = text.toLowerCase();
        const candidates = [key, key.replace(/s$/, ''), key.replace(/es$/, ''), key.replace(/ves$/, 'f')];
        for (const candidate of candidates) {
            if (lower.has(candidate) == true) {
                return lower.get(candidate);
            }
        }
        return null;
    }

    // 全部段落都翻得出來才回傳結果
    function translateParts(parts, joiner, depth) {
        const result = [];
        for (const part of parts) {
            const translated = translate(part, depth + 1);
            if (translated === null) {
                return null;
            }
            result.push(translated);
        }
        return result.join(joiner);
    }

    function translateUncached(key, depth) {
        if (exact.has(key) == true) {
            return exact.get(key);
        }
        const noun = lookupNoun(key);
        if (noun !== null) {
            return noun;
        }
        const counted = key.match(/^(\d+\s*×?)\s+(.+)$/);
        if (counted !== null) {
            const rest = translate(counted[2], depth + 1);
            if (rest !== null) {
                return counted[1] + ' ' + rest;
            }
        }
        const marked = key.match(/^([✓✔])\s*(.+)$/);
        if (marked !== null) {
            const rest = translate(marked[2], depth + 1);
            if (rest !== null) {
                return marked[1] + ' ' + rest;
            }
        }
        // 以空的圖示元素分隔的清單，逐段翻譯
        const pieces = key.split(/(<(?:b|i|em|kbd|span|u|strong)><\/(?:b|i|em|kbd|span|u|strong)>)/);
        if (pieces.length > 3) {
            let changed = false;
            const result = pieces.map((piece, index) => {
                const trimmed = piece.trim();
                const translated = (index % 2 === 0) ? translate(trimmed, depth + 1) : null;
                if (translated === null) {
                    return piece;
                }
                changed = true;
                return piece.replace(trimmed, () => translated);
            });
            if (changed == true) {
                return result.join('');
            }
        }
        for (const pattern of patterns) {
            const match = key.match(pattern.regex);
            if (match === null || match.slice(1).every((value) => isBalanced(value) == true && value.includes('·') == false) == false) {
                continue;
            }
            const values = match.slice(1).map((value) => {
                const trimmed = value.trim();
                const translated = translate(trimmed, depth + 1);
                if (translated === null) {
                    return value;
                }
                return value.replace(trimmed, () => translated);
            });
            let next = 0;
            return pattern.target.replace(/\{(\d*)\}/g, (all, index) => {
                const position = (index === '') ? next++ : Number(index);
                return values[position] || '';
            });
        }
        if (key.includes('·') == true) {
            let changed = false;
            const parts = key.split('·').map((part) => {
                const trimmed = part.trim();
                const translated = translate(trimmed, depth + 1);
                if (translated === null) {
                    return trimmed;
                }
                changed = true;
                return translated;
            });
            if (changed == true) {
                return parts.join(' · ').trim();
            }
        }
        const sentences = key.split(/(?<=[.!?])\s+/);
        if (sentences.length > 1) {
            const joined = translateParts(sentences, '', depth);
            if (joined !== null) {
                return joined;
            }
        }
        if (key.includes(', ') == true) {
            const listed = translateParts(key.split(', '), '、', depth);
            if (listed !== null) {
                return listed;
            }
        }
        const wrapped = key.match(/^<(\w+)>(.*)<\/\1>$/);
        if (wrapped !== null && isBalanced(wrapped[2]) == true) {
            const inner = translate(wrapped[2], depth + 1);
            if (inner !== null) {
                return '<' + wrapped[1] + '>' + inner + '</' + wrapped[1] + '>';
            }
        }
        return null;
    }

    function translate(key, depth) {
        if (depth > 5 || /[A-Za-z]{2}/.test(key.replace(/<[^>]*>/g, '')) == false) {
            return null;
        }
        if (cache.has(key) == true) {
            return cache.get(key);
        }
        const result = translateUncached(key, depth);
        if (cache.size > 5000) {
            cache.clear();
        }
        cache.set(key, result);
        return result;
    }

    function isInline(node) {
        if (node.nodeType === Node.TEXT_NODE) {
            return true;
        }
        if (node.nodeType !== Node.ELEMENT_NODE || INLINE.has(node.tagName) == false) {
            return false;
        }
        return Array.from(node.childNodes).every(isInline);
    }

    function serialize(node) {
        if (node.nodeType === Node.TEXT_NODE) {
            return node.data;
        }
        const tag = node.tagName.toLowerCase();
        return '<' + tag + '>' + Array.from(node.childNodes).map(serialize).join('') + '</' + tag + '>';
    }

    // 依譯文重組節點，沿用原本的元素以保留屬性與遊戲持有的參照
    function rebuild(run, translated) {
        const originals = {};
        const collect = (node) => {
            if (node.nodeType === Node.ELEMENT_NODE) {
                const tag = node.tagName.toLowerCase();
                (originals[tag] = originals[tag] || []).push(node);
                node.childNodes.forEach(collect);
            }
        };
        run.forEach(collect);

        const fragment = document.createDocumentFragment();
        const stack = [{ element: fragment, children: [] }];
        for (const token of translated.split(/(<\/?(?:b|i|em|kbd|span|u|strong)>)/)) {
            const tag = token.match(/^<(\/?)(\w+)>$/);
            const top = stack[stack.length - 1];
            if (tag === null) {
                if (token !== '') {
                    top.children.push(document.createTextNode(token));
                }
            }
            else if (tag[1] === '') {
                const queue = originals[tag[2]] || [];
                const element = queue.shift() || document.createElement(tag[2]);
                top.children.push(element);
                stack.push({ element, children: [] });
            }
            else if (stack.length > 1) {
                const done = stack.pop();
                done.element.replaceChildren(...done.children);
            }
        }
        fragment.append(...stack[0].children);
        return fragment;
    }

    function translateRun(parent, run) {
        const source = run.map(serialize).join('');
        const key = normalize(source);
        const translated = translate(key, 0);
        if (translated === null) {
            for (const node of run) {
                if (node.nodeType === Node.ELEMENT_NODE) {
                    translateElement(node);
                }
                else if (run.length > 1) {
                    translateRun(parent, [node]);
                }
                else if (/[A-Za-z]{3}/.test(key) == true && /[\u4e00-\u9fff]|\bfps\b|^SANTASFACTORY$/.test(key) == false) {
                    missing.add(key);
                }
            }
            return;
        }
        if (translated === key) {
            return;
        }
        const lead = source.match(/^\s*/)[0];
        const tail = source.match(/\s*$/)[0];
        const anchor = run[run.length - 1].nextSibling;
        run.forEach((node) => node.remove());
        parent.insertBefore(rebuild(run, lead + translated + tail), anchor);
    }

    function translateElement(element) {
        if (SKIP.has(element.tagName) == true || element.closest(SKIP_SELECTOR) !== null) {
            return;
        }
        for (const name of ['title', 'placeholder']) {
            const value = element.getAttribute(name);
            if (value !== null) {
                const translated = translate(normalize(value), 0);
                if (translated !== null) {
                    element.setAttribute(name, translated);
                }
            }
        }
        let run = [];
        const flush = () => {
            if (run.length > 0) {
                translateRun(element, run);
                run = [];
            }
        };
        for (const child of Array.from(element.childNodes)) {
            if (isInline(child) == true) {
                run.push(child);
                continue;
            }
            flush();
            if (child.nodeType === Node.ELEMENT_NODE) {
                translateElement(child);
            }
        }
        flush();
    }

    function onMutations(records) {
        const targets = new Set();
        for (const record of records) {
            const node = record.target;
            const element = (node.nodeType === Node.ELEMENT_NODE) ? node : node.parentElement;
            if (element !== null && element.isConnected == true) {
                targets.add(element);
            }
        }
        targets.forEach(translateElement);
        observer.takeRecords();
    }

    function start() {
        translateElement(document.body);
        if (observer === null) {
            observer = new MutationObserver(onMutations);
            observer.observe(document.body, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['title'] });
        }
    }

    function readCache() {
        try {
            return JSON.parse(localStorage.getItem(CACHE_KEY));
        }
        catch (error) {
            return null;
        }
    }

    GM_registerMenuCommand('複製尚未翻譯的句子', () => {
        GM_setClipboard(Array.from(missing).join('\n'));
        alert('已複製 ' + missing.size + ' 條');
    });

    const cached = readCache();
    if (cached !== null) {
        loadDict(cached);
        start();
    }
    fetch(DICT_URL, { cache: 'no-cache' })
        .then((response) => {
            if (response.ok == false) {
                throw new Error('HTTP ' + response.status);
            }
            return response.json();
        })
        .then((data) => {
            loadDict(data);
            localStorage.setItem(CACHE_KEY, JSON.stringify(data));
            start();
        })
        .catch((error) => console.warn('[sfzh] 無法下載翻譯檔', error));

    window.sfzhMissing = () => Array.from(missing);
})();
