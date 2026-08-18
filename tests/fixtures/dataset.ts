/**
 * Test-facing re-export of the shipped fixture.
 *
 * The fixture lives in `src/examples` so it is compiled into the package and
 * can be used by the example generator, by integration tests, and by anyone
 * building on this library who wants realistic data to develop against.
 */

export * from '../../src/examples/fixture.js';
