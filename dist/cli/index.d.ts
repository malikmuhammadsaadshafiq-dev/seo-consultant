#!/usr/bin/env node
/**
 * CLI entry point.
 *
 * Exit codes are meaningful, because a scheduled Monday run needs to be able
 * to signal failure to whatever invoked it:
 *   0  success
 *   1  a handled SeoError (the message always includes what to do next)
 *   2  usage error
 *   70 an unexpected internal failure
 */
export declare function main(argv: readonly string[]): Promise<number>;
//# sourceMappingURL=index.d.ts.map