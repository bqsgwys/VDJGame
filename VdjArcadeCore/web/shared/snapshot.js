// VA1. One independently decodable key per short interval. Deltas reference
// that key only, never a previous delta. Dropping a queued delta is harmless.
;(() => {
  const header = 20,
    max = 65535
  const encoder = new TextEncoder(),
    decoder = new TextDecoder('utf-8', { fatal: true })
  function codec() {
    let base, baseID, keyTime, keyRound
    const index = new Uint16Array(4096)
    const scratch = new Uint8Array(max + header + 520)
    const hash = (v, i) => Math.imul(v.getUint32(i, true), 0x9e3779b1) >>> 20
    function remember(bytes, seq, round, now) {
      base = bytes
      baseID = seq
      keyRound = round
      keyTime = now
      index.fill(0)
      const view = new DataView(base.buffer, base.byteOffset, base.length)
      // Prefer the earliest occurrence of a repeated run. The final
      // occurrence often has only four matching bytes left to copy.
      for (let i = bytes.length - 4; i >= 0; i--) index[hash(view, i)] = i + 1
    }
    // A literal run is [length, ...bytes]. A copy is [128+length, offset16].
    // Fixed small runs bound both decoding work and temporary allocation.
    function diff(bytes) {
      const src = new DataView(bytes.buffer, bytes.byteOffset, bytes.length)
      let start = 0,
        out = header
      function literals(end) {
        while (start < end) {
          const n = Math.min(127, end - start)
          scratch[out++] = n
          scratch.set(bytes.subarray(start, start + n), out)
          start += n
          out += n
        }
      }
      for (let i = 0; i + 6 <= bytes.length;) {
        const at = index[hash(src, i)] - 1
        let n = 0
        if (at >= 0) while (n < 127 && i + n < bytes.length && bytes[i + n] === base[at + n]) n++
        if (n < 6) {
          i++
          continue
        }
        literals(i)
        scratch[out++] = 128 + n
        scratch[out++] = at & 255
        scratch[out++] = at >>> 8
        i += n
        start = i
      }
      literals(bytes.length)
      return out - header
    }
    function encode(packet, now, urgent, forceKey) {
      const { round, snapshot_seq: seq } = packet
      if (!round || round > 0xffffffff || !seq || seq > 0xffffffff) return
      const bytes = encoder.encode(JSON.stringify(packet.data))
      if (bytes.length > max || bytes[0] !== 123) return
      let n = bytes.length,
        delta = false
      if (!forceKey && base && round === keyRound && now - keyTime < 750 && bytes.length >= 100) {
        const size = diff(bytes)
        if (size < bytes.length * 0.9) {
          n = size
          delta = true
        }
      }
      if (!delta) {
        remember(bytes, seq, round, now)
        scratch.set(bytes, header)
      }
      const h = new DataView(scratch.buffer)
      h.setUint32(0, 0x56410100 | (urgent ? 2 : 0) | (delta ? 1 : 0))
      h.setUint32(4, round, true)
      h.setUint32(8, seq, true)
      h.setUint32(12, baseID, true)
      h.setUint32(16, bytes.length, true)
      // WebSocket.send copies the view synchronously.
      return scratch.subarray(0, header + n)
    }
    function decode(buffer) {
      const h = new DataView(buffer)
      if (buffer.byteLength < header || h.getUint16(0) !== 0x5641 || h.getUint8(2) !== 1) return
      const flags = h.getUint8(3),
        round = h.getUint32(4, true),
        seq = h.getUint32(8, true)
      const key = h.getUint32(12, true),
        size = h.getUint32(16, true)
      if (!size || size > max || flags > 7) return
      let bytes = new Uint8Array(buffer, header)
      if (flags & 1) {
        if (!base || key !== baseID || round !== keyRound) return
        let p = 0
        for (let i = 0; i < bytes.length;) {
          const op = bytes[i++],
            n = op & 127
          if (!n || p + n > size) return
          if (op & 128) {
            if (i + 2 > bytes.length) return
            const off = bytes[i] + bytes[i + 1] * 256
            if (off + n > base.length) return
            scratch.set(base.subarray(off, off + n), p)
            i += 2
          } else {
            if (i + n > bytes.length) return
            scratch.set(bytes.subarray(i, i + n), p)
            i += n
          }
          p += n
        }
        if (p !== size) return
        bytes = scratch.subarray(0, size)
      } else {
        if (size !== bytes.length || seq !== key) return
        base = bytes
        baseID = seq
        keyRound = round
      }
      const data = JSON.parse(decoder.decode(bytes))
      return {
        type: 'snapshot',
        from: flags & 4 ? 'p2' : 'p1',
        round,
        data,
        urgent: !!(flags & 2),
        delta: !!(flags & 1),
      }
    }
    return { encode, decode }
  }
  window.ArcadeCodec = codec
})()
