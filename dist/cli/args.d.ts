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
export interface ParsedArgs {
    readonly command: string;
    readonly subcommand?: string;
    readonly positionals: readonly string[];
    readonly flags: Readonly<Record<string, string | boolean | string[]>>;
    readonly rest: readonly string[];
}
export declare function parseArgs(argv: readonly string[]): ParsedArgs;
export declare function flagString(args: ParsedArgs, key: string): string | undefined;
export declare function flagList(args: ParsedArgs, key: string): string[];
export declare function flagBool(args: ParsedArgs, key: string, fallback?: boolean): boolean;
export declare function flagNumber(args: ParsedArgs, key: string, fallback: number): number;
//# sourceMappingURL=args.d.ts.map