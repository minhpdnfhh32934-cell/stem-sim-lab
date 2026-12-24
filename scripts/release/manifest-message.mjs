// Signed messages of a web-update manifest. Must stay byte-identical to `signed_message` and
// `signed_message_v2` in src-tauri/src/webupdate.rs (both sides are tested against the same
// literal strings: tests/web-update-message.test.ts and the Rust test
// `signed_messages_match_the_release_script`).

/** v1 — read by apps older than 0.3.0 (original format for "main"; the edition line is kept for compatibility). */
export function signedMessage(m) {
  const lines = ['stemsim-web-update', m.webVersion, m.minNative, m.sha256, String(m.size), m.url];
  if ((m.edition || 'main') !== 'main') lines.push(`edition:${m.edition}`);
  return lines.join('\n');
}

/** v2 — 0.3.0+: also covers the edition and the mandatory-update floor. */
export function signedMessageV2(m) {
  return [
    'stemsim-web-update-v2',
    m.webVersion,
    m.minNative,
    m.sha256,
    String(m.size),
    m.url,
    `edition:${m.edition || 'main'}`,
    `required:${m.minRequired ?? ''}`,
  ].join('\n');
}

/**
 * Size limits compiled into the app (`MAX_ZIP_BYTES`, `MAX_UNPACKED_BYTES` in webupdate.rs), in
 * bytes: an installed app refuses a larger web update, whatever its signature says.
 */
export function bundleLimits(rustSource) {
  const read = (name) => {
    const product = new RegExp(`const ${name}: u64 = ([\\d_]+(?: \\* [\\d_]+)*);`).exec(
      rustSource,
    )?.[1];
    if (!product) throw new Error(`${name} not found in src-tauri/src/webupdate.rs`);
    return product.split(' * ').reduce((n, factor) => n * Number(factor.replaceAll('_', '')), 1);
  };
  return { zip: read('MAX_ZIP_BYTES'), unpacked: read('MAX_UNPACKED_BYTES') };
}
