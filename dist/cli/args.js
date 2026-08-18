/**
 * Minimal argument parser.
 *
 * A dependency-free parser is a deliberate choice: this CLI is invoked by
 * Claude Code skills on a schedule, and every dependency is a supply-chain
 * surface and an install-time failure mode for something a hundred lines can
 * do exactly.
 *
 * Supports `--flag`, `--key value`, `--key=value`, `--no-flag`, `-abc` short
 * clusters, and `--` to stop parsing.
 */
const SHORT_ALIASES = {
    h: 'help',
    v: 'version',
    s: 'site',
    o: 'out',
    j: 'json',
    q: 'quiet',
    d: 'debug',
};
export function parseArgs(argv) {
    const flags = {};
    const positionals = [];
    const rest = [];
    let stopped = false;
    for (let index = 0; index < argv.length; index += 1) {
        const token = argv[index];
        if (token === undefined)
            continue;
        if (stopped) {
            rest.push(token);
            continue;
        }
        if (token === '--') {
            stopped = true;
            continue;
        }
        if (token.startsWith('--')) {
            const body = token.slice(2);
            const equals = body.indexOf('=');
            if (equals !== -1) {
                setFlag(flags, body.slice(0, equals), body.slice(equals + 1));
                continue;
            }
            if (body.startsWith('no-')) {
                flags[body.slice(3)] = false;
                continue;
            }
            const next = argv[index + 1];
            if (next !== undefined && !next.startsWith('-')) {
                setFlag(flags, body, next);
                index += 1;
            }
            else {
                flags[body] = true;
            }
            continue;
        }
        if (token.startsWith('-') && token.length > 1) {
            const letters = token.slice(1).split('');
            letters.forEach((letter, letterIndex) => {
                const name = SHORT_ALIASES[letter] ?? letter;
                const isLast = letterIndex === letters.length - 1;
                const next = argv[index + 1];
                if (isLast && next !== undefined && !next.startsWith('-')) {
                    setFlag(flags, name, next);
                    index += 1;
                }
                else {
                    flags[name] = true;
                }
            });
            continue;
        }
        positionals.push(token);
    }
    return {
        command: positionals[0] ?? 'help',
        subcommand: positionals[1],
        positionals: positionals.slice(1),
        flags,
        rest,
    };
}
/** Repeated flags accumulate into an array rather than overwriting. */
function setFlag(flags, key, value) {
    const existing = flags[key];
    if (existing === undefined) {
        flags[key] = value;
    }
    else if (Array.isArray(existing)) {
        existing.push(value);
    }
    else {
        flags[key] = [String(existing), value];
    }
}
// ---------------------------------------------------------------------------
// Typed accessors
// ---------------------------------------------------------------------------
export function flagString(args, key) {
    const value = args.flags[key];
    if (typeof value === 'string')
        return value;
    if (Array.isArray(value))
        return value[0];
    return undefined;
}
export function flagList(args, key) {
    const value = args.flags[key];
    if (Array.isArray(value))
        return value;
    if (typeof value === 'string')
        return value
            .split(',')
            .map((item) => item.trim())
            .filter(Boolean);
    return [];
}
export function flagBool(args, key, fallback = false) {
    const value = args.flags[key];
    if (typeof value === 'boolean')
        return value;
    if (typeof value === 'string')
        return !['false', '0', 'no', 'off'].includes(value.toLowerCase());
    return fallback;
}
export function flagNumber(args, key, fallback) {
    const value = flagString(args, key);
    if (value === undefined)
        return fallback;
    const parsed = Number.parseInt(value, 10);
    return Number.isFinite(parsed) ? parsed : fallback;
}
//# sourceMappingURL=args.js.map