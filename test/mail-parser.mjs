/* Minimal MIME parser for tests (headers, text/plain and text/html parts). */

function decodeWords(value) {
    return value.replace(/\?=\s+=\?/g, '?==?').replace(/=\?UTF-8\?([BQ])\?([^?]*)\?=/gi, (_, encoding, text) =>
        encoding.toUpperCase() === 'B'
            ? Buffer.from(text, 'base64').toString('utf8')
            : Buffer.from(text.replace(/_/g, ' ').replace(/=([0-9A-F]{2})/gi, (__, hex) => String.fromCharCode(parseInt(hex, 16))), 'latin1').toString('utf8'));
}

function parseHeaders(block) {
    const headers = {};
    for (const line of block.replace(/\r\n[ \t]+/g, ' ').split('\r\n')) {
        const separator = line.indexOf(':');
        if (separator > 0) headers[line.slice(0, separator).toLowerCase()] = decodeWords(line.slice(separator + 1).trim());
    }
    return headers;
}

function decodeBody(body, encoding = '') {
    if (/base64/i.test(encoding)) return Buffer.from(body.replace(/\s+/g, ''), 'base64').toString('utf8');
    if (/quoted-printable/i.test(encoding)) {
        return Buffer.from(body.replace(/=\r\n/g, '').replace(/=([0-9A-F]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16))), 'latin1').toString('utf8');
    }
    return body;
}

function walk(raw, result) {
    const split = raw.indexOf('\r\n\r\n');
    const headers = parseHeaders(raw.slice(0, split));
    const body = raw.slice(split + 4);
    const type = headers['content-type'] || 'text/plain';
    const boundary = type.match(/boundary="?([^";]+)"?/i)?.[1];
    if (boundary) {
        for (const part of body.split(`--${boundary}`).slice(1)) {
            if (part.startsWith('--')) break;
            walk(part.replace(/^\r\n/, ''), result);
        }
    } else if (/^text\/plain/i.test(type)) result.text ??= decodeBody(body, headers['content-transfer-encoding']).replace(/\r\n/g, '\n').trimEnd();
    else if (/^text\/html/i.test(type)) result.html ??= decodeBody(body, headers['content-transfer-encoding']);
    return headers;
}

export function simpleParser(raw) {
    const result = {};
    result.headers = walk(raw, result);
    return result;
}
