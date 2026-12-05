// Trims command output for a card: at most maxLines lines and maxChars characters, "…" when cut.
export function formatOutput(stdout, maxLines = 6, maxChars = 400) {
    let text = (stdout ?? '').replace(/\s+$/, '');
    let cut = false;
    const lines = text.split('\n');
    if (lines.length > maxLines) {
        text = lines.slice(0, maxLines).join('\n');
        cut = true;
    }
    if (text.length > maxChars) {
        text = text.slice(0, maxChars);
        cut = true;
    }
    return cut ? `${text}…` : text;
}
